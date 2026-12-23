// ovk-equiv: Web/static/js/al_music.js (AudioPlayer, playback controls, top player, audio layer)
(function () {
'use strict';

const vkify = window.vkify = window.vkify || {};
vkify.musicPopup = vkify.musicPopup || {};

const musicLayers = new WeakMap();
const queueActionSources = new WeakMap();
const queueListControllers = new WeakMap();
const browserPlayHandlers = new WeakMap();
const musicLoading = '<div class="audio_layer_loading" role="status"><div class="pr"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>';
const artworkRows = '.audioEmbed:has(.audio_row__cover .playIcon)';
const audioDestinationTriggers = '[data-audio-action="add-playlist"], [data-audio-action="add-group"]';

function getCsrf() {
    if (typeof vkify.getCsrf === 'function') return vkify.getCsrf();
    return document.querySelector('meta[name="csrf"]')?.getAttribute('value') || '';
}

function escapeText(value) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(String(value ?? ''));
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function formatDuration(seconds) {
    if (typeof window.fmtTime === 'function') return window.fmtTime(seconds);
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = Math.floor(s / 60);
    const secs = s % 60;
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatRemaining(duration, current) {
    if (typeof window.getRemainingTime === 'function') return window.getRemainingTime(duration, current);
    return `-${formatDuration(Math.max(0, (Number(duration) || 0) - (Number(current) || 0)))}`;
}

function truncateText(text, maxLength) {
    const str = String(text ?? '');
    if (typeof window.ovk_proc_strtr === 'function') return window.ovk_proc_strtr(str, maxLength);
    return str.length > maxLength ? `${str.slice(0, maxLength)}...` : str;
}

function audioCoverUrl(source) {
    if (typeof source !== 'string' || !source) return '';
    try {
        const url = new URL(source, location.origin);
        if (/^https?:$/.test(url.protocol)) return url.href;
    } catch {}
    return '';
}

function parseTrackFromRow(row) {
    const id = Number(row?.dataset?.realid);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const url = row.dataset.url;
    let keys = {};
    try {
        keys = JSON.parse(row.dataset.keys || '{}');
    } catch {}
    let performer = row.querySelector('.performer')?.textContent?.trim() || '';
    let name = row.querySelector('.info .title')?.textContent?.trim() || '';
    if (!performer && !name) {
        const parts = (row.dataset.name || '').split(' — ');
        performer = parts[0] || '';
        name = parts.slice(1).join(' — ');
    }
    return {
        id,
        available: true,
        keys,
        length: Number(row.dataset.length) || 0,
        url,
        name,
        performer,
    };
}

// Shared HTML fragment fetcher for /audios/context (replaces audio_context.js).
vkify.fetchAudioContext = async function (context, entity, page, { signal, actions, query, type } = {}) {
    const params = new FormData();
    for (const [key, value] of Object.entries({ context, context_entity: entity, page, returnPlayers: 1 })) {
        params.set(key, value);
    }
    if (actions) params.set('vkifyTrackActions', '1');
    if (query) {
        params.set('query', query);
        params.set('type', type || 'by_name');
    }
    return ContentFetcher.postForm('/audios/context', params, {
        signal, responseType: 'document', skipRedirectError: true, validate: response => !response.redirected,
    });
};

function buildJsonContextForm(contextObject, page) {
    const formData = new FormData();
    switch (contextObject.name) {
        case 'entity_audios':
        case 'playlist_context':
        case 'alone_audio':
            formData.append('context', contextObject.name);
            formData.append('context_entity', contextObject.entity_id);
            break;
        case 'classic_search_context':
            formData.append('context', contextObject.name);
            formData.append('context_entity', JSON.stringify({
                order: contextObject.order,
                invert: contextObject.invert,
                genre: contextObject.genre,
                only_performers: contextObject.only_performers,
                with_lyrics: contextObject.with_lyrics,
                query: contextObject.query,
            }));
            break;
        case 'uploaded':
            formData.append('context', contextObject.name);
            break;
    }
    formData.append('page', page);
    formData.append('hash', getCsrf());
    return formData;
}

class AudioTrack {
    constructor(item) {
        this.item = item;
    }

    getTitle() {
        return this.item.name || '';
    }

    getPerformer() {
        return this.item.performer || '';
    }

    getPerformers() {
        return this.getPerformer().split(',').map(p => p.trim()).filter(Boolean);
    }

    getName() {
        return `${this.getPerformer()} — ${this.getTitle()}`;
    }

    getId() {
        return this.item.id;
    }

    getPlaylistCover() {
        if (this.item.album?.cover_url) return this.item.album.cover_url;
        return '/assets/packages/static/openvk/img/song.jpg';
    }

    getPlaylistName() {
        if (this.item.album?.title) return this.item.album.title;
        return 'ovk audios';
    }

    getPlaylistURL() {
        if (this.item.album) {
            return `/playlist${this.item.album.owner_id}_${this.item.album.id}`;
        }
        return '#';
    }

    hasPlaylist() {
        return this.item.album != null;
    }
}

class AudioPlayer {
    constructor() {
        this.context = {
            object: {},
            pagesCount: 0,
            count: 0,
            playedPages: [],
        };
        this.engine = null;
        this.__linked_player_id = null;
        this.__container_node = null;
        this.connectionType = null;
        this.current_track_id = 0;
        this.listen_coef = 0;
        this.tracks = [];
        this._subscribers = new Map();
    }

    on(owner, events, callback) {
        if (!owner || typeof callback !== 'function') return this;
        const names = String(events || '').trim().split(/\s+/).filter(Boolean);
        let list = this._subscribers.get(owner);
        if (!list) {
            list = [];
            this._subscribers.set(owner, list);
        }
        for (const event of names) {
            if (!list.some(entry => entry.event === event && entry.callback === callback)) {
                list.push({ event, callback });
            }
        }
        return this;
    }

    off(owner, events) {
        if (!owner || !this._subscribers.has(owner)) return this;
        if (!events) {
            this._subscribers.delete(owner);
            return this;
        }
        const names = new Set(String(events).trim().split(/\s+/).filter(Boolean));
        const remaining = this._subscribers.get(owner).filter(entry => !names.has(entry.event));
        if (remaining.length) this._subscribers.set(owner, remaining);
        else this._subscribers.delete(owner);
        return this;
    }

    notify(event, ...args) {
        for (const list of Array.from(this._subscribers.values())) {
            for (const entry of list.slice()) {
                if (entry.event !== event) continue;
                try {
                    entry.callback(...args);
                } catch (err) {
                    console.error('[AudioPlayer] subscriber error:', event, err);
                }
            }
        }
    }

    // 0 - remaining time before end; 1 - full track duration
    get timeType() {
        return Number(localStorage.getItem('audio.timeType') ?? 0);
    }

    set timeType(value) {
        localStorage.setItem('audio.timeType', String(value));
    }

    get audioPlayer() {
        return this.engine?.audio || null;
    }

    get dashPlayer() {
        return this.engine?.dashPlayer || null;
    }

    get linkedInlinePlayer() {
        if (!this.__linked_player_id) return null;
        return document.getElementById(this.__linked_player_id);
    }

    get currentTrack() {
        return this.__findTrack(this.current_track_id);
    }

    get previousTrack() {
        const index = this.__findTrack(this.current_track_id, true);
        return index > 0 ? this.tracks[index - 1] : undefined;
    }

    get nextTrack() {
        const index = this.__findTrack(this.current_track_id, true);
        return index >= 0 ? this.tracks[index + 1] : undefined;
    }

    isPlaying() {
        return Boolean(this.engine && !this.engine.isPaused() && this.currentTrack);
    }

    async init(inputContext) {
        if (this.engine) return;
        const context = inputContext
            ? { url: location.pathname + location.search, ...inputContext }
            : null;
        this.context.object = context;

        const Engine = window.AudioPlayerHTML5;
        if (typeof Engine !== 'function') {
            throw new Error('AudioPlayerHTML5 is not loaded');
        }

        const savedVolume = Number(localStorage.getItem('audio.volume') ?? 1);
        this.engine = new Engine({
            onTimeUpdate: () => this.syncProgress(),
            onLoadedMetadata: () => this.syncProgress(),
            onVolumeChange: () => {
                if (!this.engine.isMuted()) {
                    localStorage.setItem('audio.volume', String(this.engine.audio.volume));
                }
                this.syncVolume();
            },
            onProgress: () => this._handleBufferedProgress(),
            onPlay: () => {
                if (navigator.mediaSession) navigator.mediaSession.playbackState = 'playing';
                this.__updateFace();
                this.notify('start', this.currentTrack);
            },
            onPause: () => {
                if (navigator.mediaSession) {
                    navigator.mediaSession.playbackState = this.currentTrack ? 'paused' : 'none';
                }
                this.__updateFace();
                this.notify('pause', this.currentTrack);
            },
            onEnded: (event) => this._handleEnded(event),
        }, { initialVolume: savedVolume });

        this.__setMediaSessionActions();
        if (inputContext) await this.loadContext(context.page ?? 1);
        this.syncVolume();
        this.syncProgress();
        this.__updateFace();
    }

    _handleBufferedProgress() {
        const end = this.engine?.getBufferedEnd() || 0;
        const duration = this.engine?.getDuration() || Number(this.currentTrack?.length || 0);
        if (end > 0 && duration > 0) {
            this.listen_coef += 1.25;
            const percentage = Math.max(0, Math.min(100, (end / duration) * 100));
            const width = `${percentage.toFixed(2)}%`;
            for (const bar of document.querySelectorAll('.bigPlayer .track .selectableTrackLoadProgress .load_bar')) {
                bar.style.width = width;
            }
            const inlineBar = this.linkedInlinePlayer?.querySelector('.lengthTrackWrapper .selectableTrackLoadProgress .load_bar');
            if (inlineBar) inlineBar.style.width = width;
            this.notify('buffered', percentage);
        }
        if (this.listen_coef > 5) {
            this.__countListen();
            this.listen_coef = -10;
        }
    }

    async _handleEnded(event) {
        event?.preventDefault?.();
        this.notify('ended', this.currentTrack);

        if (!this.nextTrack && this.hasContext() && !this.context.playedPages.includes(1)) {
            await this.loadContext(1, false);
            const first = this.__findByIndex(0);
            if (first) {
                await this.setTrack(first.id, null, { preserveContext: true });
                await this.play();
            }
        } else {
            await this.playNextTrack();
        }

        const linked = this.linkedInlinePlayer;
        if (linked && this.connectionType) {
            const parent = linked.closest(this.connectionType);
            const nextRow = parent?.querySelector(`.audioEmbed[data-realid='${this.current_track_id}']`);
            for (const el of document.querySelectorAll('.audioEntry .subTracks.shown')) {
                el.classList.remove('shown');
            }
            if (nextRow) {
                nextRow.querySelector('.subTracks')?.classList.add('shown');
                this.linkPlayer(nextRow);
            }
        }
    }

    syncSlider(control, inline, percent) {
        const value = Math.max(0, Math.min(100, Number(percent) || 0)).toFixed(3);
        const sliders = [
            ...document.querySelectorAll(`.bigPlayer ${control} .selectableTrack`),
            ...(this.linkedInlinePlayer ? this.linkedInlinePlayer.querySelectorAll(`${inline} .selectableTrack`) : []),
        ];
        for (const slider of sliders) {
            slider.querySelector('.slider')?.style.setProperty('left', `calc(${value}% - 6.5px)`);
            slider.querySelector('.selectableTrackPlayed')?.style.setProperty('width', `${value}%`);
        }
    }

    syncVolume() {
        if (!this.engine) return;
        const percent = this.engine.getVolume() * 100;
        this.syncSlider('.volumePanel', '.volumeTrackWrapper', percent);
        this.notify('volume', percent);
    }

    syncProgress() {
        const length = Number(this.currentTrack?.length || 0);
        const rawTime = this.engine?.getCurrentTime() || 0;
        const time = length > 0 ? Math.min(length, rawTime) : 0;
        this.__updateTime(time);
        this.syncSlider('.trackPanel .track', '.lengthTrackWrapper', length ? (time * 100) / length : 0);
        const miniTimer = this.linkedInlinePlayer?.querySelector('.mini_timer .nobold');
        if (miniTimer) miniTimer.textContent = formatDuration(time);
        this.notify('progress', time, length);
    }

    async loadContext(page = 1, after = true) {
        const context = this.context;
        page = Number(page);
        if (!context.object || !Number.isSafeInteger(page) || page < 1) return false;
        if (context.playedPages.includes(page)) return true;

        const formData = buildJsonContextForm(context.object, page);
        context.playedPages.push(page);
        try {
            const req = await fetch('/audios/context', { method: 'POST', body: formData });
            const res = await req.json();
            if (this.context !== context) return false;
            if (!req.ok || !res.success || !Array.isArray(res.items)) throw new Error('Invalid audio context');
            context.pagesCount = res.pagesCount;
            context.count = res.count;
            this.__appendTracks(res.items, after);
            this.notify('queue', this.tracks);
            return true;
        } catch {
            if (this.context !== context) return false;
            context.playedPages = context.playedPages.filter(item => item !== page);
            window.makeError?.(tr('unable_to_load_queue'));
            return false;
        }
    }

    linkPlayer(node) {
        const el = node?.nodes ? node.nodes[0] : node;
        this.__linked_player_id = el?.getAttribute?.('id') || null;
        this.syncVolume();
        this.syncProgress();
    }

    async setTrack(id, ref = null, { preserveContext = this.context.object?.preserveSelection } = {}) {
        if (!this.tracks) return;

        if (!preserveContext && ref !== 'localstorage' && window.__current_page_audio_context &&
            (!this.context.object || this.context.object.url !== location.pathname + location.search)) {
            this.__renewContext();
            await this.loadContext(window.__current_page_audio_context.page ?? 1);
            const hashPage = parseInt(location.hash.replace('#', ''), 10);
            const paramPage = new URL(location.href).searchParams.get('p');
            if (!Number.isNaN(hashPage)) await this.loadContext(hashPage);
            else if (paramPage) await this.loadContext(Number(paramPage));
            this.__updateFace();
        }

        this.listen_coef = 0.0;
        const previousId = this.current_track_id;
        this.current_track_id = id;
        const track = this.currentTrack;
        if (!track) {
            this.current_track_id = previousId;
            return;
        }

        this.__highlightActiveTrack();
        if (navigator.mediaSession?.setPositionState && Number(track.length) > 0) {
            try {
                navigator.mediaSession.setPositionState({ duration: Number(track.length) });
            } catch {}
        }
        this.__updateMediaSession();
        this.engine?.load(track.url, track.keys);

        if (!this.nextTrack && this.hasContext() && this.context.playedPages.length &&
            Math.max(...this.context.playedPages) < this.context.pagesCount) {
            await this.loadContext(Number(Math.max(...this.context.playedPages)) + 1, true);
        }
        if (!this.previousTrack && this.hasContext() && this.context.playedPages.length &&
            Math.min(...this.context.playedPages) > 1) {
            await this.loadContext(Math.min(...this.context.playedPages) - 1, false);
        }

        if (ref !== 'localstorage') this.dump();

        this.__updateFace();
        this.syncProgress();
        this.syncVolume();

        if (this.isAtAudiosPage()) {
            document.title = truncateText(`${track.performer} — ${track.name}`, 255);
        }
        this.notify('curr', track);
    }

    hasContext() {
        return Boolean(this.context.object?.url);
    }

    switchTracks(id1, id2) {
        const i1 = this.__findTrack(id1, true);
        const i2 = this.__findTrack(id2, true);
        if (i1 < 0 || i2 < 0) return;
        [this.tracks[i1], this.tracks[i2]] = [this.tracks[i2], this.tracks[i1]];
        this.dump();
        this.__updateFace();
        this.notify('queue', this.tracks);
    }

    appendTrack(object, after = true) {
        this.__appendTracks([object], after);
        this.notify('queue', this.tracks);
    }

    updateTrack(id, patch) {
        const track = this.__findTrack(id);
        if (!track) return false;
        Object.assign(track, patch);
        this.dump();
        if (Number(this.current_track_id) === Number(id)) {
            this.__updateMediaSession();
            if (this.isAtAudiosPage()) {
                document.title = truncateText(`${track.performer} — ${track.name}`, 255);
            }
        }
        this.__updateFace();
        return true;
    }

    async removeTrack(id) {
        const index = this.__findTrack(id, true);
        if (index < 0) return false;
        const wasCurrent = Number(this.current_track_id) === Number(id);
        const wasPlaying = this.isPlaying();
        this.tracks.splice(index, 1);
        if (this.context.count > 0) this.context.count--;
        if (wasCurrent) {
            const replacement = this.tracks[index] || this.tracks[index - 1];
            if (replacement) {
                await this.setTrack(replacement.id, null, { preserveContext: true });
                if (wasPlaying) await this.play();
            } else {
                this.clearQueue();
                return true;
            }
        }
        this.dump();
        this.__updateFace();
        this.notify('queue', this.tracks);
        return true;
    }

    hasTrackWithId(id) {
        return this.__findTrack(id, true) !== -1;
    }

    async play() {
        if (!this.currentTrack || !this.engine) return;
        await this.engine.play();
        if (navigator.mediaSession) navigator.mediaSession.playbackState = 'playing';
        this.__updateFace();
        this.notify('start', this.currentTrack);
    }

    pause() {
        if (!this.currentTrack || !this.engine) return;
        this.engine.pause();
        if (navigator.mediaSession) navigator.mediaSession.playbackState = 'paused';
        this.__updateFace();
        this.notify('pause', this.currentTrack);
    }

    async playPreviousTrack() {
        if (!this.currentTrack) return;
        let candidate = this.previousTrack;
        while (candidate?.withdrawn) {
            const index = this.__findTrack(candidate.id, true);
            candidate = index > 0 ? this.tracks[index - 1] : null;
        }
        if (!candidate) return;
        await this.setTrack(candidate.id, null, { preserveContext: true });
        await this.play();
    }

    async playNextTrack() {
        if (!this.currentTrack) return;
        let candidate = this.nextTrack;
        while (candidate?.withdrawn) {
            const index = this.__findTrack(candidate.id, true);
            candidate = index >= 0 ? this.tracks[index + 1] : null;
        }
        if (!candidate) return;
        await this.setTrack(candidate.id, null, { preserveContext: true });
        await this.play();
    }

    async shuffle() {
        if (!this.tracks.length) return;
        for (let i = this.tracks.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.tracks[i], this.tracks[j]] = [this.tracks[j], this.tracks[i]];
        }
        this.notify('queue', this.tracks);
        await this.setTrack(this.tracks[0].id, null, { preserveContext: true });
        await this.play();
    }

    isAtAudiosPage() {
        return Boolean(document.querySelector('[data-audio-player="page"].bigPlayer'));
    }

    isAtCurrentContextPage() {
        return this.isAtAudiosPage() && this.context.object?.url === location.pathname + location.search;
    }

    dump() {
        if (!this.engine || !this.tracks.length) {
            this.undump();
            return;
        }
        localStorage.setItem('audio.lastDump', JSON.stringify({
            context: this.context,
            current_track_id: this.current_track_id,
            tracks: this.tracks,
            time: this.engine.getCurrentTime(),
        }));
    }

    undump() {
        localStorage.removeItem('audio.lastDump');
        this.notify('update');
    }

    async loadDump(dumpObject) {
        this.context = dumpObject.context || this.context;
        this.tracks = Array.isArray(dumpObject.tracks) ? dumpObject.tracks : [];
        if (dumpObject.current_track_id && this.hasTrackWithId(dumpObject.current_track_id)) {
            this.current_track_id = dumpObject.current_track_id;
            await this.setTrack(this.current_track_id, 'localstorage');
        }
        if (dumpObject.time > 0 && this.currentTrack) {
            this.engine?.seek(dumpObject.time);
        }
        this.notify('queue', this.tracks);
    }

    __highlightActiveTrack() {
        for (const el of document.querySelectorAll('.audioEntry.nowPlaying')) {
            el.classList.remove('nowPlaying');
        }
        if (!this.current_track_id) return;
        const activeId = Number(this.current_track_id);
        if (this.isAtCurrentContextPage()) {
            for (const el of document.querySelectorAll(
                `.audiosContainer .audioEmbed[data-realid='${activeId}'] .audioEntry, ` +
                `.audios_padding .audioEmbed[data-realid='${activeId}'] .audioEntry`
            )) {
                if (!el.closest('.top_audio_layer')) el.classList.add('nowPlaying');
            }
        }
        if (window.musHtml) {
            window.musHtml.querySelector(`.audioEmbed[data-realid="${activeId}"] .audioEntry`)?.classList.add('nowPlaying');
        }
    }

    __renewContext() {
        const context = { url: location.pathname + location.search, ...window.__current_page_audio_context };
        this.pause();
        this.__resetContext();
        this.context.object = context;
    }

    __resetContext() {
        this.context = {
            object: {},
            pagesCount: 0,
            count: 0,
            playedPages: [],
        };
        this.tracks = [];
        this.listen_coef = 0;
        this.notify('queue', this.tracks);
        this.notify('update');
    }

    async _handlePageTransition() {
        if (!this.engine) return;
        if (this.isAtAudiosPage() && !this.tracks.length && window.__current_page_audio_context) {
            this.context.object = { ...window.__current_page_audio_context, url: location.pathname + location.search };
            await this.loadContext(this.context.object.page ?? 1);
        }
        this.__linked_player_id = null;
        this.__updateFace();
        this.__highlightActiveTrack();
        this.syncVolume();
        this.syncProgress();
    }

    __findTrack(id, returnIndex = false) {
        const index = this.tracks.findIndex(item => item?.id == id);
        if (returnIndex) return index;
        return index >= 0 ? this.tracks[index] : null;
    }

    __findByIndex(index) {
        return this.tracks[index];
    }

    __setMediaSessionActions() {
        if (!navigator.mediaSession) return;
        navigator.mediaSession.setActionHandler('play', async () => { await this.play(); });
        navigator.mediaSession.setActionHandler('pause', () => { this.pause(); });
        navigator.mediaSession.setActionHandler('previoustrack', async () => { await this.playPreviousTrack(); });
        navigator.mediaSession.setActionHandler('nexttrack', async () => { await this.playNextTrack(); });
        navigator.mediaSession.setActionHandler('seekto', (details) => {
            if (details?.seekTime != null) this.engine?.seek(details.seekTime);
        });
    }

    __appendTracks(list, after = true) {
        const unique = [];
        for (const item of list) {
            if (!this.hasTrackWithId(item.id) && !unique.some(existing => existing.id == item.id)) {
                unique.push(item);
            }
        }
        if (!unique.length) return;
        this.tracks = after ? this.tracks.concat(unique) : unique.concat(this.tracks);
    }

    __updateFace() {
        if (!this.engine) return;
        const loop = this.engine.isLoop();
        const playing = !this.engine.isPaused();
        const current = this.currentTrack ? new AudioTrack(this.currentTrack) : null;
        const prev = this.previousTrack;
        const next = this.nextTrack;

        for (const playerEl of document.querySelectorAll('.bigPlayer')) {
            for (const button of playerEl.querySelectorAll('.repeatButton')) {
                button.classList.toggle('pressed', loop);
                button.setAttribute('aria-pressed', String(loop));
            }
            for (const prevBtn of playerEl.querySelectorAll('.audio_page_player_prev')) {
                prevBtn.classList.toggle('lagged', !prev);
                if (prev) prevBtn.setAttribute('data-title', escapeText(truncateText(prev.name, 50)));
            }
            for (const nextBtn of playerEl.querySelectorAll('.audio_page_player_next')) {
                nextBtn.classList.toggle('lagged', !next);
                if (next) nextBtn.setAttribute('data-title', escapeText(truncateText(next.name, 50)));
            }
            for (const playBtn of playerEl.querySelectorAll('.playButton')) {
                playBtn.classList.toggle('pause', playing);
            }
            for (const titleEl of playerEl.querySelectorAll('.audio_page_player_title_song_title')) {
                titleEl.textContent = current ? current.getTitle() : tr('track_noname');
            }
            for (const perfEl of playerEl.querySelectorAll('.trackInfo .trackPerformers')) {
                perfEl.replaceChildren();
                if (current) {
                    const performers = current.getPerformers();
                    performers.forEach((performer, index) => {
                        if (index > 0) perfEl.append(', ');
                        const link = document.createElement('a');
                        link.href = `/search?section=audios&order=listens&only_performers=on&q=${encodeURIComponent(performer)}`;
                        link.textContent = performer;
                        perfEl.append(link);
                    });
                } else {
                    const fallback = document.createElement('a');
                    fallback.textContent = tr('track_unknown');
                    perfEl.append(fallback);
                }
            }
        }

        syncAllRowPlayback(this);
        updatePlayerCovers(this);
        this.notify('update', this.currentTrack);
    }

    __updateTime(newTime) {
        const duration = Number(this.currentTrack?.length || 0);
        const formattedCurrent = formatDuration(newTime);
        const formattedRight = this.timeType === 1
            ? formatDuration(duration)
            : formatRemaining(duration, newTime);
        for (const el of document.querySelectorAll('.bigPlayer .trackInfo .time')) {
            el.textContent = formattedCurrent;
        }
        for (const el of document.querySelectorAll('.bigPlayer .trackInfo .elapsedTime')) {
            el.textContent = formattedRight;
        }
    }

    __updateMediaSession() {
        if (!navigator.mediaSession || typeof MediaMetadata !== 'function' || !this.currentTrack) return;
        const cur = new AudioTrack(this.currentTrack);
        navigator.mediaSession.metadata = new MediaMetadata({
            title: cur.getName(),
            artist: cur.getPerformer(),
            album: cur.getPlaylistName(),
            artwork: [{ src: cur.getPlaylistCover() }],
        });
    }

    async __countListen() {
        if (!this.listen_coef || !this.currentTrack) return false;
        const playlist = this.context.object?.name === 'playlist_context' ? this.context.object.entity_id : 0;
        const formData = new FormData();
        formData.append('hash', getCsrf());
        formData.append('playlist', playlist);
        if (this.context.object?.url) {
            formData.append('listened_from', this.context.object.url);
        }
        try {
            const req = await fetch(`/audio${this.currentTrack.id}/listen`, { method: 'POST', body: formData });
            const res = await req.json();
            return Boolean(res?.success);
        } catch {
            return false;
        }
    }

    clearQueue() {
        if (!this.engine) return;
        this.current_track_id = null;
        this.engine.stop();
        this.__resetContext();
        this.__linked_player_id = null;
        for (const el of document.querySelectorAll('.nowPlaying')) el.classList.remove('nowPlaying');
        for (const el of document.querySelectorAll('.audioEntry .subTracks.shown')) el.classList.remove('shown');
        for (const el of document.querySelectorAll('.audioEntry .playIcon.paused')) el.classList.remove('paused');
        this.syncProgress();
        this.undump();
        this.__updateFace();
        if (navigator.mediaSession) {
            navigator.mediaSession.playbackState = 'none';
            navigator.mediaSession.metadata = null;
        }
        this.notify('stop');
    }
}

window.AudioPlayer = AudioPlayer;
if (!window.player) {
    window.player = new AudioPlayer();
}
window.getAudioPlayer = () => window.player;

function subscribePlayer(owner, events, handler) {
    const player = window.player;
    if (!player) return;
    if (typeof player.on === 'function') {
        player.on(owner, events, handler);
        return;
    }
    // Compatibility fallback for isolated test mocks that replace window.player before load.
    const hookKey = `__vkifyHooked_${owner}`;
    if (!player[hookKey]) {
        player[hookKey] = true;
        if (typeof player.__updateFace === 'function' && typeof vkify.hook === 'function') {
            vkify.hook(player, '__updateFace', handler, 'after');
        }
        if (player.audioPlayer) {
            player.audioPlayer.addEventListener('play', handler);
            player.audioPlayer.addEventListener('pause', handler);
            player.audioPlayer.addEventListener('ended', handler);
        }
    }
}

// =============================================================================
// Artwork cache & row/player cover sync
// =============================================================================

const artworkCache = new Map();
const artworkCacheStorageKey = 'vkify.audio.artworkCache';
const artworkCacheMaxEntries = 500;
const artworkCacheHitTTL = 30 * 24 * 60 * 60 * 1000;
const artworkCacheMissTTL = 3 * 24 * 60 * 60 * 1000;
const artworkUrlPattern = /^https:\/\/[a-z0-9-]+\.mzstatic\.com\//i;
const artworkState = new WeakMap();
const artworkRequestInterval = 3100;
let artworkStore = null;
let artworkCacheGeneration = 0;
let nextArtworkRequest = 0;
let artworkObserver;

function artworkEnabled() {
    return document.body.classList.contains('mode-2018') &&
        Boolean(vkify.getSetting?.('audioArtwork'));
}

function artworkTitle(title) {
    return title.replace(/\s*[([](?:official\s+(?:music\s+)?video|official\s+audio|lyric\s+video)[)\]]\s*$/i, '').trim();
}

function isArtworkEntryFresh(entry, now = Date.now()) {
    if (!entry || !Array.isArray(entry.u) || typeof entry.t !== 'number') return false;
    const ttl = entry.u.length ? artworkCacheHitTTL : artworkCacheMissTTL;
    return now - entry.t >= 0 && now - entry.t < ttl;
}

function writeArtworkStore(store) {
    while (store.size > artworkCacheMaxEntries) {
        store.delete(store.keys().next().value);
    }
    const serialize = map => JSON.stringify({ v: 1, items: Object.fromEntries(map) });
    try {
        localStorage.setItem(artworkCacheStorageKey, serialize(store));
    } catch {
        const drop = Math.max(1, Math.ceil(store.size / 2));
        for (let i = 0; i < drop && store.size > 0; i++) {
            store.delete(store.keys().next().value);
        }
        try {
            localStorage.setItem(artworkCacheStorageKey, serialize(store));
        } catch {}
    }
}

function getArtworkStore() {
    if (artworkStore) return artworkStore;
    const store = new Map();
    const now = Date.now();
    let dirty = false;
    try {
        const raw = localStorage.getItem(artworkCacheStorageKey);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.v === 1 && parsed.items && typeof parsed.items === 'object') {
                for (const [key, value] of Object.entries(parsed.items)) {
                    const urls = Array.isArray(value?.u)
                        ? [...new Set(value.u.filter(url => typeof url === 'string' && artworkUrlPattern.test(url)))].slice(0, 3)
                        : null;
                    const entry = urls ? { u: urls, t: Number(value.t) } : null;
                    if (isArtworkEntryFresh(entry, now)) {
                        if (urls.length !== value.u.length) dirty = true;
                        store.set(key, entry);
                    } else {
                        dirty = true;
                    }
                }
            } else {
                dirty = true;
            }
        }
    } catch {
        dirty = true;
    }
    while (store.size > artworkCacheMaxEntries) {
        store.delete(store.keys().next().value);
        dirty = true;
    }
    artworkStore = store;
    if (dirty) {
        if (store.size) writeArtworkStore(store);
        else {
            try { localStorage.removeItem(artworkCacheStorageKey); } catch {}
        }
    }
    return store;
}

function getCachedArtwork(key) {
    const store = getArtworkStore();
    const entry = store.get(key);
    if (!entry) return null;
    if (!isArtworkEntryFresh(entry)) {
        store.delete(key);
        if (store.size) writeArtworkStore(store);
        else {
            try { localStorage.removeItem(artworkCacheStorageKey); } catch {}
        }
        return null;
    }
    return entry.u.slice();
}

function setCachedArtwork(key, urls) {
    const store = getArtworkStore();
    store.delete(key);
    store.set(key, { u: urls.slice(0, 3), t: Date.now() });
    writeArtworkStore(store);
}

function lookupArtwork(title, artist) {
    title = artworkTitle(title);
    const key = JSON.stringify([title, artist]);
    if (artworkCache.has(key)) return artworkCache.get(key);
    const cached = getCachedArtwork(key);
    if (cached !== null) {
        const hit = Promise.resolve(cached);
        if (artworkCache.size >= 250) artworkCache.delete(artworkCache.keys().next().value);
        artworkCache.set(key, hit);
        return hit;
    }
    const now = Date.now();
    const start = Math.max(now, nextArtworkRequest);
    if (start - now >= 12000) return null;
    nextArtworkRequest = start + artworkRequestInterval;
    const generation = artworkCacheGeneration;
    const request = new Promise(resolve => setTimeout(resolve, start - now)).then(async () => {
        if (!artworkEnabled() || generation !== artworkCacheGeneration) {
            artworkCache.delete(key);
            return '';
        }
        const query = new URLSearchParams({ term: `${artist} ${title}`, entity: 'song', limit: '10' });
        const endpoint = `https://itunes.apple.com/search?${query}`;
        const options = { credentials: 'omit', referrerPolicy: 'no-referrer' };
        let response = await fetch(endpoint, options);
        if ([429, 503].includes(response.status)) {
            await new Promise(resolve => setTimeout(resolve, 1500));
            if (!artworkEnabled() || generation !== artworkCacheGeneration) throw new Error('Artwork lookup disabled');
            response = await fetch(endpoint, options);
        }
        if (!response.ok) throw new Error('Artwork search failed');
        const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
        const results = (await response.json()).results || [];
        const urls = [...new Set(results.filter(track =>
            normalize(track.trackName) === normalize(title) &&
            normalize(track.artistName) === normalize(artist))
            .map(track => track.artworkUrl100)
            .filter(url => artworkUrlPattern.test(url || '')))].slice(0, 3);
        if (generation === artworkCacheGeneration) setCachedArtwork(key, urls);
        return urls;
    }).catch(() => {
        artworkCache.delete(key);
        return '';
    });
    if (artworkCache.size >= 250) artworkCache.delete(artworkCache.keys().next().value);
    artworkCache.set(key, request);
    return request;
}

function paintArtwork(cover, source, title, artist) {
    const mode = document.body.classList.contains('mode-2018');
    const local = mode ? audioCoverUrl(source) : '';
    const lookup = !local && title && artist && artworkEnabled();
    const key = JSON.stringify([local, lookup ? title : '', lookup ? artist : '']);
    if (artworkState.get(cover)?.key === key) return;
    const state = { key, lookup: Boolean(lookup) };
    artworkState.set(cover, state);
    cover.querySelector('.audio_cover_image')?.remove();
    const paint = (url, next = () => {}) => {
        if (!url || artworkState.get(cover) !== state) return;
        if (!cover.isConnected) {
            artworkState.delete(cover);
            return;
        }
        const img = document.createElement('img');
        img.className = 'audio_cover_image';
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { img.remove(); next(); }, { once: true });
        img.src = url;
        cover.append(img);
    };
    if (lookup) {
        const requestArtwork = () => {
            if (artworkState.get(cover) !== state) return;
            if (!cover.isConnected || !artworkEnabled()) {
                artworkState.delete(cover);
                return;
            }
            const request = lookupArtwork(title, artist);
            if (!request) {
                setTimeout(requestArtwork, artworkRequestInterval);
                return;
            }
            request.then(urls => {
                if (!urls) {
                    if (artworkState.get(cover) === state) artworkState.delete(cover);
                    return;
                }
                const attempt = index => {
                    if (artworkEnabled()) paint(urls[index], () => attempt(index + 1));
                };
                attempt(0);
            });
        };
        requestArtwork();
    }
    paint(local);
}

function updatePlayerCovers(player) {
    const track = player?.currentTrack;
    const context = player?.context?.object;
    const source = track && (context?.cover || track.album?.thumb?.photo_135);
    for (const label of document.querySelectorAll('.bigPlayer .audio_page_player_title')) {
        label.title = track ? `${track.name} — ${track.performer}` : '';
    }
    for (const cover of document.querySelectorAll('.bigPlayer .audio_page_player__cover')) {
        paintArtwork(cover, source, track?.name, track?.performer);
    }
}

function refreshRowArtwork(row, visible = false) {
    const cover = row.querySelector('.audio_row__cover .playIcon');
    if (!cover) return;
    const playlist = row.closest('[data-playlist-cover]');
    const source = playlist?.dataset.playlistCover || row.dataset.audioCover;
    if (!source && artworkEnabled() && !visible && artworkObserver) {
        artworkObserver.observe(row);
        return;
    }
    paintArtwork(cover, source, row.querySelector('.info .title')?.textContent.trim(),
        row.querySelector('.performer')?.textContent.trim());
}

function syncRowPlayback(row, player = window.player) {
    const isPlaying = typeof player?.isPlaying === 'function'
        ? player.isPlaying()
        : Boolean(player?.audioPlayer && !player.audioPlayer.paused);
    const playing = isPlaying && Number(player.current_track_id) === Number(row.dataset.realid);
    const icon = row.querySelector('.playerButton .playIcon');
    if (icon) icon.classList.toggle('paused', playing);
}

function syncAllRowPlayback(player = window.player) {
    for (const row of document.querySelectorAll('.audioEmbed[data-realid]')) {
        syncRowPlayback(row, player);
    }
}

vkify.musicPopup.getArtworkCacheCount = () => getArtworkStore().size;

vkify.musicPopup.clearArtworkCache = () => {
    artworkCacheGeneration++;
    artworkCache.clear();
    artworkStore = new Map();
    nextArtworkRequest = 0;
    try { localStorage.removeItem(artworkCacheStorageKey); } catch {}
    for (const cover of document.querySelectorAll('.bigPlayer .audio_page_player__cover, .audioEmbed .audio_row__cover .playIcon')) {
        if (artworkState.get(cover)?.lookup) {
            artworkState.delete(cover);
            cover.querySelector('.audio_cover_image')?.remove();
        }
    }
};

vkify.musicPopup.refreshArtwork = () => {
    if (window.player) updatePlayerCovers(window.player);
    syncAllRowPlayback(window.player);
    document.querySelectorAll(artworkRows).forEach(row => refreshRowArtwork(row));
};

window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== artworkCacheStorageKey) return;
    artworkStore = null;
    if (!event.newValue) {
        artworkCacheGeneration++;
        artworkCache.clear();
        nextArtworkRequest = 0;
    }
});

// =============================================================================
// Favicon subscriber
// =============================================================================

function updateFaviconFromPlayerState() {
    if (!window.Favicon) return;
    const player = window.player;
    if (!player?.currentTrack) {
        window.Favicon.clear();
        return;
    }
    window.Favicon.setMusic(player.audioPlayer?.paused === false ? 'play' : 'pause');
}

// =============================================================================
// Unified playback controls (rows, transport, sliders + hints, hotkeys, broadcast)
// =============================================================================

function bindAudioRowPlaybackOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioRowPlayback', bindAudioRowPlaybackOnce)) return;

    document.addEventListener('click', (event) => {
        if (!(event.target instanceof Element)) return;
        const status = event.target.closest('.audioEntry .audioEntryWrapper .status');
        if (!status) return;
        const wrapper = status.closest('.audioEmbed');
        if (!wrapper || wrapper.classList.contains('processed')) return;
        if (event.target.matches('a, .withLyrics, .playIcon')) return;
        wrapper.querySelector('.playerButton .playIcon')?.click();
    });

    document.addEventListener('click', async (event) => {
        if (!(event.target instanceof Element)) return;
        const playIcon = event.target.closest('.audioEmbed .playerButton > .playIcon');
        if (!playIcon) return;

        const audioRow = playIcon.closest('.audioEmbed');
        const id = Number(audioRow?.dataset.realid);
        const player = window.player;
        if (!audioRow || !id || !player || !window.openvk?.current_id) return;
        if (audioRow.matches('.processed, .withdrawn')) return;

        // 1. Popup browser lists (My music / Uploaded / Friend / Playlist).
        const browserList = audioRow.closest('.top_audio_layer [data-audio-layer-list]');
        if (browserList) {
            const handler = browserPlayHandlers.get(browserList);
            if (handler) {
                event.preventDefault();
                event.stopPropagation();
                await handler(audioRow);
                return;
            }
        }

        // 2. Search fast-tips dropdown.
        const fastTipList = audioRow.closest('#searchBoxFastTips .audio_module .content_list');
        if (fastTipList) {
            event.preventDefault();
            event.stopPropagation();
            if (!player.audioPlayer) return;
            const url = location.pathname + location.search;
            if (player.__container_node !== fastTipList || player.context.object?.name !== 'fasttip_search' || !player.hasTrackWithId(id)) {
                player.__resetContext();
                player.__container_node = fastTipList;
                player.connectionType = '.content_list';
                player.context.object = { url, name: 'fasttip_search', preserveSelection: true };
                player.context.pagesCount = 1;
                player.context.playedPages = [1];
                for (const row of fastTipList.querySelectorAll('.audioEmbed:not(.withdrawn):not(.processed)')) {
                    const track = parseTrackFromRow(row);
                    if (track && !player.hasTrackWithId(track.id)) player.appendTrack(track);
                }
            }
            if (!player.hasTrackWithId(id)) return;
            const changed = Number(player.current_track_id) !== id;
            if (changed) await player.setTrack(id, null, { preserveContext: true });
            if (changed || player.audioPlayer.paused) await player.play();
            else player.pause();
            linkInlineRow(player, audioRow);
            return;
        }

        const fromQueue = Boolean(audioRow.closest('[data-audio-sort="queue"]'));
        const fromPage = !fromQueue && player.isAtAudiosPage() &&
            !audioRow.closest('.ovk-msg-all, .attachments, .top_audio_layer');
        const pageContext = window.__current_page_audio_context;

        // 3. Audio catalog / playlist / audio search page.
        if (fromPage && pageContext) {
            if (!player.isAtCurrentContextPage() || player.context.object?.name !== pageContext.name) {
                player.__resetContext();
                player.context.object = { ...pageContext, url: location.pathname + location.search };
                await player.loadContext(pageContext.page ?? 1);
            }
            if (!player.hasTrackWithId(id)) {
                const pc = player.context;
                let highPage = pc.playedPages.length ? Math.max(...pc.playedPages) : 0;
                let lowPage = pc.playedPages.length ? Math.min(...pc.playedPages) : 1;
                while (!player.hasTrackWithId(id) && (highPage < pc.pagesCount || lowPage > 1)) {
                    if (highPage < pc.pagesCount) await player.loadContext(++highPage, true);
                    if (!player.hasTrackWithId(id) && lowPage > 1) await player.loadContext(--lowPage, false);
                }
            }
        } else if (!fromQueue && !fromPage) {
            // 4. Generic inline container (wall post, profile, messenger, modal, picker).
            const containerSelectors = ['.attachments', '.content_list', '.generic_audio_list', '.audiosInsert', '.scroll_container', '.container_gray'];
            let containerNode = null;
            let rowNodes = null;
            for (const selector of containerSelectors) {
                const matched = audioRow.closest(selector);
                if (matched) {
                    player.connectionType = selector;
                    containerNode = matched;
                    rowNodes = Array.from(matched.querySelectorAll('.audioEmbed'));
                }
            }
            const isDifferentContainer = containerNode && player.__container_node !== containerNode;
            if (!player.hasTrackWithId(id) || isDifferentContainer) {
                player.__container_node = containerNode;
                player.__resetContext();
                player.context.object = { preserveSelection: true };
                const list = rowNodes?.length ? rowNodes : [audioRow];
                const seen = new Set();
                for (const el of list) {
                    if (el.matches('.processed, .withdrawn')) continue;
                    const track = parseTrackFromRow(el);
                    if (!track || seen.has(track.id)) continue;
                    seen.add(track.id);
                    player.appendTrack(track);
                }
            }
        }

        if (!player.hasTrackWithId(id)) return;
        const changed = Number(player.current_track_id) !== id;
        if (changed) {
            await player.setTrack(id, null, { preserveContext: !fromPage });
        }
        if (changed || player.audioPlayer.paused) await player.play();
        else player.pause();

        if (!fromPage && !fromQueue) {
            linkInlineRow(player, audioRow);
        }
    });
}

function linkInlineRow(player, audioRow) {
    player.linkPlayer(audioRow);
    for (const el of document.querySelectorAll('.audioEntry .subTracks.shown')) {
        el.classList.remove('shown');
    }
    audioRow.querySelector('.subTracks')?.classList.add('shown');
}

function bindBigPlayerControlsOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioBigPlayerControls', bindBigPlayerControlsOnce)) return;

    document.addEventListener('click', async (event) => {
        if (!(event.target instanceof Element)) return;
        const player = window.player;
        if (!player) return;

        if (event.target.closest('.bigPlayer .playButton')) {
            if (!player.audioPlayer) return;
            if (player.audioPlayer.paused) await player.play();
            else player.pause();
            return;
        }
        if (event.target.closest('.bigPlayer .audio_page_player_next')) {
            await player.playNextTrack();
            return;
        }
        if (event.target.closest('.bigPlayer .audio_page_player_prev')) {
            await player.playPreviousTrack();
            return;
        }
        if (event.target.closest('.bigPlayer .elapsedTime')) {
            if (!player.current_track_id) return;
            player.timeType = player.timeType === 0 ? 1 : 0;
            player.__updateTime(player.audioPlayer?.currentTime || 0);
            return;
        }
        if (event.target.closest('.bigPlayer .additionalButtons .repeatButton')) {
            if (!player.current_track_id || !player.audioPlayer) return;
            const loop = !player.audioPlayer.loop;
            if (player.engine) player.engine.setLoop(loop);
            else player.audioPlayer.loop = loop;
            for (const button of document.querySelectorAll('.bigPlayer .repeatButton')) {
                button.classList.toggle('pressed', loop);
                button.setAttribute('aria-pressed', String(loop));
            }
            return;
        }
        if (event.target.closest('.bigPlayer .additionalButtons .shuffleButton')) {
            if (!player.current_track_id) return;
            await player.shuffle();
        }
    });
}

function bindAudioSlidersOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioSliders', bindAudioSlidersOnce)) return;

    const seekSelector = '.bigPlayer .trackPanel .selectableTrack, .audioEntry .subTracks .lengthTrackWrapper .selectableTrack';
    const volumeSelector = '.bigPlayer .volumePanelTrack .selectableTrack, .audioEntry .subTracks .volumeTrack .selectableTrack';
    const combinedSelector = `${seekSelector}, ${volumeSelector}`;
    let activeTrack = null;

    function computeSlider(track, clientX) {
        const rect = track.getBoundingClientRect();
        if (!rect.width) return null;
        const offset = Math.max(0, Math.min(rect.width, clientX - rect.left));
        const raw = offset / rect.width;
        const clamped = raw < 0.02 ? 0 : raw > 0.98 ? 1 : raw;
        return { offset, raw, clamped };
    }

    function updateHint(track, seeking, offset, ratio, player) {
        let tip = track.querySelector('.audio_player_hint');
        if (!tip) {
            // OpenVK's stock slider rules size direct div children as rails.
            tip = document.createElement('span');
            tip.className = 'slider_hint audio_player_hint';
            tip.setAttribute('aria-hidden', 'true');
            track.append(tip);
        }
        const time = seeking ? Math.round(ratio * (Number(player.currentTrack?.length) || 0)) : 0;
        tip.textContent = seeking ? formatDuration(time) : `${Math.round(ratio * 100)}%`;
        tip.style.left = `${offset}px`;
        tip.classList.add('visible');
    }

    function applyValue(track, seeking, clamped, player) {
        if (seeking) {
            const length = Number(player.currentTrack?.length || 0);
            if (!length) return;
            player.listen_coef = (player.listen_coef || 0) - 0.5;
            const target = clamped * length;
            if (player.engine) player.engine.seek(target);
            else player.audioPlayer.currentTime = target;
        } else if (player.engine) {
            player.engine.setVolume(clamped);
        } else {
            player.audioPlayer.volume = clamped;
        }
    }

    function handlePointer(event) {
        const player = window.player;
        if (!player?.audioPlayer || document.querySelector('.ui-draggable-dragging')) return;

        if (event.type === 'mouseup') {
            activeTrack = null;
            return;
        }

        const track = (event.type === 'mousemove' && activeTrack) ||
            event.target?.closest?.(combinedSelector);
        if (!track || (player.isAtAudiosPage?.() && !player.current_track_id)) return;

        const seeking = track.matches(seekSelector);
        if (seeking && !player.currentTrack) return;

        const pos = computeSlider(track, event.clientX);
        if (!pos) return;

        if (event.type === 'mousedown') {
            if (event.button !== 0) return;
            activeTrack = track;
            applyValue(track, seeking, pos.clamped, player);
        } else if (event.type === 'mousemove' && (event.buttons & 1)) {
            applyValue(track, seeking, pos.clamped, player);
        }

        updateHint(track, seeking, pos.offset, pos.raw, player);
    }

    document.addEventListener('mousedown', handlePointer, true);
    document.addEventListener('mousemove', handlePointer, true);
    document.addEventListener('mouseup', handlePointer, true);
    document.addEventListener('mouseout', (event) => {
        const track = event.target?.closest?.(combinedSelector);
        if (!track || track.contains(event.relatedTarget)) return;
        track.querySelector('.audio_player_hint')?.classList.remove('visible');
    }, true);
}

function bindAudioHotkeysOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioHotkeys', bindAudioHotkeysOnce)) return;

    const shouldIgnore = (event) => {
        const target = event.target;
        if (target?.closest?.('input, textarea, select, button, a, [contenteditable]')) return true;
        if (document.activeElement?.closest?.('.page_header')) return true;
        if (!window.player?.isAtAudiosPage?.() || !window.player.audioPlayer) return true;
        if ((window.messagebox_stack?.length || 0) > 0) return true;
        return false;
    };

    document.addEventListener('keydown', (event) => {
        if (shouldIgnore(event)) return;
        const player = window.player;
        const seekOffset = 3;
        const volumeOffset = 0.1;
        switch (event.keyCode) {
            case 32: // Space
                event.preventDefault();
                player.listen_coef -= 0.1;
                if (player.audioPlayer.paused) player.play();
                else player.pause();
                break;
            case 37: // Left
                event.preventDefault();
                player.listen_coef -= 0.5;
                player.audioPlayer.currentTime = Math.max(0, player.audioPlayer.currentTime - seekOffset);
                break;
            case 39: // Right
                event.preventDefault();
                player.listen_coef -= 0.5;
                player.audioPlayer.currentTime = player.audioPlayer.currentTime + seekOffset;
                break;
            case 107: // Numpad +
                event.preventDefault();
                if (player.engine) player.engine.setVolume(player.engine.getVolume() + volumeOffset);
                else player.audioPlayer.volume = Math.min(1, player.audioPlayer.volume + volumeOffset);
                break;
            case 109: // Numpad -
                event.preventDefault();
                if (player.engine) player.engine.setVolume(player.engine.getVolume() - volumeOffset);
                else player.audioPlayer.volume = Math.max(0, player.audioPlayer.volume - volumeOffset);
                break;
        }
    });

    document.addEventListener('keyup', (event) => {
        if (shouldIgnore(event)) return;
        const player = window.player;
        switch (event.keyCode) {
            case 87: // W
            case 65: // A
                event.preventDefault();
                player.playPreviousTrack();
                break;
            case 83: // S
            case 68: // D
                event.preventDefault();
                player.playNextTrack();
                break;
            case 82: // R
                event.preventDefault();
                document.querySelector('.bigPlayer .additionalButtons .repeatButton')?.click();
                break;
            case 77: // M
                event.preventDefault();
                if (player.current_track_id) {
                    player.audioPlayer.muted = !player.audioPlayer.muted;
                }
                break;
        }
    });
}

function bindBroadcastToggleOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('statusBroadcastToggle', bindBroadcastToggleOnce)) return;

    document.addEventListener('click', async (event) => {
        const btn = event.target?.closest?.('.bigPlayer .additionalButtons .statusButton');
        if (!btn) return;
        event.preventDefault();

        const parent = btn.closest('.additionalButtons') || btn.closest('.bigPlayer');
        const form = parent?.querySelector('form[name="status_popup_form"]');
        if (!form) return;

        const wasPressed = btn.classList.contains('pressed');
        const nextState = !wasPressed;
        const applyState = (state) => {
            for (const other of document.querySelectorAll('.bigPlayer .additionalButtons .statusButton')) {
                other.classList.toggle('pressed', state);
            }
            for (const checkbox of document.querySelectorAll('input[name="broadcast"]')) {
                checkbox.checked = state;
            }
        };

        applyState(nextState);
        const formData = new FormData();
        formData.append('status', form.querySelector('input[name="status"]')?.value || '');
        formData.append('broadcast', String(Number(nextState)));
        formData.append('hash', form.querySelector('input[name="hash"]')?.value || getCsrf());

        try {
            await ContentFetcher.postForm('/edit?act=status', formData, {
                csrf: false,
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
            });
            if (window.openvk) window.openvk.broadcast_music = nextState;
        } catch (err) {
            console.error(err);
            applyState(wasPressed);
        }
    }, true);
}

function bindAudioSorter() {
    if (!vkify.bindPointerSort || !vkify.bindOnce('audioRowSorter', bindAudioSorter)) return;
    const row = '.scroll_node:has(> .audioEmbed:not(.processed, .withdrawn))';
    const trackId = item => Number(item.querySelector('.audioEmbed').dataset.realid);
    const end = vkify.bindPointerSort({
        itemSelector: `.top_audio_layer [data-audio-sort] > ${row}`,
        items: list => Array.from(list.querySelectorAll(`:scope > ${row}`)),
        canStart: target => Boolean(target.closest('.audioEntryWrapper')) &&
            !target.closest('a, button, .audio_row__actions, .playerButton'),
        move: vkify.movePointerSortRow,
        end({ item, container, sibs, startIndex, previewIndex }) {
            if (startIndex === previewIndex || !container.isConnected) return;
            const player = window.player;
            if (!Array.isArray(player?.tracks) ||
                (container.dataset.audioSort !== 'queue' && container.dataset.audioSort !== player.context?.object?.url)) return;
            const after = previewIndex === sibs.length;
            const neighbor = trackId(sibs[after ? previewIndex - 1 : previewIndex]);
            const id = trackId(item);
            const from = player.tracks.findIndex(track => Number(track.id) === id);
            if (from < 0 || !player.tracks.some(track => Number(track.id) === neighbor)) return;
            const [track] = player.tracks.splice(from, 1);
            const to = player.tracks.findIndex(track => Number(track.id) === neighbor);
            player.tracks.splice(to + Number(after), 0, track);
            player.dump?.();
            player.__updateFace?.();
        },
    });
    vkify.onPageLifecycle('beforePageLeave', () => end());
}

// =============================================================================
// TopAudioPlayer & Audio Layer Popup (unified pagination across all tabs)
// =============================================================================

function autoLoadInLayer(scroller) {
    return scroller.isConnected && localStorage.getItem('ux.auto_scroll') !== '0';
}

function hasMoreQueuePages() {
    const ctx = window.player?.context;
    if (!ctx?.playedPages?.length || !ctx.pagesCount) return false;
    return Math.max(...ctx.playedPages) < ctx.pagesCount;
}

function fetchMusicContext(context, entity, page, signal) {
    return vkify.fetchAudioContext(context, entity, page, { signal, actions: true });
}

function resetClonedActionMenu(root) {
    const menu = root.querySelector('.audio_row__action_menu');
    if (!menu) return null;
    menu.classList.remove('shown', 'ui_actions_menu_top', 'ui_actions_menu_top_layer');
    menu.querySelector('.audio_row__action_more')?.setAttribute('aria-expanded', 'false');
    const items = menu.querySelector('.ui_actions_menu');
    items?.removeAttribute('popover');
    items?.removeAttribute('style');
    for (const child of menu.querySelectorAll('.audio_row__destination_items')) child.remove();
    for (const action of menu.querySelectorAll('a.ui_actions_menu_item')) {
        if (action.matches(audioDestinationTriggers)) action.setAttribute('aria-expanded', 'false');
    }
    return menu;
}

function buildFallbackTrackRow(track) {
    const id = Number(track.id);
    const performer = escapeText(track.performer || tr('track_unknown'));
    const title = escapeText(track.name || tr('track_unknown'));
    const keysJson = escapeText(JSON.stringify(track.keys || {}));
    const url = escapeText(track.url || '');
    const length = Number(track.length) || 0;
    const cover = escapeText(audioCoverUrl(track.album?.thumb?.photo_135));
    const tpl = document.createElement('template');
    tpl.innerHTML = `<div id="audioEmbed-${id}" data-realid="${id}" data-readonly="1" data-name="${performer} — ${title}" data-audio-cover="${cover}" data-genre="Other" data-length="${length}" data-keys='${keysJson}' data-url="${url}" class="audioEmbed ctx_place">
        <audio class="audio"></audio>
        <div id="miniplayer" class="audioEntry audio_row">
            <div class="audioEntryWrapper audio_row_content audio_row__inner">
                <div class="playerButton audio_play_wrap audio_row__cover"><div class="playIcon"><span class="audio_row__cover_icon vkify_icon" aria-hidden="true"></span><svg class="playGlyph" viewBox="0 0 24 24"><use href="#play-24"/></svg><svg class="pauseGlyph" viewBox="0 0 24 24"><use href="#pause-24"/></svg></div></div>
                <div class="status audio_info audio_row__performer_title">
                    <div class="mediaInfo audio_title_wrap noOverflow">
                        <div class="info">
                            <strong class="performer audio_performer audio_row__performers"><a draggable="false" href="/search?section=audios&amp;order=listens&amp;only_performers=on&amp;q=${encodeURIComponent(track.performer || '')}">${performer}</a></strong>
                            <span class="tire audio_info_divider">—</span> <span draggable="false" class="title audio_title audio_title_inner audio_row__title">${title}</span>
                        </div>
                    </div>
                </div>
                <div class="mini_timer audio_duration_wrap audio_row__info">
                    <span class="nobold audio_duration audio_row__duration" data-unformatted="${length}">${formatDuration(length)}</span>
                    <div class="buttons audio_row__actions audio_acts"></div>
                </div>
            </div>
            <div class="subTracks" draggable="false">
                <div class="lengthTrackWrapper"><div class="track lengthTrack"><div class="selectableTrack"><div class="selectableTrackRail"></div><div class="selectableTrackLoadProgress"><div class="load_bar"></div></div><div class="selectableTrackPlayed"></div><div class="slider"></div></div></div></div>
                <div class="volumeTrackWrapper"><div class="track volumeTrack"><div class="selectableTrack"><div class="selectableTrackRail"></div><div class="selectableTrackPlayed"></div><div class="slider"></div></div></div></div>
            </div>
        </div>
    </div>`;
    return tpl.content.firstElementChild;
}

function buildQueueRowNode(track, source) {
    const wrapper = document.createElement('div');
    wrapper.className = 'scroll_node';

    // Prefer the full server-rendered player.latte row when available so explicit
    // badges, lyrics, data-owner-id, and action icons stay identical to other tabs.
    if (source?.querySelector('.audioEntry')) {
        const cloned = source.cloneNode(true);
        const menu = resetClonedActionMenu(cloned);
        if (menu && !menu.querySelector('a.ui_actions_menu_item:not([hidden])')) {
            menu.remove();
        }
        const cover = audioCoverUrl(track.album?.thumb?.photo_135);
        if (cover && !cloned.dataset.audioCover) cloned.dataset.audioCover = cover;
        wrapper.append(cloned);
        return wrapper;
    }

    const row = buildFallbackTrackRow(track);
    if (source) {
        const wrap = source.querySelector('.audio_row__action_menu');
        for (const key of ['readonly', 'prettyid', 'genre', 'ownerId']) {
            if (source.dataset[key] !== undefined) row.dataset[key] = source.dataset[key];
        }
        const buttons = row.querySelector('.audio_row__actions');
        const icons = source.querySelectorAll('.audio_row__actions > .musicIcon');
        if (wrap) {
            const menu = wrap.cloneNode(true);
            resetClonedActionMenu(menu);
            if (menu.querySelector('a.ui_actions_menu_item:not([hidden])')) buttons.append(menu);
        }
        buttons.prepend(...Array.from(icons, icon => icon.cloneNode(true)));
        if (buttons.querySelector('.audio_row__action_menu, .musicIcon:not([hidden], .hidden)')) {
            row.querySelector('.audio_row__duration')?.classList.add('hideOnHover');
        }
    }
    wrapper.append(row);
    return wrapper;
}

async function loadQueueServerRows(tracks, context, signal, newPage) {
    const sources = new Map(tracks.map(track => [Number(track.id), queueActionSources.get(track)]));
    const gather = async (jobs, load) => {
        let index = 0;
        await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => {
            while (!signal.aborted && index < jobs.length) {
                try {
                    const doc = await load(jobs[index++]);
                    for (const row of doc.querySelectorAll('.audioEmbed[data-realid]')) {
                        const id = Number(row.dataset.realid);
                        if (sources.has(id) && !sources.get(id)) sources.set(id, row);
                    }
                } catch {}
            }
        }));
    };
    const source = context?.object;
    const missing = () => Array.from(sources).filter(([, row]) => !row).map(([id]) => id);
    if (missing().length && ['entity_audios', 'playlist_context', 'uploaded'].includes(source?.name) &&
        (source.name === 'uploaded' || Number.isSafeInteger(Number(source.entity_id)))) {
        const pages = newPage
            ? [newPage]
            : Array.from(new Set(context.playedPages?.map(Number).filter(page => Number.isSafeInteger(page) && page > 0)));
        await gather(pages, page => fetchMusicContext(source.name, source.entity_id ?? 0, page, signal));
    }
    await gather(missing(), id => fetchMusicContext('alone_audio', id, 1, signal));
    return sources;
}

// Single unified paginator/footer shell shared by EVERY popup tab:
// queue ("Current playlist"), library ("My music"), uploaded, friend, playlist, and playlists.
function mountLayerPaginator({ placeholder, scroller, signal, list, container = null, emptyMessage = '', loadPage }) {
    const status = ce('div', { className: 'audio_layer_status', 'aria-live': 'polite' });
    const more = ce('button', { type: 'button', className: 'button button_gray audio_layer_more' });
    more.hidden = true;

    if (container) {
        container.append(list, status, more);
        placeholder.replaceChildren(container);
    } else {
        placeholder.replaceChildren(list, status, more);
    }

    let failed = false;
    let loading = false;

    const runLoad = async () => {
        if (signal.aborted || loading) return;
        loading = true;
        more.hidden = true;
        status.innerHTML = musicLoading;
        try {
            const result = await loadPage();
            if (signal.aborted) return;
            failed = false;
            const hasMore = Boolean(result?.hasMore);
            const isEmpty = result?.isEmpty ?? !list.childElementCount;
            status.textContent = isEmpty && !hasMore ? (result?.emptyMessage ?? emptyMessage) : '';
            more.textContent = tr('show_more');
            more.hidden = !hasMore;
        } catch {
            if (signal.aborted) return;
            failed = true;
            status.textContent = tr('error');
            more.textContent = window.vkifylang?.retry || 'Try again';
            more.hidden = false;
        } finally {
            loading = false;
        }
    };

    const pagination = ContentFetcher.bindLoadMore({
        host: placeholder,
        scroller,
        signal,
        trigger: () => more,
        canAutoLoad: () => !failed && !more.hidden && scroller.contains(more) && autoLoadInLayer(scroller),
        load: runLoad,
    });

    return {
        list,
        status,
        more,
        run: () => pagination.run(),
        setMoreVisible(hasMore) {
            more.textContent = tr('show_more');
            more.hidden = !hasMore;
        },
        setEmpty(isEmpty) {
            status.textContent = isEmpty ? emptyMessage : '';
        },
    };
}

function mountQueueView(panel, placeholder, signal) {
    const player = window.player;
    const context = player.context;
    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    const existingList = placeholder.querySelector('[data-audio-sort="queue"]');
    const existingCtrl = existingList && queueListControllers.get(existingList);

    const syncTracksToDom = async (list, newPage = null) => {
        const tracks = (player.tracks || []).filter(track => Number.isSafeInteger(Number(track?.id)) && Number(track.id) > 0);
        if (!tracks.length || signal.aborted) return { hasMore: false, isEmpty: true };

        const existing = new Map();
        for (const row of list.querySelectorAll(':scope > .scroll_node > .audioEmbed')) {
            existing.set(Number(row.dataset.realid), row.parentElement);
        }
        const missing = tracks.filter(track => !existing.has(Number(track.id)));
        const sources = missing.length
            ? await loadQueueServerRows(missing, context, signal, newPage)
            : new Map();
        if (signal.aborted || player.context !== context) return { hasMore: hasMoreQueuePages(), isEmpty: false };

        for (const track of missing) {
            const id = Number(track.id);
            existing.set(id, buildQueueRowNode(track, sources.get(id)));
        }

        let cursor = list.firstElementChild;
        for (const track of tracks) {
            const node = existing.get(Number(track.id));
            if (node !== cursor) list.insertBefore(node, cursor);
            cursor = node.nextElementSibling;
            queueActionSources.delete(track);
        }
        while (cursor) {
            const next = cursor.nextElementSibling;
            cursor.remove();
            cursor = next;
        }

        const row = highlightLayerTrack(panel);
        player.__updateFace?.();
        player.syncVolume?.();
        player.syncProgress?.();
        vkify.musicPopup.updateSidebarPlayer?.();
        return { hasMore: hasMoreQueuePages(), isEmpty: false, activeRow: row };
    };

    if (existingCtrl && existingCtrl.contextObject === context?.object) {
        return syncTracksToDom(existingList).then(({ hasMore }) => {
            existingCtrl.paginator.setMoreVisible(hasMore);
        });
    }

    const list = ce('div', { className: 'scroll_container' });
    list.dataset.audioSort = 'queue';
    list.dataset.playlistCover = audioCoverUrl(context?.object?.cover);
    const container = ce('div', { className: 'audiosContainer audiosPaddingContainer' });
    let initialized = false;

    const paginator = mountLayerPaginator({
        placeholder,
        scroller,
        signal,
        list,
        container,
        loadPage: async () => {
            if (!initialized) {
                initialized = true;
                const result = await syncTracksToDom(list, null);
                if (result.activeRow && scroller) {
                    scroller.scrollTop += result.activeRow.getBoundingClientRect().top - scroller.getBoundingClientRect().top -
                        (scroller.clientHeight - result.activeRow.clientHeight) / 2;
                }
                return result;
            }
            if (!hasMoreQueuePages()) return { hasMore: false, isEmpty: !list.childElementCount };
            const nextPage = Number(Math.max(...player.context.playedPages)) + 1;
            const ok = await player.loadContext(nextPage, true);
            if (ok === false) throw new Error('Failed to load next queue page');
            if (signal.aborted || player.context !== context) return { hasMore: hasMoreQueuePages(), isEmpty: false };
            return syncTracksToDom(list, nextPage);
        },
    });

    queueListControllers.set(list, { contextObject: context?.object, paginator });
    return paginator.run();
}

function mountPlaylistsView(placeholder, account, signal, openPlaylist) {
    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    const list = ce('div', { className: 'list_view scroll_container playlistContainer' });
    let next = `/playlists${account}`;

    list.addEventListener('click', event => {
        const link = event.target.closest('a');
        const card = link?.closest('.audio_pl_item');
        if (!card || checkEvent(event) ||
            event.target.closest('.audio_pl__actions_btn:not(.audio_pl__actions_play)')) return;
        const match = /^\/playlist(-?\d+)_(\d+)$/.exec(link.getAttribute('href'));
        if (!match) return;
        event.preventDefault();
        event.stopPropagation();
        openPlaylist({
            id: Number(match[2]),
            title: card.querySelector('.audio_item__title')?.textContent.trim() || '',
            url: link.getAttribute('href'),
            cover: audioCoverUrl(card.querySelector('.audio_pl__cover img')?.getAttribute('src')),
        });
    }, { signal });

    const paginator = mountLayerPaginator({
        placeholder,
        scroller,
        signal,
        list,
        emptyMessage: tr('no_playlists_thisuser'),
        loadPage: async () => {
            if (!next) return { hasMore: false };
            const catalog = await ContentFetcher.request(next, {
                responseType: 'document', selector: '[data-audio-playlists]', signal, skipRedirectError: true,
            });
            if (signal.aborted) return { hasMore: Boolean(next) };
            list.append(...catalog.querySelectorAll('.playlistContainer > .audio_pl_item'));
            const href = catalog.querySelector('.vkify-paginator-loader')?.getAttribute('href');
            const nextPage = href && new URL(href, new URL(next, location.origin));
            next = nextPage?.origin === location.origin && nextPage.pathname === `/playlists${account}`
                ? nextPage.pathname + nextPage.search
                : null;
            return { hasMore: Boolean(next) };
        },
    });

    paginator.run();
}

function mountTracksView(panel, placeholder, account, signal, playlist, onPlay, friend) {
    const uploaded = panel.dataset.audioLayerView === 'uploaded';
    const url = playlist?.url ?? (uploaded ? '/audios/uploaded' : `/audios${friend || account}`);
    const context = {
        name: playlist ? 'playlist_context' : uploaded ? 'uploaded' : 'entity_audios',
        entity_id: playlist?.id ?? (friend || account),
        url,
    };
    if (playlist) Object.assign(context, { title: playlist.title, cover: playlist.cover });

    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    const list = ce('div', { className: 'scroll_container' });
    list.dataset.audioLayerList = panel.dataset.audioLayerView || 'library';
    if (playlist || (!uploaded && !friend)) list.dataset.audioSort = url;
    if (playlist) {
        list.classList.add('AudioPlaylistSnippet__list');
        list.dataset.playlistCover = playlist.cover || '';
    }
    const container = ce('div', { className: 'audiosContainer audiosPaddingContainer' });
    const current = () => !signal.aborted && Number(window.openvk?.current_id) === account;

    let page = 0;
    let pagesCount = 0;
    let count = 0;
    let selecting = false;

    const paginator = mountLayerPaginator({
        placeholder,
        scroller,
        signal,
        list,
        container,
        emptyMessage: playlist
            ? (window.vkifylang?.empty_playlist_desc || tr('no_audios_thisuser'))
            : tr('no_audios_thisuser'),
        loadPage: async () => {
            const next = page + 1;
            const doc = await fetchMusicContext(context.name, context.entity_id, next, signal);
            if (!current()) return { hasMore: false };
            const totals = ['page', 'pagesCount', 'count'].map(name => {
                const value = doc.querySelector(`input[type=hidden][name="${name}"]`)?.value;
                return /^\d+$/.test(value || '') ? Number(value) : NaN;
            });
            const rows = Array.from(doc.querySelectorAll('.audioEmbed[data-realid]'));
            if (!totals.every(Number.isSafeInteger) || totals[0] !== next ||
                (totals[2] > 0 && (!rows.length || totals[1] < next)) ||
                (totals[2] === 0 && (rows.length || totals[1] !== 0))) {
                throw new Error('Invalid audio library response');
            }
            [page, pagesCount, count] = totals;
            if (list.dataset.audioSort) {
                for (const row of rows) {
                    const wrapper = ce('div', { className: 'scroll_node' });
                    wrapper.append(row);
                    list.append(wrapper);
                }
            } else {
                list.append(...rows);
            }
            highlightLayerTrack(panel);
            return { hasMore: page < pagesCount, isEmpty: count === 0 };
        },
    });

    browserPlayHandlers.set(list, async (row) => {
        if (selecting || !current()) return;
        const player = window.player;
        if (!player?.audioPlayer || typeof player.__resetContext !== 'function' ||
            typeof player.appendTrack !== 'function' || typeof player.setTrack !== 'function') {
            vkify.navigate(url);
            return;
        }
        const id = Number(row.dataset.realid);
        selecting = true;
        try {
            const active = player.context?.object;
            if (active?.name === context.name && active.entity_id === context.entity_id &&
                active.preserveSelection && Number(player.current_track_id) === id) {
                if (player.audioPlayer.paused) await player.play();
                else player.pause();
                return;
            }
            const tracks = [...list.querySelectorAll('.audioEmbed:not(.processed, .withdrawn)')].map(item => {
                const track = parseTrackFromRow(item);
                if (track) queueActionSources.set(track, item.cloneNode(true));
                return track;
            }).filter(track => track?.id && track.url);
            if (!tracks.some(track => track.id === id)) throw new Error('Track unavailable');
            player.__resetContext();
            Object.assign(player.context, {
                object: context,
                count,
                pagesCount,
                playedPages: Array.from({ length: page }, (_, i) => i + 1),
            });
            context.preserveSelection = true;
            tracks.forEach(track => player.appendTrack(track));
            await player.setTrack(id, null, { preserveContext: true });
            if (Number(player.current_track_id) !== id) throw new Error('Track not selected');
            await player.play();
            if (current()) onPlay();
        } catch {
            if (current()) paginator.status.textContent = tr('unable_to_load_queue');
        } finally {
            selecting = false;
        }
    });

    paginator.run();
}

function updateTopPlayer() {
    if (window.player) updatePlayerCovers(window.player);
    syncAllRowPlayback(window.player);
    if (window.musHtml) highlightLayerTrack(window.musHtml);

    const topPlayer = document.querySelector('#top_audio_player');
    const headerMusicBtn = document.querySelector('#headerMusicBtn');
    const topPlayerTitle = topPlayer?.querySelector('.top_audio_player_title');
    if (!topPlayer || !headerMusicBtn || !topPlayerTitle) return;

    if (window.player?.currentTrack) {
        const currentTrackId = String(window.player.currentTrack.id);
        topPlayer.classList.add('top_audio_player_enabled');
        headerMusicBtn.style.display = 'none';

        if (topPlayer.dataset.currentTrackId !== currentTrackId) {
            topPlayer.dataset.currentTrackId = currentTrackId;
            topPlayerTitle.style.opacity = '0';
            setTimeout(() => {
                if (!topPlayer.isConnected) return;
                topPlayerTitle.textContent = `${window.player.currentTrack?.performer || ''} — ${window.player.currentTrack?.name || ''}`;
                topPlayerTitle.style.opacity = '1';
            }, 60);
        } else {
            topPlayerTitle.textContent = `${window.player.currentTrack.performer || ''} — ${window.player.currentTrack.name || ''}`;
        }

        const playing = typeof window.player.isPlaying === 'function'
            ? window.player.isPlaying()
            : !window.player.audioPlayer?.paused;
        topPlayer.classList.toggle('top_audio_player_playing', playing);
    } else {
        topPlayer.classList.remove('top_audio_player_enabled', 'top_audio_player_playing');
        delete topPlayer.dataset.currentTrackId;
        topPlayerTitle.textContent = '';
        headerMusicBtn.removeAttribute('style');
    }

    const layer = musicLayers.get(ge('headerMusicLinkDiv'));
    layer?.position();
}

vkify.musicPopup.updateTopPlayer = updateTopPlayer;

function initTopPlayerOnce() {
    subscribePlayer('topPlayer', 'start pause stop curr update queue', updateTopPlayer);
    updateTopPlayer();

    const topPlayer = document.querySelector('#top_audio_player');
    if (!topPlayer || topPlayer.dataset.vkifyTopPlayerInit === '1') return;

    const topPlayerPlay = topPlayer.querySelector('.top_audio_player_play');
    const topPlayerPrev = topPlayer.querySelector('.top_audio_player_prev');
    const topPlayerNext = topPlayer.querySelector('.top_audio_player_next');
    if (!topPlayerPlay || !topPlayerPrev || !topPlayerNext) return;

    topPlayer.dataset.vkifyTopPlayerInit = '1';
    topPlayerPlay.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!window.player?.audioPlayer) return;
        if (window.player.audioPlayer.paused) window.player.play();
        else window.player.pause();
        updateTopPlayer();
    });
    topPlayerPrev.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.player?.currentTrack) window.player.playPreviousTrack();
    });
    topPlayerNext.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.player?.currentTrack) window.player.playNextTrack();
    });
}

async function getFriendsHtml(account) {
    if (!vkify.isLoggedIn?.() || !window.OVKAPI?.call) return '';
    try {
        const friendsd = await window.OVKAPI.call('friends.get', {
            user_id: account,
            fields: 'first_name,last_name,photo_50',
            count: 100,
        });
        const items = friendsd?.items || [];
        return items
            .filter(item => Number.isSafeInteger(item?.id) && item.id > 0 && !item.deactivated)
            .slice(0, Math.min(items.length, friendsd?.count || items.length))
            .map(item => `
<a class="ui_rmenu_item ui_ownblock" href="/audios${item.id}" data-audio-friend="${item.id}">
<img class="ui_ownblock_img" src="${escapeText(vkify.getAvatarUrl(item.photo_50))}" alt="">
<div class="ui_ownblock_info">
    <div class="ui_ownblock_label">${escapeText(item.first_name || '')} ${escapeText(item.last_name || '')}</div>
</div>
</a>`)
            .join('');
    } catch (err) {
        console.error(err);
        return '';
    }
}

const currentPlaylistLabel = () => window.vkifylang?.current_playlist || 'Current playlist';
const hasCurrentPlaylist = () => Boolean(window.player?.currentTrack && window.player.tracks?.length);

function updateAudioLayerBottom(panel) {
    const bottom = panel.querySelector('.audio_layer_bottom');
    if (!bottom) return;
    const player = window.player;
    const context = player?.context?.object;
    const track = player?.currentTrack;
    const album = track?.album;
    const source = context?.name === 'playlist_context'
        ? context.title || (Number(album?.id) === Number(context.entity_id) && album?.title) || tr('playlist')
        : context?.name === 'entity_audios' ? tr('audios')
        : context?.name === 'uploaded' ? tr('my_audios_small_uploaded') : '';
    const contextUrl = source && /^\/(?:audios-?\d+|playlist-?\d+_\d+)(?:\?|$)/.test(context?.url || '') ? context.url : '';
    const title = source || currentPlaylistLabel();
    bottom.hidden = !hasCurrentPlaylist();
    const link = bottom.querySelector('a');
    link.hidden = !contextUrl;
    link.textContent = title;
    if (contextUrl) link.href = contextUrl;
    else link.removeAttribute('href');
    const text = bottom.querySelector('strong');
    text.hidden = !link.hidden;
    text.textContent = title;
}

function renderMusicLayer(account) {
    return `
<div class="audio_layer_body">
<div class="audio_layer_search ui_search ui_search_new ui_search_field_empty"><form class="ui_search_input_block" action="/search" method="get" role="search">
    <input type="hidden" name="section" value="audios">
    <button type="submit" class="ui_search_button_search" aria-label="${escapeText(tr('audio_search'))}"><svg class="ui_search_glyph" width="24" height="24" aria-hidden="true"><use href="#ui-search-24"/></svg></button>
    <div class="ui_search_input_inner"><input type="search" class="ui_search_field" name="q" required maxlength="59" aria-label="${escapeText(tr('search_for_audios'))}" placeholder="${escapeText(tr('search_for_audios'))}"></div>
</form></div>
<div class="audio_layer_tabs ui_tabs" data-tab-slider-manual hidden>
    <button type="button" class="ui_tab" data-audio-view="library">${tr('my_music')}</button>
    <button type="button" class="ui_tab" data-audio-view="playlists">${tr('playlists')}</button>
    <a class="ui_tab" href="/search?section=audios">${tr('audio_new')}</a>
    <a class="ui_tab" href="/search?section=audios&order=listens">${tr('audio_popular')}</a>
    <span class="ui_tabs_slider" aria-hidden="true"></span>
</div>
<div class="audio_layer_columns">
    <div class="audio_layer_rows_wrap">
        <div class="audio_layer_rows_cont vkifytracksplaceholder"></div>
    </div>
    <div class="audio_layer_menu_wrap">
        <div class="ui_rmenu ui_rmenu_pr audio_tabs">
            <div class="audio_layer_my_music">
                <a class="ui_rmenu_item" href="/audios${account}" data-audio-view="library">${tr('my_music')}</a>
                <a class="ui_rmenu_extra_item addAudioSmall" href="/player/upload" aria-label="${tr('upload_audio')}"><div class="addIcon"></div></a>
            </div>
            <a class="ui_rmenu_item" href="/audios/uploaded" data-audio-view="uploaded">${tr('my_audios_small_uploaded')}</a>
            <a class="ui_rmenu_item" href="/search?section=audios">${tr('audio_new')}</a>
            <a class="ui_rmenu_item" href="/search?section=audios&order=listens">${tr('audio_popular')}</a>
            <div class="ui_rmenu_sep"></div>
            <a class="ui_rmenu_item" href="/playlists${account}" data-audio-view="playlists">${tr('my_playlists')}</a>
            <a class="ui_rmenu_item" href="/audios/newPlaylist">${tr('new_playlist')}</a>
            <div class="ui_rmenu_sep"></div>
        </div>
        <div class="friends_audio_list"></div>
    </div>
</div>
</div>
<div class="audio_layer_bottom" hidden>
    <span class="audio_layer_now_playing">${escapeText(window.vkifylang?.currentlyplaying || 'Now playing: ')}</span>
    <strong hidden></strong><a class="audio_layer_source" hidden></a>
    <button type="button" class="audio_layer_clear">${window.vkifylang?.clear_playlist || 'Clear playlist'}</button>
</div>`;
}

function syncAudioQueueTabs(panel) {
    let changed = false;
    const hasQueue = hasCurrentPlaylist();
    for (const [container, className] of [
        [panel.querySelector('.audio_layer_tabs'), 'ui_tab'],
        [panel.querySelector('.audio_tabs'), 'ui_rmenu_item audio_layer_queue_tab'],
    ]) {
        if (!container) continue;
        const tab = container.querySelector('[data-audio-view="queue"]');
        if (hasQueue && !tab) {
            const button = ce('button', { type: 'button', className });
            button.dataset.audioView = 'queue';
            button.textContent = currentPlaylistLabel();
            container.prepend(button);
            changed = true;
        } else if (!hasQueue && tab) {
            tab.remove();
            changed = true;
        }
    }
    return changed;
}

function updateAudioLayerTabs(panel, animate = false) {
    syncAudioQueueTabs(panel);
    const tabs = panel.querySelector('.audio_layer_tabs');
    tabs.hidden = !document.body.classList.contains('mode-2018');
    const view = panel.dataset.audioLayerView === 'playlist' ? 'playlists' : panel.dataset.audioLayerView;
    for (const item of panel.querySelectorAll('.audio_layer_menu_wrap [data-audio-view]')) {
        item.classList.toggle('ui_rmenu_item_sel', item.dataset.audioView === view);
    }
    for (const tab of tabs.querySelectorAll('button[data-audio-view]')) {
        const selected = tab.dataset.audioView === (view === 'friend' ? 'library' : view);
        tab.classList.toggle('ui_tab_sel', selected);
        tab.setAttribute('aria-pressed', String(selected));
    }
    if (tabs.hidden) return;
    vkify.initTabSliderSafe?.(panel);
    const active = tabs.querySelector('.ui_tab_sel');
    if (active) vkify.moveTabSlider?.(tabs, active, animate);
}

function highlightLayerTrack(panel) {
    if (syncAudioQueueTabs(panel)) updateAudioLayerTabs(panel);
    updateAudioLayerBottom(panel);
    const activeId = Number(window.player?.current_track_id);
    const row = panel.querySelector(`.audioEmbed[data-realid="${activeId}"] .audioEntry`);
    for (const previous of panel.querySelectorAll('.audioEntry.nowPlaying')) {
        if (previous !== row) previous.classList.remove('nowPlaying');
    }
    row?.classList.add('nowPlaying');
    panel.querySelectorAll('.audioEmbed[data-realid]').forEach(el => syncRowPlayback(el));
    return row;
}

function initMusicPopupOnce() {
    const host = window.ge?.('headerMusicLinkDiv');
    const account = Number(window.openvk?.current_id);
    const playerTemplate = window.ge?.('vkify_audio_layer_player');
    if (!host || !account || !playerTemplate?.content || musicLayers.has(host) || !window.player ||
        !window.ContentFetcher || !vkify.bindHeaderLayer) return;

    let friends;
    let controller;
    let renderedTracks;
    let displayedTrack;
    let scrollTop = 0;

    const showView = (panel, view, animate = false, playlist = null, friend = null) => {
        controller?.abort();
        controller = new AbortController();
        panel.dataset.audioLayerView = view;
        for (const link of panel.querySelectorAll('[data-audio-friend]')) {
            link.classList.toggle('ui_rmenu_item_sel', Number(link.dataset.audioFriend) === friend);
        }
        const controls = panel.querySelector('.audio_page_player2');
        controls.hidden = !window.player.tracks?.length;
        controls.classList.toggle('bigPlayer', !controls.hidden);
        updateAudioLayerTabs(panel, animate);
        updateAudioLayerBottom(panel);

        const placeholder = panel.querySelector('.vkifytracksplaceholder');
        if (view === 'queue') {
            mountQueueView(panel, placeholder, controller.signal);
            return;
        }
        panel.querySelector('.audio_layer_rows_wrap').scrollTop = 0;
        if (view === 'playlists') {
            mountPlaylistsView(placeholder, account, controller.signal, item => showView(panel, 'playlist', false, item));
        } else {
            mountTracksView(panel, placeholder, account, controller.signal, playlist, () => {
                if (view === 'library' && document.body.classList.contains('mode-2018')) {
                    showView(panel, 'queue', true);
                    return;
                }
                controls.classList.add('bigPlayer');
                controls.hidden = false;
                updateAudioLayerTabs(panel);
                highlightLayerTrack(panel);
                window.player.__updateFace?.();
                window.player.syncVolume?.();
                window.player.syncProgress?.();
            }, friend);
        }
    };

    musicLayers.set(host, vkify.bindHeaderLayer({
        host,
        selector: '#headerMusicBtn, .top_audio_player_title_wrap',
        id: 'top_audio_layer',
        pressSelector: '#top_audio_player',
        label: tr('my_music'),
        className: 'top_audio_layer',
        width: () => {
            const page = document.querySelector('._im-page-wrap, .page_body');
            return Math.max(400, Math.min(1000, (page?.getBoundingClientRect().width || 650) - 2));
        },
        align: () => {
            const anchor = host.getBoundingClientRect();
            const pageLeft = document.querySelector('.page_body')?.getBoundingClientRect().left ?? anchor.left;
            return Math.max(anchor.left - 400, pageLeft);
        },
        arrow: trigger => trigger.id === 'headerMusicBtn' ? trigger : host.querySelector('.top_audio_player_play'),
        close(panel) {
            scrollTop = panel.querySelector('.audio_layer_rows_wrap')?.scrollTop ?? 0;
            if (window.musHtml === panel) window.musHtml = undefined;
        },
        destroy() {
            controller?.abort();
            controller = renderedTracks = displayedTrack = null;
            scrollTop = 0;
        },
        open(panel, hide) {
            window.musHtml = panel;
            const tracks = window.player.tracks || [];
            const trackId = window.player.current_track_id;
            if (controller && (tracks.length ? panel.querySelector('.bigPlayer') : renderedTracks?.length === 0)) {
                if (tracks.length && panel.dataset.audioLayerView === 'queue' &&
                    (renderedTracks !== tracks || displayedTrack !== trackId)) {
                    controller.abort();
                    controller = new AbortController();
                    mountQueueView(panel, panel.querySelector('.vkifytracksplaceholder'), controller.signal);
                } else {
                    highlightLayerTrack(panel);
                    panel.querySelector('.audio_layer_rows_wrap').scrollTop = scrollTop;
                }
                updateAudioLayerTabs(panel);
                updatePlayerCovers(window.player);
                renderedTracks = tracks;
                displayedTrack = trackId;
                return;
            }
            panel.innerHTML = renderMusicLayer(account);
            panel.prepend(playerTemplate.content.cloneNode(true));
            const broadcast = panel.querySelector('input[name="broadcast"]');
            if (broadcast && window.openvk?.broadcast_music !== undefined) {
                broadcast.checked = Boolean(window.openvk.broadcast_music);
                panel.querySelector('.statusButton')?.classList.toggle('pressed', broadcast.checked);
            }
            renderedTracks = tracks;
            displayedTrack = trackId;
            showView(panel, hasCurrentPlaylist() ? 'queue' : 'library');

            friends ??= getFriendsHtml(account);
            friends.then(html => {
                const list = panel.querySelector('.friends_audio_list');
                if (list && Number(window.openvk?.current_id) === account) list.innerHTML = html;
            });

            panel.onclick = event => {
                if (checkEvent(event)) return;
                const friend = event.target.closest('[data-audio-friend]');
                if (friend) {
                    event.preventDefault();
                    showView(panel, 'friend', false, null, Number(friend.dataset.audioFriend));
                    return;
                }
                const tab = event.target.closest('[data-audio-view]');
                if (tab) {
                    event.preventDefault();
                    if (tab.dataset.audioView !== panel.dataset.audioLayerView) showView(panel, tab.dataset.audioView, true);
                    return;
                }
                if (event.target.closest('.audio_layer_clear')) {
                    if (!window.player.clearQueue) return;
                    window.player.clearQueue();
                    if (panel.dataset.audioLayerView !== 'queue') {
                        const controls = panel.querySelector('.audio_page_player2');
                        controls.hidden = true;
                        controls.classList.remove('bigPlayer');
                        renderedTracks = window.player.tracks;
                        displayedTrack = window.player.current_track_id;
                        updateAudioLayerTabs(panel);
                        highlightLayerTrack(panel);
                    } else if (!document.body.classList.contains('mode-2018')) {
                        hide();
                    } else {
                        renderedTracks = window.player.tracks;
                        displayedTrack = window.player.current_track_id;
                        showView(panel, 'library');
                    }
                    return;
                }
                if (event.target.closest('.addAudioSmall') && typeof window.showAudioUploadPopup === 'function') {
                    cancelEvent(event);
                    hide();
                    window.showAudioUploadPopup();
                    return;
                }
                if (event.target.closest('a[href="/audios/newPlaylist"]') && typeof window.showNewPlaylistModal === 'function') {
                    cancelEvent(event);
                    hide();
                    window.showNewPlaylistModal(event);
                    return;
                }
                if (event.target.closest('.report-icon, a[href]')) {
                    setTimeout(() => { if (window.musHtml === panel) hide(); }, 0);
                }
            };
        },
    }));
}

// =============================================================================
// Bootstrap
// =============================================================================

async function bootPlayerSession() {
    if (!window.openvk?.current_id || !window.player || typeof window.player.init !== 'function') return;
    if (typeof window.AudioPlayerHTML5 !== 'function') return;
    let parsed = null;
    try {
        parsed = JSON.parse(localStorage.getItem('audio.lastDump'));
    } catch {}
    if (parsed) {
        await window.player.init(null);
        await window.player.loadDump(parsed);
        await window.player._handlePageTransition();
    } else {
        await window.player.init(window.__current_page_audio_context);
    }
}

function initPageUI() {
    subscribePlayer('favicon', 'start pause stop curr update', updateFaviconFromPlayerState);
    updateFaviconFromPlayerState();
    initTopPlayerOnce();
    bindAudioRowPlaybackOnce();
    bindBigPlayerControlsOnce();
    bindAudioSlidersOnce();
    bindAudioHotkeysOnce();
    bindBroadcastToggleOnce();
    bindAudioSorter();
    initMusicPopupOnce();
}

window.addEventListener('beforeunload', () => {
    if (window.player?.audioPlayer && typeof window.player.dump === 'function') {
        window.player.dump();
    }
});

if (typeof vkify.ready === 'function') {
    vkify.ready(() => {
        if (window.IntersectionObserver) {
            artworkObserver = new IntersectionObserver(entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    artworkObserver.unobserve(entry.target);
                    refreshRowArtwork(entry.target, true);
                }
            });
        }
        vkify.observeDOM?.(records => {
            for (const record of records) {
                for (const node of record.removedNodes) {
                    if (node.nodeType !== 1 || node.isConnected) continue;
                    if (node.matches('.audioEmbed')) artworkObserver?.unobserve(node);
                    node.querySelectorAll('.audioEmbed').forEach(row => artworkObserver?.unobserve(row));
                }
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1 || !node.isConnected || (!node.matches('.audioEmbed') && !node.childElementCount)) continue;
                    const rows = node.matches('.audioEmbed[data-realid]') ? [node] : node.querySelectorAll('.audioEmbed[data-realid]');
                    rows.forEach(row => {
                        syncRowPlayback(row);
                        if (row.matches(artworkRows)) refreshRowArtwork(row);
                    });
                    const parentRow = node.closest(artworkRows);
                    if (parentRow && node.matches('.audio_row__cover, .audio_row__cover .playGlyph')) {
                        syncRowPlayback(parentRow);
                        refreshRowArtwork(parentRow);
                    }
                }
            }
        });
        vkify.musicPopup.refreshArtwork();
        bootPlayerSession();
    });
    vkify.onPageLifecycle?.('afterPageReady', vkify.musicPopup.refreshArtwork);
    vkify.onPageLifecycle?.('beforePageLeave', () => musicLayers.get(window.ge?.('headerMusicLinkDiv'))?.destroy());
    vkify.onPage?.(initPageUI);
} else {
    const startStandalone = () => {
        initPageUI();
        bootPlayerSession();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startStandalone, { once: true });
    } else {
        startStandalone();
    }
}

})();
