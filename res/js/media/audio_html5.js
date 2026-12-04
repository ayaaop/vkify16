// ovk-equiv: Web/static/js/al_music.js (window.player)
(function () {
'use strict';

class AudioTrack {
    constructor(item) {
        this.item = item
    }

    getTitle() {
        return this.item.name
    }

    getPerformer() {
        return this.item.performer
    }

    getPerformers() {
        return this.item.performer.split(',')
    }

    getName() {
        return `${this.item.performer} — ${this.item.name}`
    }

    getId() {
        return this.item.id
    }

    getPlaylistCover() {
        if (this.item.album) {
            return this.item.album.cover_url
        }

        return "/assets/packages/static/openvk/img/song.jpg"
    }

    getPlaylistName() {
        if (this.item.album) {
            return this.item.album.title
        }

        return 'ovk audios'
    }

    getPlaylistURL() {
        if (this.item.album) {
            return '/playlist'+this.item.album.owner_id + '_' + this.item.album.id
        }

        return '#'
    }

    hasPlaylist() {
        return this.item.album != null
    }
}

window.player = new class {
    context = {
        object: {},
        pagesCount: 0,
        count: 0,
        playedPages: [],
    }

    __linked_player_id = null
    current_track_id = 0
    _fading = false
    tracks = []

    // 0 - shows remaining time before end
    // 1 - shows full track time
    get timeType() {
        return localStorage.getItem('audio.timeType') ?? 0
    }

    set timeType(value) {
        localStorage.setItem('audio.timeType', value)
    }

    // <audio> tag
    get audioPlayer() {
        return this.__realAudioPlayer
    }

    get linkedInlinePlayer() {
        if(!this.__linked_player_id) {
            return null;
        }

        return u('#' + this.__linked_player_id)
    }

    get uiPlayer() {
        return u('.bigPlayer')
    }

    get currentTrack() {
        return this.__findTrack(this.current_track_id)
    }

    get previousTrack() {
        const current = this.__findTrack(this.current_track_id, true)
        return this.__findByIndex(current - 1)
    }

    get nextTrack() {
        const current = this.__findTrack(this.current_track_id, true)
        return this.__findByIndex(current + 1)
    }

    async init(input_context) {
        if (this.audioPlayer) return
        let context = Object.assign({
            url: location.pathname + location.search
        }, input_context)
        this.context.object = !input_context ? null : context
        this.__realAudioPlayer = document.createElement("audio")
        this.dashPlayer = dashjs.MediaPlayer().create()

        this.initEvents()
        this.__setMediaSessionActions()
        if (input_context) await this.loadContext(context.page ?? 1)
    }

    initEvents() {
        this.audioPlayer.ontimeupdate = () => this.syncProgress()
        this.audioPlayer.onloadedmetadata = () => this.syncProgress()
        this.audioPlayer.onvolumechange = () => {
            if (this._fading) return
            this.syncSlider('.volumePanel', '.volumeTrackWrapper', this.audioPlayer.muted ? 0 : this.audioPlayer.volume * 100)
            if (!this.audioPlayer.muted) localStorage.setItem('audio.volume', this.audioPlayer.volume)
        }

        this.audioPlayer.onprogress = (e) => {
            u('.loaded_chunk').remove()

            const buffered = this.audioPlayer.buffered
            if (buffered.length > 0) {
                this.listen_coef += 1.25
                const end = buffered.end(buffered.length - 1)
                const percentage = (end / window.player.audioPlayer.duration) * 100
                if(this.uiPlayer.length > 0) {
                    this.uiPlayer.find('.track .selectableTrackLoadProgress .load_bar').attr('style', `width:${percentage.toFixed(2)}%`)
                }

                if(this.linkedInlinePlayer) {
                    this.linkedInlinePlayer.find('.lengthTrackWrapper .selectableTrackLoadProgress .load_bar').attr('style', `width:${percentage.toFixed(2)}%`)
                }
            }

            if(window.player.listen_coef > 5) {
                this.__countListen()
                window.player.listen_coef = -10
            }
        }

        this.audioPlayer.onended = async (e) => {
            e.preventDefault()

            if(!this.nextTrack && this.hasContext() && !this.context.playedPages.includes(1)) {
                await this.loadContext(1, false)
                const first = this.__findByIndex(0)
                if (first) {
                    await this.setTrack(first.id, null, { preserveContext: true })
                    await this.play()
                }
            } else {
                await this.playNextTrack()
            }

            if(this.linkedInlinePlayer && this.connectionType) {
                const parent = this.linkedInlinePlayer.closest(this.connectionType)
                const real_current = parent.find(`.audioEmbed[data-realid='${this.current_track_id}']`)
                u('.audioEntry .playerButton .playIcon.paused').removeClass('paused')
                u('.audioEntry .subTracks.shown').removeClass('shown')
                real_current.find('.subTracks').addClass('shown')
                this.linkPlayer(real_current)
            }
        }

        this.audioPlayer.volume = Number(localStorage.getItem('audio.volume') ?? 1)
    }

    syncSlider(control, inline, percent) {
        const value = Math.max(0, Math.min(100, Number(percent) || 0)).toFixed(3)
        const sliders = [...this.uiPlayer.find(`${control} .selectableTrack`).nodes,
            ...(this.linkedInlinePlayer?.find(`${inline} .selectableTrack`).nodes || [])]
        for (const slider of sliders) {
            slider.querySelector('.slider')?.style.setProperty('left', `calc(${value}% - 6.5px)`)
            slider.querySelector('.selectableTrackPlayed')?.style.setProperty('width', `${value}%`)
        }
    }

    syncProgress() {
        const length = Number(this.currentTrack?.length || 0)
        const time = length > 0 ? Math.min(length, this.audioPlayer.currentTime || 0) : 0
        this.__updateTime(time)
        this.syncSlider('.trackPanel .track', '.lengthTrackWrapper', length ? time * 100 / length : 0)
        this.linkedInlinePlayer?.find('.mini_timer .nobold').text(fmtTime(time))
    }

    async loadContext(page = 1, after = true) {
        const context = this.context
        page = Number(page)
        if(!context.object || !Number.isSafeInteger(page) || page < 1) {
            return
        }
        if(this.context.playedPages.indexOf(page) != -1) {
            return
        }

        const form_data = new FormData
        switch(this.context.object.name) {
            case 'entity_audios':
                form_data.append('context', this.context.object.name)
                form_data.append('context_entity', this.context.object.entity_id)
                break
            case 'playlist_context':
                form_data.append('context', this.context.object.name)
                form_data.append('context_entity', this.context.object.entity_id)
                break
            case 'classic_search_context':
                // todo rewrite
                form_data.append('context', this.context.object.name)
                form_data.append('context_entity', JSON.stringify({
                    'order': this.context.object.order,
                    'invert': this.context.object.invert,
                    'genre': this.context.object.genre,
                    'only_performers': this.context.object.only_performers,
                    'with_lyrics': this.context.object.with_lyrics,
                    'query': this.context.object.query,
                }))
                break
            case "uploaded":
                form_data.append('context', this.context.object.name)
                break
            case 'alone_audio':
                form_data.append('context', this.context.object.name)
                form_data.append('context_entity', this.context.object.entity_id)
        }

        form_data.append('page', page)
        form_data.append("hash", u("meta[name=csrf]").attr("value"))
        context.playedPages.push(page)
        try {
            const req = await fetch('/audios/context', { method: 'POST', body: form_data })
            const res = await req.json()
            if (this.context !== context) return
            if (!req.ok || !res.success || !Array.isArray(res.items)) throw new Error('Invalid audio context')
            context.pagesCount = res.pagesCount
            context.count = res.count
            this.__appendTracks(res.items, after)
        } catch {
            if (this.context !== context) return
            context.playedPages = context.playedPages.filter(item => item !== page)
            makeError(tr("unable_to_load_queue"))
        }
    }

    linkPlayer(node) {
        this.__linked_player_id = node.attr('id')
        u(this.audioPlayer).trigger('volumechange')
    }

    async setTrack(id, ref = null, { preserveContext = this.context.object?.preserveSelection } = {}) {
        if(!this.tracks/* || this.tracks.length < 1*/) {
            makeError('Context is not loaded yet', 'Red', 5000, 1489)
            return
        }

        if(!preserveContext && ref !== 'localstorage' && window.__current_page_audio_context && (!this.context.object || this.context.object.url != location.pathname + location.search)) {
            console.log('Audio | Resetting context because of ajax')

            this.__renewContext()
            await this.loadContext(window.__current_page_audio_context.page ?? 1)
            if(!isNaN(parseInt(location.hash.replace('#', '')))) {
                const adp = parseInt(location.hash.replace('#', ''))
                await this.loadContext(adp)
            } else if((new URL(location.href)).searchParams.p) {
                const adp = (new URL(location.href)).searchParams.p
                await this.loadContext(adp)
            }

            this.__updateFace()
        }

        this.listen_coef = 0.0
        const old_id = this.current_track_id
        this.current_track_id = id
        const c_track = this.currentTrack
        if(!c_track) {
            this.current_track_id = old_id
            //makeError('Error playing audio: track not found')
            return
        }

        const protData = {
            "org.w3.clearkey": {
                "clearkeys": c_track.keys
            }
        };

        u('.nowPlaying').removeClass('nowPlaying')
        this.__highlightActiveTrack()

        navigator.mediaSession?.setPositionState({
            duration: this.currentTrack.length
        })
        this.__updateMediaSession()
        this.dashPlayer.initialize(this.audioPlayer, c_track.url, false);
        this.dashPlayer.setProtectionData(protData)

        if(!this.nextTrack && this.hasContext() && Math.max(...this.context["playedPages"]) < this.context["pagesCount"]) {
            await this.loadContext(Number(Math.max(...this.context["playedPages"])) + 1, true)
        }

        if(!this.previousTrack && this.hasContext() && (Math.min(...this.context["playedPages"]) > 1)) {
            await this.loadContext(Math.min(...this.context["playedPages"]) - 1, false)
        }

        if(ref != 'localstorage') {
            this.dump()
        }

        this.__updateFace()
        this.syncProgress()
        u(this.audioPlayer).trigger('volumechange')

        if(this.isAtAudiosPage()) {
            document.title = ovk_proc_strtr(escapeHtml(`${window.player.currentTrack.performer} — ${window.player.currentTrack.name}`), 255)
        }
    }

    hasContext() {
        return Boolean(this.context.object?.url)
    }

    switchTracks(id1, id2) {
        const first_audio = this.__findTrack(id1)
        const first_audio_index = this.__findTrack(id1, true)
        const second_audio = this.__findTrack(id2)
        const second_audio_index = this.__findTrack(id2, true)

        this.tracks[first_audio_index] = second_audio
        this.tracks[second_audio_index] = first_audio
        this.__updateFace()
    }

    appendTrack(object, after = true) {
        this.__appendTracks([object], after)
    }

    hasTrackWithId(id) {
        return this.__findTrack(id, true) != -1
    }

    async play() {
        if(!this.currentTrack) {
            return
        }

        document.querySelectorAll('audio').forEach(el => el.pause())

        this._volumeFade(false)
        await this.audioPlayer.play()
        this.__setFavicon()
        this.__updateFace()
        if (navigator.mediaSession) navigator.mediaSession.playbackState = "playing"
    }

    pause() {
        if(!this.currentTrack) {
            return
        }

        this._volumeFade(true)

        setTimeout(() => {
            this.audioPlayer.pause()
            this.__updateFace()
        }, 150)
        this.__setFavicon('paused')
        if (navigator.mediaSession) navigator.mediaSession.playbackState = "paused"
    }

    _volumeFade(down = false, interval = 15) {
        const step = 0.03

        if (!this.audioPlayer || this._fading) {
            return
        }

        const current_volume = this.audioPlayer.volume

        if (down) {
            this.audioPlayer.volume = current_volume
        } else {
            this.audioPlayer.volume = 0
        }

        this._fading = true

        const _i = setInterval(() => {
            let done = false
            if (down) {
                this.audioPlayer.volume = Math.max(0, this.audioPlayer.volume - step)

                done = this.audioPlayer.volume == 0
            } else {
                this.audioPlayer.volume = Math.min(1, this.audioPlayer.volume + step)

                done = this.audioPlayer.volume >= current_volume
            }

            if (done) {
                this.audioPlayer.volume = current_volume
                this._fading = false
                clearInterval(_i)
            }
        }, interval);
    }

    async playPreviousTrack() {
        if(!this.currentTrack || !this.previousTrack) {
            return
        }

        await this.setTrack(this.previousTrack.id, null, { preserveContext: true })
        if(/*!this.currentTrack.available || */this.currentTrack.withdrawn) {
            if(!this.previousTrack) {
                return
            }

            this.playPreviousTrack()
        }

        await this.play()
    }

    async playNextTrack() {
        if(!this.currentTrack || !this.nextTrack) {
            return
        }

        await this.setTrack(this.nextTrack.id, null, { preserveContext: true })
        if(/*!this.currentTrack.available || */this.currentTrack.withdrawn) {
            if(!this.nextTrack) {
                return
            }

            this.playNextTrack()
        }

        await this.play()
    }

    // fake shuffle
    async shuffle() {
        this.tracks.sort(() => Math.random() - 0.59)
        if (!this.tracks.length) return
        await this.setTrack(this.tracks[0].id, null, { preserveContext: true })
        await this.play()
    }

    isAtAudiosPage() {
        return !!document.querySelector('[data-audio-player="page"].bigPlayer')
    }

    isAtCurrentContextPage() {
        return this.isAtAudiosPage() && this.context.object?.url == location.pathname + location.search
    }

    dump() {
        if (!this.audioPlayer || !this.tracks.length) {
            this.undump()
            return
        }
        const final = {
            context: this.context,
            current_track_id: this.current_track_id,
            tracks: this.tracks,
            time: this.audioPlayer.currentTime,
        }

        localStorage.setItem('audio.lastDump', JSON.stringify(final))
        console.log('Audio | Tracks was dumped')
    }

    undump() {
        localStorage.removeItem('audio.lastDump')
    }

    async loadDump(dump_object) {
        this.context = dump_object.context || this.context
        this.tracks = Array.isArray(dump_object.tracks) ? dump_object.tracks : []
        if(dump_object.current_track_id && this.hasTrackWithId(dump_object.current_track_id)) {
            this.current_track_id = dump_object.current_track_id
            await this.setTrack(this.current_track_id, 'localstorage')
        }

        if(dump_object.time) {
            const track = this.currentTrack
            setTimeout(() => {
                if (track && this.currentTrack === track) this.audioPlayer.currentTime = dump_object.time
            }, 1000)
        }
    }

    __highlightActiveTrack() {
        if(!this.isAtCurrentContextPage()) {
            return
        }

        u(`.audiosContainer .audioEmbed[data-realid='${this.current_track_id}'] .audioEntry, .audios_padding .audioEmbed[data-realid='${this.current_track_id}'] .audioEntry`).addClass('nowPlaying')
    }

    __renewContext() {
        let context = Object.assign({
            url: location.pathname + location.search
        }, window.__current_page_audio_context)
        this.pause()
        this.__resetContext()
        this.context.object = context
    }

    __resetContext() {
        this.context = {
            object: {},
            pagesCount: 0,
            count: 0,
            playedPages: [],
        }
        this.tracks = []
        this.listen_coef = 0
    }

    async _handlePageTransition() {
        if (!this.audioPlayer) return
        if (this.isAtAudiosPage() && !this.tracks.length && window.__current_page_audio_context) {
            this.context.object = { ...window.__current_page_audio_context, url: location.pathname + location.search }
            await this.loadContext(this.context.object.page ?? 1)
        }
        this.__linked_player_id = null
        this.__updateFace()
        this.__highlightActiveTrack()
        this.audioPlayer.onvolumechange?.()
        this.audioPlayer.ontimeupdate?.()
    }

    __setFavicon(state = 'playing') {
        if (window.Favicon) {
            window.Favicon.setMusic(state);
        } else if (typeof setFavicon === 'function') {
            setFavicon(state === 'playing' ? 'play' : 'pause');
        }
    }

    __findTrack(id, return_index = false) {
        if(return_index) {
            try {
                return this.tracks.indexOf(this.tracks.find(item => item.id == id))
            } catch(e) {
                return -1
            }
        }

        try {
            return this.tracks.find(item => item.id == id)
        } catch(e) {
            return null
        }
    }

    __findByIndex(index) {
        return this.tracks[index]
    }

    __setMediaSessionActions() {
        if (!navigator.mediaSession) return
        navigator.mediaSession.setActionHandler('play', async () => {
            await window.player.play()
        });
        navigator.mediaSession.setActionHandler('pause', () => {
            window.player.pause()
        });
        navigator.mediaSession.setActionHandler('previoustrack', async () => { await window.player.playPreviousTrack() });
        navigator.mediaSession.setActionHandler('nexttrack', async () => { await window.player.playNextTrack() });
        navigator.mediaSession.setActionHandler("seekto", async (details) => {
            window.player.audioPlayer.currentTime = details.seekTime
        });
    }

    __appendTracks(list, after = true) {
        const uniqueList = []
        list.forEach(item => {
            if(!this.hasTrackWithId(item.id) && !uniqueList.some(u => u.id == item.id)) {
                uniqueList.push(item)
            }
        })

        if(uniqueList.length === 0) {
            return
        }

        if(after) {
            this.tracks = this.tracks.concat(uniqueList)
        } else {
            this.tracks = uniqueList.concat(this.tracks)
        }

    }

    __updateFace() {
        if (!this.audioPlayer) return
        this.uiPlayer.find('.repeatButton').each(button => {
            button.classList.toggle('pressed', this.audioPlayer.loop)
            button.setAttribute('aria-pressed', String(this.audioPlayer.loop))
        })
        let _c = null
        if (this.currentTrack) {
            _c = new AudioTrack(this.currentTrack)
        }

        const prev_button = this.uiPlayer.find('.audio_page_player_prev')
        const next_button = this.uiPlayer.find('.audio_page_player_next')

        // Wow! A lot of shitcode!
        if(!this.previousTrack) {
            prev_button.addClass('lagged')
        } else {
            prev_button.removeClass('lagged')
            prev_button.attr('data-title', ovk_proc_strtr(escapeHtml(this.previousTrack.name), 50))
        }

        if(!this.nextTrack) {
            next_button.addClass('lagged')
        } else {
            next_button.removeClass('lagged')
            next_button.attr('data-title', ovk_proc_strtr(escapeHtml(this.nextTrack.name), 50))
        }

        if(!this.audioPlayer.paused) {
            this.uiPlayer.find('.playButton').addClass('pause')
            u('#head_play_btn').addClass('playing')
            if(this.linkedInlinePlayer) {
                this.linkedInlinePlayer.find('.playerButton .playIcon').addClass('paused')
            }
        } else {
            this.uiPlayer.find('.playButton').removeClass('pause')
            u('#head_play_btn').removeClass('playing')
            if(this.linkedInlinePlayer) {
                this.linkedInlinePlayer.find('.playerButton .playIcon').removeClass('paused')
            }
        }

        if(_c) {
            this.uiPlayer.find('.audio_page_player_title_song_title').text(_c.getTitle())
            this.uiPlayer.find('.trackInfo .trackPerformers').html('')
            const performers = _c.getPerformers()
            const lastPerformer = performers[performers.length - 1]
            performers.forEach(performer => {
                this.uiPlayer.find('.trackInfo .trackPerformers').append(
                    `<a href='/search?section=audios&order=listens&only_performers=on&q=${encodeURIComponent(performer.escapeHtml())}'>${performer.escapeHtml()}${(performer != lastPerformer ? ', ' : '')}</a>`)
            })
        } else {
            this.uiPlayer.find('.audio_page_player_title_song_title').text(tr('track_noname'))
            this.uiPlayer.find('.trackInfo .trackPerformers').html(`<a>${tr('track_unknown')}</a>`)
        }

        if (u('.bigPlayer #album_info').length > 0) {
            if (_c != null && _c.hasPlaylist() && u('.playlistInfo').length == 0) {
                u('.bigPlayer').addClass('album_shown')
                u('.bigPlayer #album_info img').attr('src', _c.getPlaylistCover())
                u('.bigPlayer #album_info #album_embed_name').html(escapeHtml(ovk_proc_strtr(_c.getPlaylistName(), 60)))
                u('.bigPlayer #album_info a').attr('href', _c.getPlaylistURL())
            } else {
                u('.bigPlayer').removeClass('album_shown')
            }
        }


        u(`.tip_result`).remove()

    }

    __updateTime(new_time) {
        const duration = this.currentTrack?.length || 0
        this.uiPlayer.find(".trackInfo .time").html(fmtTime(new_time))
        if(this.timeType == 1) {
            this.uiPlayer.find(".trackInfo .elapsedTime").html(fmtTime(duration))
        } else {
            this.uiPlayer.find(".trackInfo .elapsedTime").html(getRemainingTime(duration, new_time))
        }
    }

    __updateMediaSession() {
        if (!navigator.mediaSession || typeof MediaMetadata !== 'function') return
        const album = document.querySelector(".playlistBlock")
        const cur = new AudioTrack(this.currentTrack)

        navigator.mediaSession.metadata = new MediaMetadata({
            title: escapeHtml(cur.getName()),
            artist: escapeHtml(cur.getPerformer()),
            album: cur.getPlaylistName(),
            artwork: [{ src: cur.getPlaylistCover()}],
        })
    }

    async __countListen() {
        let playlist = 0
        if(!this.listen_coef) {
            return false
        }

        if(this.context.object && this.context.object.name == 'playlist_context') {
            playlist = this.context.object.entity_id
        }

        const form_data = new FormData
        form_data.append('hash', u("meta[name=csrf]").attr("value"))
        form_data.append('playlist', playlist)
        if(this.context.object) {
            form_data.append('listened_from', this.context.object.url)
        }

        const req = await fetch(`/audio${this.currentTrack.id}/listen`, {
            method: 'POST',
            body: form_data
        })
        const res = await req.json()
        if(res.success) {
            console.log('Listen is counted')
        } else {
            console.log('Listen is not counted ! ! !')
        }
    }

    clearQueue() {
        if (!this.audioPlayer) return
        this.current_track_id = null
        this.audioPlayer.pause()
        this.__resetContext()
        this.__linked_player_id = null
        this.audioPlayer.currentTime = 0
        u('.nowPlaying').removeClass('nowPlaying')
        u('.audioEntry .subTracks.shown').removeClass('shown')
        u('.audioEntry .playIcon.paused').removeClass('paused')
        this.syncProgress()
        this.undump()
        this.__updateFace()
        window.Favicon?.clear()
        if (navigator.mediaSession) {
            navigator.mediaSession.playbackState = 'none'
            navigator.mediaSession.metadata = null
        }
    }

    bigPlayer_toggleCountBlock() {
        $(".summaryBarHideable").slideToggle(300, "linear")
    }

    bigPlayer_page_toggleCompactness() {
        // this state is not saving
        const btn = u('#summarySwitchButton')
        if(btn.html() == "-") {
            btn.html("+")
        } else {
            btn.html("-")
        }

        u('.audiosContainer').toggleClass('winamp_mode')
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    let parsed = null
    try {
        parsed = JSON.parse(localStorage.getItem('audio.lastDump'))
    } catch(e) {}
    if(!window.openvk?.current_id) {
        return
    }

    if(parsed) {
        await window.player.init(null)
        await window.player.loadDump(parsed)
        await window.player._handlePageTransition()
    } else {
        await window.player.init(window.__current_page_audio_context)
    }
})

window.addEventListener('beforeunload', (e) => {
    if (window.player.audioPlayer) window.player.dump()
})

u(document).on("click", '.audioEntry .audioEntryWrapper .status', (e) => {
    const target = u(e.target)
    const wrapper = target.closest(".audioEmbed")
    const play_button = wrapper.find(".playerButton .playIcon")

    if (!e.target.matches("a, .withLyrics, .playIcon") && !wrapper.hasClass('processed')) {
        play_button.nodes[0].click()
    }
})

u(document).on('click', '.audioEntry .playerButton > .playIcon', async (e) => {
    const audioPlayer = u(e.target).closest('.audioEmbed')
    const id = Number(audioPlayer.attr('data-realid'))
    if(!window.player) {
        return
    }

    if(window.openvk.current_id == 0) {
        return
    }

    let _nodes = null
    let _container_node = null

    const try_these_containers = [".attachments", ".content_list", ".generic_audio_list", ".audiosInsert", ".scroll_container", ".container_gray"]
    try_these_containers.forEach(__container => {
        const matched = u(e.target).closest(__container)
        if(matched.length > 0) {
            window.player.connectionType = __container
            _container_node = matched.nodes[0]
            _nodes = matched.find('.audioEmbed').nodes
        }
    })

    const fromQueue = Boolean(e.target.closest('[data-audio-sort="queue"]'))
    const fromPage = !fromQueue && window.player.isAtAudiosPage() && !e.target.closest('.ovk-msg-all, .attachments')
    const pageContext = window.__current_page_audio_context
    if (fromPage && pageContext && !window.player.isAtCurrentContextPage()) {
        window.player.__resetContext()
        window.player.context.object = { ...pageContext, url: location.pathname + location.search }
        await window.player.loadContext(pageContext.page ?? 1)
    }
    const isDifferentContainer = _container_node && window.player.__container_node !== _container_node
    if(!fromQueue && (!window.player.hasTrackWithId(id) || isDifferentContainer) && !fromPage) {
        window.player.__container_node = _container_node
        window.player.__resetContext()
        window.player.context.object = { preserveSelection: true }
        _nodes ??= [audioPlayer.first()]
        if(_nodes.length) {
            const seenIds = new Set()
            _nodes.forEach(el => {
                const tempAudio = u(el)
                const realId = Number(tempAudio.attr('data-realid'))
                if(!realId || seenIds.has(realId) || el.matches('.processed, .withdrawn')) {
                    return
                }
                seenIds.add(realId)
                const [performer, ...name] = (tempAudio.attr('data-name') || '').split(' — ')
                window.player.appendTrack({
                    'id': realId,
                    'available': true, // , судя по всему
                    'keys': JSON.parse(tempAudio.attr('data-keys')),
                    'length': Number(tempAudio.attr('data-length')),
                    'url': tempAudio.attr('data-url'),
                    'name': name.join(' — '),
                    performer
                })
            })
        }
    } else if(!window.player.hasTrackWithId(id) && fromPage) {
        // Track isn't in the loaded pages yet (e.g. jumped ahead/behind more than one
        // page's worth of tracks). Walk outward from the already-loaded page range instead
        // of resetting the whole context, since __renewContext()/pause() would stop the
        // currently playing track for no reason and reloading page 1 won't necessarily
        // contain the clicked track at all.
        const pc = window.player.context
        let highPage = pc.playedPages.length > 0 ? Math.max(...pc.playedPages) : 0
        let lowPage = pc.playedPages.length > 0 ? Math.min(...pc.playedPages) : 1

        while(!window.player.hasTrackWithId(id) && (highPage < pc.pagesCount || lowPage > 1)) {
            if(highPage < pc.pagesCount) {
                highPage++
                await window.player.loadContext(highPage, true)
            }
            if(!window.player.hasTrackWithId(id) && lowPage > 1) {
                lowPage--
                await window.player.loadContext(lowPage, false)
            }
        }
    }

    if (!window.player.hasTrackWithId(id)) return
    if(window.player.current_track_id != id) {
        await window.player.setTrack(id, null, { preserveContext: !fromPage })
    }

    if(window.player.audioPlayer.paused) {
        await window.player.play()

        if(!fromPage && !fromQueue) {
            u('.audioEntry .playerButton .playIcon.paused').removeClass('paused')
            u(e.target).addClass('paused')
        }
    } else {
        window.player.pause()
    }

    if(!fromPage && !fromQueue) {
        window.player.linkPlayer(audioPlayer)
        u('.audioEntry .subTracks.shown').removeClass('shown')
        audioPlayer.find('.subTracks').addClass('shown')
    }
})

u(document).on('click', '.bigPlayer .playButton', async (e) => {
    if (!window.player.audioPlayer) return
    if(window.player.audioPlayer.paused) {
        await window.player.play()
    } else {
        window.player.pause()
    }
})

u(document).on('click', '.bigPlayer .audio_page_player_next', async (e) => {
    await window.player.playNextTrack()
})

u(document).on('click', '.bigPlayer .audio_page_player_prev', async (e) => {
    await window.player.playPreviousTrack()
})

u(document).on("click", ".bigPlayer .elapsedTime", (e) => {
    if(window.player.current_track_id == 0)
        return

    const res = window.player.timeType == 0 ? 1 : 0
    window.player.timeType = res
    window.player.__updateTime(window.player.audioPlayer.currentTime)
})

u(document).on("click", ".bigPlayer .additionalButtons .repeatButton", (e) => {
    if(window.player.current_track_id == 0)
        return

    const loop = window.player.audioPlayer.loop = !window.player.audioPlayer.loop
    for (const button of document.querySelectorAll('.bigPlayer .repeatButton')) {
        button.classList.toggle('pressed', loop)
        button.setAttribute('aria-pressed', String(loop))
    }
})

u(document).on("click", ".bigPlayer .additionalButtons .shuffleButton", async (e) => {
    if(window.player.current_track_id == 0)
        return

    await window.player.shuffle()
})

u(document).on('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return
    if(document.activeElement.closest('.page_header')) {
        return
    }

    if(!window.player || !window.player.isAtAudiosPage()) {
        return
    }

    if([32, 37, 39, 107, 109].includes(e.keyCode)) {
        if(window.messagebox_stack.length > 0)
            return

        e.preventDefault()
    }

    const arrow_click_offset = 3
    const volume_offset = 0.1
    switch(e.keyCode) {
        case 32:
            window.player.listen_coef -= 0.1
            if (window.player.audioPlayer.paused) window.player.play()
            else window.player.pause()
            break
        case 37:
            window.player.listen_coef -= 0.5
            window.player.audioPlayer.currentTime = window.player.audioPlayer.currentTime - arrow_click_offset
            break
        case 39:
            window.player.listen_coef -= 0.5
            window.player.audioPlayer.currentTime = window.player.audioPlayer.currentTime + arrow_click_offset
            break
        case 107:
            window.player.audioPlayer.volume = Math.max(Math.min(window.player.audioPlayer.volume + volume_offset, 1), 0)
            break
        case 109:
            window.player.audioPlayer.volume = Math.max(Math.min(window.player.audioPlayer.volume - volume_offset, 1), 0)
            break
        default:
            //console.log(e.keyCode)
            break
    }
})

u(document).on('keyup', (e) => {
    if (e.target.closest?.('input, textarea, select, button, a, [contenteditable]')) return
    if(document.activeElement.closest('.page_header')) {
        return
    }

    if(!window.player || !window.player.isAtAudiosPage()) {
        return
    }

    if([87, 65, 83, 68, 82, 77].includes(e.keyCode)) {
        if(window.messagebox_stack.length > 0)
            return

        e.preventDefault()
    }

    switch(e.keyCode) {
        case 87:
        case 65:
            window.player.playPreviousTrack()
            break
        case 83:
        case 68:
            window.player.playNextTrack()
            break
        case 82:
            document.querySelector(".bigPlayer .additionalButtons .repeatButton").click()
            break
        case 77:
            if (window.player.current_track_id != 0)
                window.player.audioPlayer.muted = !window.player.audioPlayer.muted
            break
    }
})

u(document).on("click", "#summarySwitchButton", (e) => {
    window.player.bigPlayer_page_toggleCompactness()
})


function updateSlider(event) {
    const slider = event.target.closest('.bigPlayer .selectableTrack, .audioEntry .subTracks .selectableTrack');
    const player = window.player;
    if (!slider || !player.audioPlayer || !(event.type === 'mousedown' ? event.button === 0 : event.buttons === 1)) return;
    const rect = slider.getBoundingClientRect();
    if (!rect.width) return;
    const position = (event.clientX - rect.left) / rect.width;
    const value = position < .02 ? 0 : position > .98 ? 1 : position;
    if (slider.closest('.volumePanel, .volumeTrackWrapper')) player.audioPlayer.volume = value;
    else if (player.currentTrack) player.audioPlayer.currentTime = value * player.currentTrack.length;
}
document.addEventListener('mousedown', updateSlider);
document.addEventListener('mousemove', updateSlider);

})();
