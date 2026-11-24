// ovk-equiv: Web/static/js/al_music.js (audio context and playback)
(function() {
'use strict';

vkify.musicPopup = vkify.musicPopup || {};
const musicLayers = new WeakMap();
const musicLoading = '<div class="audio_layer_loading" role="status"><div class="pr"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>';

function updateFaviconFromPlayerState() {
    if (!window.Favicon) return;

    const hasTrack = Boolean(window.player && window.player.currentTrack);
    if (!hasTrack) {
        window.Favicon.clear();
        return;
    }

    if (window.player?.audioPlayer?.paused === false) {
        window.Favicon.setMusic('play');
    } else {
        window.Favicon.setMusic('pause');
    }
}

function patchPlayerFaviconOnce() {
    if (!window.player) return;
    if (window.player.__vkifyPatchedFavicon) return;

    window.player.__vkifyPatchedFavicon = true;

    window.player.__setFavicon = function (state = 'playing') {
        if (!window.Favicon) return;
        if (state === 'playing') {
            window.Favicon.setMusic('play');
        } else if (state === 'paused') {
            window.Favicon.setMusic('pause');
        } else {
            window.Favicon.clear();
        }
    };

    if (typeof window.player.__resetContext === 'function') {
        vkify.hook(window.player, '__resetContext', updateFaviconFromPlayerState, 'after');
    }

    if (typeof window.player.undump === 'function') {
        vkify.hook(window.player, 'undump', updateFaviconFromPlayerState, 'after');
    }

    if (window.player.audioPlayer && !window.player.audioPlayer.__vkifyFaviconBound) {
        window.player.audioPlayer.__vkifyFaviconBound = true;
        window.player.audioPlayer.addEventListener('play', updateFaviconFromPlayerState);
        window.player.audioPlayer.addEventListener('pause', updateFaviconFromPlayerState);
        window.player.audioPlayer.addEventListener('ended', updateFaviconFromPlayerState);
    }

    updateFaviconFromPlayerState();
}

function formatTime(seconds) {
    const s = Number(seconds) || 0;
    const minutes = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
}

function hasMorePages() {
    const ctx = window.player?.context;
    if (!ctx?.playedPages?.length || !ctx.pagesCount) {
        return false;
    }
    return Math.max(...ctx.playedPages) < ctx.pagesCount;
}

function renderMusicPopupTracks(container) {
    if (!container || !window.player?.tracks?.length) return;

    const html = window.player.tracks
        .filter(track => track && track.id)
        .map(track => {
            const performer = escapeHtml(track.performer || tr('track_unknown'));
            const title = escapeHtml(track.name || tr('track_unknown'));
            const keysJson = escapeHtml(JSON.stringify(track.keys || {}));
            const url = escapeHtml(track.url || '');
            const length = Number(track.length) || 0;

            return `
<div class="scroll_node">
<div id="audioEmbed-${track.id}" data-realid="${track.id}" data-name="${performer} — ${title}" data-genre="Other" data-length="${length}" data-keys='${keysJson}' data-url="${url}" class="audioEmbed ctx_place">
    <audio class="audio"></audio>
    <div id="miniplayer" class="audioEntry">
        <div class="audioEntryWrapper" draggable="true">
            <div class="playerButton"><div class="playIcon"><svg class="playGlyph" viewBox="0 0 24 24"><use href="#play-24"/></svg><svg class="pauseGlyph" viewBox="0 0 24 24"><use href="#pause-24"/></svg></div></div>
            <div class="status">
                <div class="mediaInfo noOverflow">
                    <div class="info">
                        <strong class="performer"><a draggable="false" href="/search?section=audios&amp;order=listens&amp;only_performers=on&amp;q=${encodeURIComponent(track.performer || '')}">${performer}</a></strong>
                        <span class="tire">—</span> <span draggable="false" class="title">${title}</span>
                    </div>
                </div>
            </div>
            <div class="mini_timer">
                <span class="nobold hideOnHover" data-unformatted="${length}">${formatTime(length)}</span>
                <div class="buttons">
                    <div class="report-icon musicIcon" data-id="${track.id}"></div>
                    <div class="remove-icon musicIcon" data-id="${track.id}"></div>
                    <div class="add-icon-group musicIcon hidden" data-id="${track.id}"></div>
                </div>
            </div>
        </div>
        <div class="subTracks" draggable="false">
            <div class="lengthTrackWrapper">
                <div class="track lengthTrack">
                    <div class="selectableTrack">
                        <div class="selectableTrackRail"></div>
                        <div class="selectableTrackLoadProgress"><div class="load_bar"></div></div>
                        <div class="selectableTrackPlayed"></div>
                        <div class="slider"></div>
                    </div>
                </div>
            </div>
            <div class="volumeTrackWrapper">
                <div class="track volumeTrack">
                    <div class="selectableTrack">
                        <div class="selectableTrackRail"></div>
                        <div class="selectableTrackPlayed"></div>
                        <div class="slider"></div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>
</div>`;
        })
        .join('');

    const loadMoreNode = hasMorePages()
        ? `<div class="scroll_node loadMore_node"><button type="button" class="button button_gray audio_layer_more loadMore">${tr('show_more')}</button></div>`
        : '';

    container.innerHTML = `
<div class="audiosContainer audiosSideContainer audiosPaddingContainer">
<div class="scroll_container">${html}${loadMoreNode}</div>
</div>`;
}

async function loadMoreAudio() {
    if (!window.player?.context?.playedPages?.length) return;
    const panel = window.musHtml;
    const context = window.player.context;

    const nextPage = Number(Math.max(...window.player.context.playedPages)) + 1;
    const loadMoreBtn = panel?.querySelector('.audiosContainer .loadMore');
    if (!loadMoreBtn || loadMoreBtn.dataset.loading) return;
    loadMoreBtn.dataset.loading = '1';
    loadMoreBtn.disabled = true;
    try {
        const load = () => window.player.loadContext(nextPage, true);
        if (window.LoaderUtils) await LoaderUtils.withAsyncButton(loadMoreBtn, load);
        else await load();
    } catch (e) {
        console.error(e);
    }

    loadMoreBtn.disabled = false;
    delete loadMoreBtn.dataset.loading;
    if (window.musHtml !== panel || window.player.context !== context) return;
    const placeholder = panel.querySelector('.vkifytracksplaceholder');
    if (placeholder) {
        renderMusicPopupTracks(placeholder);
    }

    highlightLayerTrack(panel);
}

async function updateCurrentlyPlayingInfo(container) {
    if (!container) return;

    const contextUrl = window.player?.context?.object?.url;
    if (!contextUrl) {
        container.innerHTML = '';
        return;
    }

    const playingNowLnk = contextUrl.replace(/^\//, '');
    const currentlyPlayingText = window.vkifylang?.currentlyplaying || 'Currently playing: ';

    if (!window.OVKAPI?.call) {
        container.innerHTML = '';
        return;
    }

    try {
        if (/^(audios-?\d+)(\?.*)?$/.test(playingNowLnk)) {
            const userId = Number(playingNowLnk.match(/[^\d]*(\d+)/)?.[1]);
            if (!userId) {
                container.innerHTML = '';
                return;
            }

            const userData = await window.OVKAPI.call("users.get", { user_ids: userId, fields: "first_name" });
            if (!container.isConnected || window.player?.context?.object?.url !== contextUrl) return;
            const userName = userData?.[0]?.first_name;
            if (userName) {
                container.innerHTML = `${currentlyPlayingText}<a href="/${escapeHtml(playingNowLnk)}">${tr('audios')} <b>${escapeHtml(userName)}</b></a>`;
            } else {
                container.innerHTML = '';
            }
            return;
        }

        if (/^(playlist\d+_\d+)(\?.*)?$/.test(playingNowLnk)) {
            const matches = playingNowLnk.match(/(\d+)_(\d+)/);
            if (!matches) {
                container.innerHTML = '';
                return;
            }

            const [, ownerId, playlistId] = matches.map(Number);
            const playlist = await window.OVKAPI.call("audio.getPlaylistById", { owner_id: ownerId, playlist_id: playlistId });
            if (!container.isConnected || window.player?.context?.object?.url !== contextUrl) return;

            if (playlist?.title) {
                container.innerHTML = `${currentlyPlayingText}<a href="/${escapeHtml(playingNowLnk)}">${tr('playlist')} <b>${escapeHtml(playlist.title)}</b></a>`;
            } else {
                container.innerHTML = '';
            }
            return;
        }

        container.innerHTML = '';
    } catch (e) {
        console.error(e);
        container.innerHTML = '';
    }
}

function patchPlayerInitEventsOnce() {
    if (!window.player || window.player.__vkifyMusicPopupPatchedInitEvents) {
        return;
    }
    if (typeof window.player.initEvents !== 'function') {
        return;
    }

    window.player.__vkifyMusicPopupPatchedInitEvents = true;

    vkify.hook(window.player, 'initEvents', function () {
        if (!this.audioPlayer) {
            return;
        }

        const clampPercentValue = value => Math.max(0, Math.min(100, Number(value) || 0));

        const syncSeekUI = ps => {
            const normalized = clampPercentValue(ps).toFixed(3);
            this.uiPlayer.find(".trackPanel .track .selectableTrack .slider").attr('style', `left:calc(${normalized}% - 6.5px)`);
            this.uiPlayer.find(".trackPanel .track .selectableTrack .selectableTrackPlayed").attr('style', `width:${normalized}%`);

            if (this.linkedInlinePlayer) {
                this.linkedInlinePlayer.find(".subTracks .lengthTrackWrapper .slider").attr('style', `left:calc(${normalized}% - 6.5px)`);
                this.linkedInlinePlayer.find(".subTracks .lengthTrackWrapper .selectableTrackPlayed").attr('style', `width:${normalized}%`);
            }

            if (this.ajaxPlayer) {
                this.ajaxPlayer.find('#aj_player_track_length .slider').attr('style', `left:${normalized}%`);
            }
        };

        const syncVolumeUI = ps => {
            const normalized = clampPercentValue(ps).toFixed(1);
            this.uiPlayer.find(".volumePanel .selectableTrack .slider").attr('style', `left:calc(${normalized}% - 6.5px)`);
            this.uiPlayer.find(".volumePanel .selectableTrack .selectableTrackPlayed").attr('style', `width:${normalized}%`);

            if (this.linkedInlinePlayer) {
                this.linkedInlinePlayer.find(".subTracks .volumeTrackWrapper .slider").attr('style', `left:calc(${normalized}% - 6.5px)`);
                this.linkedInlinePlayer.find(".subTracks .volumeTrackWrapper .selectableTrackPlayed").attr('style', `width:${normalized}%`);
            }

            if (this.ajaxPlayer) {
                this.ajaxPlayer.find('#aj_player_volume .slider').attr('style', `left:${normalized}%`);
            }
        };

        const syncTimeUI = time => {
            const normalizedTime = Math.max(0, Number(time) || 0);
            this.uiPlayer.find(".time").html(fmtTime(normalizedTime));
            if (this.currentTrack) this.__updateTime(normalizedTime);

            if (this.linkedInlinePlayer) {
                this.linkedInlinePlayer.find('.mini_timer .nobold').html(fmtTime(normalizedTime));
            }

            if (this.ajaxPlayer) {
                this.ajaxPlayer.find('#aj_player_track_name #aj_time').html(fmtTime(normalizedTime));
            }
        };

        const syncSeekFromPlayer = forceTime => {
            const current_track = this.currentTrack;
            if (!current_track) return;

            const length = Number(current_track.length || this.audioPlayer.duration || 0);
            if (!(length > 0)) {
                syncSeekUI(0);
                syncTimeUI(0);
                return;
            }

            const rawTime = forceTime == null ? Number(this.audioPlayer.currentTime || 0) : Number(forceTime || 0);
            const safeTime = Math.max(0, Math.min(length, rawTime));
            syncTimeUI(safeTime);
            syncSeekUI((safeTime * 100) / length);
        };

        this.audioPlayer.ontimeupdate = () => {
            syncSeekFromPlayer();
        };

        this.audioPlayer.onloadedmetadata = () => {
            syncSeekFromPlayer();
        };

        this.audioPlayer.onvolumechange = () => {
            if (this._fading === true) {
                return;
            }

            const muted = this.audioPlayer.muted;
            const volume = muted ? 0 : this.audioPlayer.volume;
            const ps = volume * 100;

            syncVolumeUI(ps.toFixed(1));

            if (!muted) {
                localStorage.setItem('audio.volume', this.audioPlayer.volume);
            }
        };

        const initialSeekLength = Number(this.currentTrack?.length || this.audioPlayer.duration || 0);
        const initialSeekTimeRaw = Number(this.audioPlayer.currentTime || 0);
        const initialTimeLabel = String(this.uiPlayer.find('.time').html() || '').replace(/\s+/g, '').trim();
        const initialLabelIsZero = initialTimeLabel === '00:00' || initialTimeLabel === '0:00';
        const hasReliableInitialSeekTime = this.audioPlayer.readyState > 0 && initialSeekLength > 0 && initialSeekTimeRaw <= initialSeekLength && !initialLabelIsZero;
        syncSeekFromPlayer(hasReliableInitialSeekTime ? initialSeekTimeRaw : 0);

        const initialVolume = Math.max(0, Math.min(1, Number(this.audioPlayer.volume)));
        syncVolumeUI((initialVolume * 100).toFixed(1));

        if (!this.__vkifySeekResetBound && typeof this.setTrack === 'function') {
            this.__vkifySeekResetBound = true;
            vkify.hook(this, 'setTrack', function() {
                ensurePlayerContext(this);
                try {
                    if (this.audioPlayer) this.audioPlayer.currentTime = 0;
                } catch (e) {
                }
                syncTimeUI(0);
                syncSeekUI(0);
            }, 'before');
        }

        const clampPercent = e => {
            const rect = e.currentTarget.getBoundingClientRect();
            let ps = ((e.clientX - rect.left) * 100) / rect.width;
            ps = Math.max(0, Math.min(100, ps));
            if (ps < 2) ps = 0;
            if (ps > 98) ps = 100;
            return ps;
        };

        const bindOuterTrack = (scope, selector, callback, flag) => {
            if (!scope?.find) return;
            const node = scope.find(selector)[0];
            if (!node || node[flag]) return;
            node[flag] = true;

            const onPointer = e => {
                if (e.type === 'mousemove' && e.buttons !== 1) return;
                callback(clampPercent(e));
            };

            node.addEventListener('mousedown', onPointer);
            node.addEventListener('mousemove', onPointer);
        };

        bindOuterTrack(this.uiPlayer, '.trackPanel .track .selectableTrack', ps => {
            const len = Number(this.currentTrack?.length || this.audioPlayer.duration || 0);
            if (len > 0) this.audioPlayer.currentTime = (len * ps) / 100;
        }, '__vkifyOuterSeekBound');

        bindOuterTrack(this.uiPlayer, '.volumePanel .selectableTrack', ps => {
            this.audioPlayer.volume = ps / 100;
        }, '__vkifyOuterVolumeBound');

        bindOuterTrack(this.linkedInlinePlayer, '.subTracks .lengthTrackWrapper .selectableTrack', ps => {
            const len = Number(this.currentTrack?.length || this.audioPlayer.duration || 0);
            if (len > 0) this.audioPlayer.currentTime = (len * ps) / 100;
        }, '__vkifyOuterInlineSeekBound');

        bindOuterTrack(this.linkedInlinePlayer, '.subTracks .volumeTrackWrapper .selectableTrack', ps => {
            this.audioPlayer.volume = ps / 100;
        }, '__vkifyOuterInlineVolumeBound');
    }, 'after');

    try {
        window.player.initEvents();
    } catch (e) {
    }
}

const topPlayerAudioPlayers = new WeakSet();

function updateTopPlayer() {
    const topPlayer = document.querySelector('#top_audio_player');
    const headerMusicBtn = document.querySelector('#headerMusicBtn');
    const topPlayerTitle = topPlayer?.querySelector('.top_audio_player_title');
    if (!topPlayer || !headerMusicBtn || !topPlayerTitle) {
        return;
    }

    if (window.player && window.player.currentTrack) {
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
        }

        topPlayer.classList.toggle('top_audio_player_playing', !window.player.audioPlayer.paused);
    } else {
        topPlayer.classList.remove('top_audio_player_enabled');
        delete topPlayer.dataset.currentTrackId;
        topPlayerTitle.textContent = '';
        headerMusicBtn.removeAttribute('style');
    }
    const layer = musicLayers.get(ge('headerMusicLinkDiv'));
    layer?.position();
    if (window.musHtml) highlightLayerTrack(window.musHtml);
}

function initTopPlayerOnce() {
    const topPlayer = document.querySelector('#top_audio_player');
    const headerMusicBtn = document.querySelector('#headerMusicBtn');
    if (!topPlayer || !headerMusicBtn) {
        return;
    }

    const topPlayerTitle = topPlayer.querySelector('.top_audio_player_title');
    const topPlayerPlay = topPlayer.querySelector('.top_audio_player_play');
    const topPlayerPrev = topPlayer.querySelector('.top_audio_player_prev');
    const topPlayerNext = topPlayer.querySelector('.top_audio_player_next');

    if (!topPlayerTitle || !topPlayerPlay || !topPlayerPrev || !topPlayerNext) {
        return;
    }

    if (topPlayer.dataset.vkifyTopPlayerInit !== '1') {
        topPlayer.dataset.vkifyTopPlayerInit = '1';
        topPlayerPlay.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.player?.audioPlayer) {
                return;
            }
            if (window.player.audioPlayer.paused) {
                window.player.play();
            } else {
                window.player.pause();
            }
            updateTopPlayer();
        });

        topPlayerPrev.addEventListener('click', (e) => {
            e.stopPropagation();
            if (window.player?.currentTrack) {
                window.player.playPreviousTrack();
            }
        });

        topPlayerNext.addEventListener('click', (e) => {
            e.stopPropagation();
            if (window.player?.currentTrack) {
                window.player.playNextTrack();
            }
        });
    }

    if (window.player?.audioPlayer && !topPlayerAudioPlayers.has(window.player.audioPlayer)) {
        topPlayerAudioPlayers.add(window.player.audioPlayer);
        window.player.audioPlayer.addEventListener('play', updateTopPlayer);
        window.player.audioPlayer.addEventListener('pause', updateTopPlayer);
    }

    const tryWrapUpdateFace = () => {
        if (!window.player || typeof window.player.__updateFace !== 'function') {
            return false;
        }
        if (window.player.__vkifyMusicPopupWrappedUpdateFace) {
            return true;
        }

        window.player.__vkifyMusicPopupWrappedUpdateFace = true;
        vkify.hook(window.player, '__updateFace', updateTopPlayer, 'after');
        return true;
    };

    vkify.musicPopup.updateTopPlayer = updateTopPlayer;
    vkify.musicPopup.tryWrapUpdateFace = tryWrapUpdateFace;
    tryWrapUpdateFace();
    updateTopPlayer();
}


function getFriendsHtml(account) {
    return (async () => {
        if (!vkify.isLoggedIn() || !window.OVKAPI?.call) {
            return '';
        }

        try {
            const friendsd = await window.OVKAPI.call("friends.get", {
                user_id: account,
                fields: "first_name,last_name,photo_50",
                count: 100
            });

            const items = friendsd?.items || [];
            return items
                .filter(item => item && item.id && item.id > 0 && !item.deactivated)
                .slice(0, Math.min(items.length, friendsd?.count || items.length))
                .map(item => {
                    return `
<a class="ui_rmenu_item ui_ownblock" href="/audios${item.id}">
<img class="ui_ownblock_img" src="${escapeHtml(item.photo_50 || '')}">
<div class="ui_ownblock_info">
    <div class="ui_ownblock_label">${escapeHtml(item.first_name || '')} ${escapeHtml(item.last_name || '')}</div>
</div>
</a>`;
                })
                .join('');
        } catch (e) {
            console.error(e);
            return '';
        }

    })();
}

function renderMusicLayer(account) {
    return `
<div class="bigPlayer ctx_place">
<div class="bigPlayerWrapper">
    <div class="playButtons">
        <div onmousedown="this.classList.add('pressed')" onmouseup="this.classList.remove('pressed')" class="playButton musicIcon" data-title="${tr('play_tip')}" onmouseover="showTitle(this, null, null, {dir:'up'})"><div class="playIcon"></div></div>
        <div class="arrowsButtons">
            <div class="nextButton musicIcon" data-title="" onmouseover="showTitle(this, null, null, {dir:'up'})"></div>
            <div class="backButton musicIcon" data-title="" onmouseover="showTitle(this, null, null, {dir:'up'})"></div>
        </div>
    </div>

    <div class="trackPanel">
        <div class="trackInfo">
            <div class="trackName">
                <span class="trackPerformers"><a href="/">?</a></span> —
                <span>?</span>
            </div>

            <div class="timer">
                <span class="time">00:00</span>
                <span>/</span>
                <span class="elapsedTime">-00:00</span>
            </div>
        </div>

        <div class="track">
            <div class="selectableTrack">
                <div class="selectableTrackRail"></div>
                <div class="selectableTrackLoadProgress">
                    <div class="load_bar"></div>
                </div>
                <div class="selectableTrackPlayed"></div>
                <div class="slider"></div>
            </div>
        </div>
    </div>

    <div class="volumePanel">
        <div class="volumePanelTrack">
            <div class="selectableTrack">
                <div class="selectableTrackRail"></div>
                <div class="selectableTrackPlayed" style="width:100%"></div>
                <div class="slider" style="left:calc(100% - 6.5px)"></div>
            </div>
        </div>
    </div>

    <div class="additionalButtons">
        <div class="repeatButton musicIcon" onmouseover="showTitle(this, null, null, {dir:'up', align:'end'})" data-title="${tr('repeat_tip')}"></div>
        <div class="shuffleButton musicIcon" onmouseover="showTitle(this, null, null, {dir:'up', align:'end'})" data-title="${tr('shuffle_tip')}"></div>
        <div class="deviceButton musicIcon" onmouseover="showTitle(this, null, null, {dir:'up', align:'end'})" data-title="${tr('mute_tip')}"></div>
        <form name="status_popup_form" style="display: none !important;">
            <input type="text" name="status" size="50" value="${escapeHtml(window.openvk?.status || '')}">
            <input type="checkbox" name="broadcast" ${window.openvk?.broadcast_music ? 'checked' : ''}>
            <input type="hidden" name="hash" value="${vkify.getCsrf()}">
        </form>
        <div class="statusButton musicIcon${window.openvk?.broadcast_music ? ' pressed' : ''}" onmouseover="showTitle(this, null, null, {dir:'up', align:'end'})" data-title="${tr('broadcast_audio')}"></div>
    </div>
</div>
</div>
<div class="audio_layer_columns">
    <div class="audio_layer_rows_wrap">
        <div class="vkifytracksplaceholder"></div>
        <div class="musfooter">
            <span class="playingNow"></span>
            <a id="ajclosebtn"><vkifyloc name="clear_playlist"></vkifyloc></a>
        </div>
    </div>
    <div class="audio_layer_menu_wrap">
        <div class="ui_rmenu ui_rmenu_pr audio_tabs">
            <div class="audio_layer_my_music">
                <a class="ui_rmenu_item" href="/audios${account}">${tr('my_music')}</a>
                <a class="ui_rmenu_extra_item addAudioSmall" href="/player/upload" aria-label="${tr('upload_audio')}"><div class="addIcon"></div></a>
            </div>
            <a class="ui_rmenu_item" href="/audios/uploaded">${tr('my_audios_small_uploaded')}</a>
            <a class="ui_rmenu_item" href="/search?section=audios">${tr('audio_new')}</a>
            <a class="ui_rmenu_item" href="/search?section=audios&order=listens">${tr('audio_popular')}</a>
            <div class="ui_rmenu_sep"></div>
            <a class="ui_rmenu_item" href="/playlists${account}">${tr('my_playlists')}</a>
            <a class="ui_rmenu_item" href="/audios/newPlaylist">${tr('new_playlist')}</a>
            <div class="ui_rmenu_sep"></div>
        </div>
        <div class="friends_audio_list"></div>
    </div>
</div>`;
}

function loadMusicLibrary(panel, placeholder, account, signal) {
    const url = `/audios${account}`;
    const list = ce('div', { className: 'scroll_container' });
    const status = ce('div', { className: 'audio_layer_status', 'aria-live': 'polite' });
    const more = ce('button', { type: 'button', className: 'button button_gray audio_layer_more' });
    const controls = panel.querySelector('.bigPlayer');
    const footer = panel.querySelector('.musfooter');
    controls.classList.remove('bigPlayer');
    controls.hidden = footer.hidden = true;
    placeholder.replaceChildren(list, status, more);
    const current = () => !signal.aborted && Number(window.openvk?.current_id) === account;
    let page = 0;
    let pagesCount = 0;
    let count = 0;
    let selecting = false;
    let failed = false;
    const load = async () => {
        more.hidden = true;
        status.innerHTML = musicLoading;
        const params = new FormData();
        const next = page + 1;
        for (const [key, value] of Object.entries({
            context: 'entity_audios', context_entity: account, page: next, returnPlayers: 1
        })) params.set(key, value);
        try {
            const html = await ContentFetcher.postForm('/audios/context', params,
                { signal, skipRedirectError: true, validate: response => !response.redirected });
            if (!current()) return;
            const doc = new DOMParser().parseFromString(html, 'text/html');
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
            failed = false;
            list.append(...rows);
            status.textContent = count ? '' : tr('no_audios_thisuser');
            more.textContent = tr('show_more');
            more.hidden = page >= pagesCount;
        } catch (error) {
            if (!current()) return;
            failed = true;
            status.textContent = tr('error');
            more.textContent = window.vkifylang?.retry || 'Try again';
            more.hidden = false;
        }
    };
    more.addEventListener('click', load);
    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    scroller.addEventListener('scroll', () => {
        if (!failed && !more.hidden && scroller.contains(more) && shouldLoadMoreInLayer(scroller)) load();
    }, { passive: true });
    list.addEventListener('click', async event => {
        const button = event.target.closest('.playerButton > .playIcon');
        const row = button?.closest('.audioEmbed');
        if (!row || row.matches('.processed, .withdrawn')) return;
        cancelEvent(event);
        if (selecting || !current()) return;
        const player = window.player;
        // Stock setTrack can replace a selected queue with the current page's context.
        if (!player?.audioPlayer || typeof player.__resetContext !== 'function' ||
            typeof player.appendTrack !== 'function' || typeof player.setTrack !== 'function' ||
            (window.__current_page_audio_context && location.pathname !== url)) {
            vkify.navigate(url);
            return;
        }
        const id = Number(row.dataset.realid);
        selecting = true;
        try {
            const tracks = [...list.querySelectorAll('.audioEmbed:not(.processed, .withdrawn)')].map(item => ({
                id: Number(item.dataset.realid),
                performer: item.querySelector('.performer')?.textContent.trim() || '',
                name: item.querySelector('.info .title')?.textContent.trim() || '',
                length: Number(item.dataset.length),
                keys: JSON.parse(item.dataset.keys || '{}'),
                url: item.dataset.url,
                available: true,
            })).filter(track => track.id && track.url);
            if (!tracks.some(track => track.id === id)) throw new Error('Track unavailable');
            player.__resetContext();
            Object.assign(player.context, {
                object: { name: 'entity_audios', entity_id: account, url: location.pathname === url ? location.pathname + location.search : url },
                count, pagesCount, playedPages: Array.from({ length: page }, (_, i) => i + 1),
            });
            tracks.forEach(track => player.appendTrack(track));
            await player.setTrack(id);
            if (Number(player.current_track_id) !== id) throw new Error('Track not selected');
            await player.play();
            if (current()) {
                controls.classList.add('bigPlayer');
                controls.hidden = footer.hidden = false;
                refreshMusicQueue(panel);
            }
        } catch (error) {
            if (current()) status.textContent = tr('unable_to_load_queue');
        } finally {
            selecting = false;
        }
    }, true);
    load();
}

function shouldLoadMoreInLayer(scroller) {
    return scroller.isConnected && window.openvk?.disable_ajax !== 1 &&
        localStorage.getItem('ux.disable_ajax_routing') !== '1' &&
        localStorage.getItem('ux.auto_scroll') !== '0' &&
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 80;
}

function highlightLayerTrack(panel) {
    const activeId = Number(window.player.current_track_id);
    const row = panel.querySelector(`.audioEmbed[data-realid="${activeId}"] .audioEntry`);
    for (const previous of panel.querySelectorAll('.audioEntry.nowPlaying')) {
        if (previous !== row) previous.classList.remove('nowPlaying');
    }
    row?.classList.add('nowPlaying');
    return row;
}

function refreshMusicQueue(panel) {
    renderMusicPopupTracks(panel.querySelector('.vkifytracksplaceholder'));
    const row = highlightLayerTrack(panel);
    window.player.__updateFace?.();
    window.player.audioPlayer?.onvolumechange?.();
    const scroller = panel.querySelector('.audio_layer_rows_wrap');
    if (row && scroller) {
        scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top -
            (scroller.clientHeight - row.clientHeight) / 2;
    }
    updateCurrentlyPlayingInfo(panel.querySelector('.playingNow'));
    vkify.musicPopup.updateSidebarPlayer?.();
}

function initMusicPopupOnce() {
    const host = ge('headerMusicLinkDiv');
    const account = Number(window.openvk?.current_id);
    if (!host || !account || musicLayers.has(host) || !window.player || !window.ContentFetcher || !vkify.bindHeaderLayer) return;
    let friends;
    let controller;
    let renderedTracks;
    let displayedTrack;
    let scrollTop = 0;
    musicLayers.set(host, vkify.bindHeaderLayer({
        host, selector: '#headerMusicBtn, .top_audio_player_title_wrap', id: 'top_audio_layer',
        pressSelector: '#top_audio_player',
        label: tr('my_music'), className: 'top_audio_layer',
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
                if (tracks.length && (renderedTracks !== tracks || displayedTrack !== trackId)) refreshMusicQueue(panel);
                else panel.querySelector('.audio_layer_rows_wrap').scrollTop = scrollTop;
                renderedTracks = tracks;
                displayedTrack = trackId;
                return;
            }
            controller?.abort();
            controller = new AbortController();
            panel.innerHTML = renderMusicLayer(account);
            renderedTracks = tracks;
            displayedTrack = trackId;
            if (tracks.length) refreshMusicQueue(panel);
            else loadMusicLibrary(panel, panel.querySelector('.vkifytracksplaceholder'), account, controller.signal);
            const scroller = panel.querySelector('.audio_layer_rows_wrap');
            scroller.addEventListener('scroll', () => {
                if (scroller.querySelector('.loadMore') && shouldLoadMoreInLayer(scroller)) loadMoreAudio();
            }, { passive: true });
            friends ??= getFriendsHtml(account);
            friends.then(html => {
                const list = panel.querySelector('.friends_audio_list');
                if (list && Number(window.openvk?.current_id) === account) list.innerHTML = html;
            });
            panel.onclick = event => {
                if (checkEvent(event)) return;
                if (event.target.closest('.loadMore')) {
                    event.preventDefault();
                    loadMoreAudio();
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
                if (event.target.closest('#ajclosebtn, .report-icon, a[href]')) {
                    setTimeout(() => { if (window.musHtml === panel) hide(); }, 0);
                }
            };
        },
    }));
}

function defaultPlayerContext() {
    return { object: null, pagesCount: 0, count: 0, playedPages: [] };
}

function ensurePlayerContext(player) {
    if (!player?.context) {
        player.context = defaultPlayerContext();
    }
}

function patchPlayerContextCheckOnce() {
    if (!window.player || window.player.__vkifyPatchedContextCheck) return;
    window.player.__vkifyPatchedContextCheck = true;

    const original = window.player.isAtCurrentContextPage;
    window.player.isAtCurrentContextPage = function() {
        if (!this.context?.object?.url) return false;
        return original.call(this);
    };

    window.player.hasContext = function() {
        ensurePlayerContext(this);
        return Boolean(this.context.object?.url);
    };

    if (typeof window.player.loadDump === 'function') {
        vkify.hook(window.player, 'loadDump', function(dump_object) {
            if (!dump_object?.context) {
                dump_object.context = defaultPlayerContext();
            }
        }, 'before');
    }
}

function bindAjCloseOnce() {
    if (!vkify.bindOnce('musicPopupAjClose', bindAjCloseOnce)) return;

    if (typeof window.u === 'function') {
        u(document).on('click', '#ajclosebtn', function (e) {
            e.preventDefault();
            window.player?.ajClose?.();
        });
    } else {
        document.addEventListener('click', function (e) {
            const t = e.target;
            if (t && t.id === 'ajclosebtn') {
                e.preventDefault();
                window.player?.ajClose?.();
            }
        });
    }
}

function bindSliderTipPositionFixOnce() {
    if (!vkify.bindOnce('musicPopupSliderTipPositionFix', bindSliderTipPositionFixOnce)) return;

    const seekSelectors = [
        '.bigPlayer .trackPanel .selectableTrack',
        '.audioEntry .subTracks .lengthTrackWrapper .selectableTrack',
        '#aj_player_track_length .selectableTrack'
    ];
    const volumeSelectors = [
        '.bigPlayer .volumePanelTrack .selectableTrack',
        '.audioEntry .subTracks .volumeTrack .selectableTrack',
        '#aj_player_volume .selectableTrack'
    ];
    const seekSelectorStr = seekSelectors.join(', ');
    const volumeSelectorStr = volumeSelectors.join(', ');
    const combinedSelectorStr = `${seekSelectorStr}, ${volumeSelectorStr}`;

    const handleSeekTooltip = (e, track) => {
        if (!window.player?.currentTrack) return;
        if (window.player.isAtAudiosPage?.() && window.player.current_track_id === 0) return;
        if (document.querySelector('.ui-draggable-dragging')) return;

        e.stopImmediatePropagation();

        const parent = track.parentElement;
        const rect = track.getBoundingClientRect();
        const width = e.clientX - rect.left;
        const length = window.player.currentTrack.length || 0;
        const time = Math.max(0, Math.ceil((width * length) / rect.width));

        if (e.type === 'mousemove' && (e.buttons & 1)) {
            window.player.listen_coef -= 0.5;
            window.player.audioPlayer.currentTime = time;
        }
        if (e.type === 'click' || e.type === 'mouseup') {
            window.player.listen_coef -= 0.5;
            window.player.audioPlayer.currentTime = time;
        }

        let tip = parent.querySelector('.tip_result');
        if (!tip) {
            tip = document.createElement('div');
            tip.className = 'tip_result';
            parent.appendChild(tip);
        }
        tip.textContent = fmtTime(time);
        const tipWidth = tip.offsetWidth || 30;
        const x = Math.max(0, Math.min(rect.width, width));
        const left = Math.max(0, Math.min(rect.width - tipWidth, x - (tipWidth / 2)));
        tip.style.left = `${left}px`;
    };

    const handleVolumeTooltip = (e, track) => {
        if (window.player?.isAtAudiosPage?.() && window.player.current_track_id === 0) return;
        if (document.querySelector('.ui-draggable-dragging')) return;

        e.stopImmediatePropagation();

        const parent = track.parentElement;
        const rect = track.getBoundingClientRect();
        const width = e.clientX - rect.left;
        const volume = Math.max(0, Math.min(1, width / rect.width));

        if (e.type === 'mousemove' && (e.buttons & 1)) {
            window.player.audioPlayer.volume = volume;
        }
        if (e.type === 'click' || e.type === 'mouseup') {
            window.player.audioPlayer.volume = volume;
        }

        let tip = parent.querySelector('.tip_result');
        if (!tip) {
            tip = document.createElement('div');
            tip.className = 'tip_result';
            parent.appendChild(tip);
        }
        tip.textContent = `${(volume * 100).toFixed(0)}%`;
        const tipWidth = tip.offsetWidth || 30;
        const x = Math.max(0, Math.min(rect.width, width));
        const left = Math.max(0, Math.min(rect.width - tipWidth, x - (tipWidth / 2)));
        tip.style.left = `${left}px`;
    };

    const handleMouseout = e => {
        const track = e.target?.closest?.('.selectableTrack');
        if (!track) return;
        const tip = track.parentElement?.querySelector('.tip_result');
        if (tip) tip.remove();
    };

    const handleTrackPointer = e => {
        const track = e.target?.closest?.(combinedSelectorStr);
        if (!track) return;

        if (track.matches(seekSelectorStr)) {
            handleSeekTooltip(e, track);
        } else if (track.matches(volumeSelectorStr)) {
            handleVolumeTooltip(e, track);
        }
    };

    ['mousemove', 'click', 'mouseup'].forEach(evt => {
        document.addEventListener(evt, handleTrackPointer, true);
    });
    document.addEventListener('mouseout', handleMouseout, true);
}

async function init() {
    patchPlayerContextCheckOnce();
    patchPlayerFaviconOnce();
    patchPlayerInitEventsOnce();
    initTopPlayerOnce();
    bindAjCloseOnce();
    bindSliderTipPositionFixOnce();
    initMusicPopupOnce();

    if (typeof vkify.musicPopup.tryWrapUpdateFace === 'function') {
        vkify.musicPopup.tryWrapUpdateFace();
    }
}

function updatePlaylistBookmarkButton(el, wasUnbookmark) {
    const isBookmarked = !wasUnbookmark;

    el.setAttribute('id', isBookmarked ? 'unbookmarkPlaylist' : 'bookmarkPlaylist');

    if (el.classList.contains('ActionButton--add')) {
        el.classList.toggle('ActionButton--add--added', isBookmarked);
        const textSpan = el.querySelector('.ActionButton--add__text');
        if (textSpan) {
            textSpan.innerHTML = isBookmarked ? tr('unbookmark') : tr('bookmark');
        } else {
            el.innerHTML = isBookmarked ? tr('unbookmark') : tr('bookmark');
        }
        return;
    }

    const label = el.querySelector('.action_label');
    if (label) {
        label.innerHTML = isBookmarked ? tr('unbookmark') : tr('bookmark');
        el.classList.toggle('post_add', !isBookmarked);
        el.classList.toggle('post_remove', isBookmarked);
        return;
    }

    if (el.classList.contains('audio_pl__actions_add') || el.classList.contains('audio_pl__actions_remove')) {
        el.classList.toggle('audio_pl__actions_add', !isBookmarked);
        el.classList.toggle('audio_pl__actions_remove', isBookmarked);
        return;
    }

    el.innerHTML = isBookmarked ? tr('unbookmark') : tr('bookmark');
}

vkify.bindOnce('playlistBookmark', () => {
    document.addEventListener('click', (e) => {
        const el = e.target.closest('#bookmarkPlaylist, #unbookmarkPlaylist');
        if (!el) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const wasUnbookmark = el.id === 'unbookmarkPlaylist';

        const formData = new FormData();
        formData.append('hash', vkify.getCsrf());

        el.classList.add('lagged');
        ky.post(`/playlist${el.dataset.id}/action?act=${wasUnbookmark ? 'unbookmark' : 'bookmark'}`, { body: formData }).json().then((response) => {
            if (response.success) {
                updatePlaylistBookmarkButton(el, wasUnbookmark);
                el.classList.remove('lagged');
            } else {
                fastError(response.flash.message);
            }
        }).catch((err) => {
            console.error(err);
            el.classList.remove('lagged');
        });
    }, true);
});

vkify.bindOnce('statusBroadcastToggle', () => {
    document.addEventListener('click', async (e) => {
        const btn = e.target.closest('.bigPlayer .additionalButtons .statusButton');
        if (!btn) return;

        e.preventDefault();

        const parent = btn.closest('.additionalButtons') || btn.closest('.bigPlayer');
        if (!parent) return;

        const form = parent.querySelector('form[name="status_popup_form"]');
        if (!form) return;

        const isPressed = btn.classList.contains('pressed');
        const newBroadcastState = !isPressed;

        btn.classList.toggle('pressed', newBroadcastState);

        document.querySelectorAll('.bigPlayer .additionalButtons .statusButton').forEach(otherBtn => {
            if (otherBtn !== btn) {
                otherBtn.classList.toggle('pressed', newBroadcastState);
            }
        });
        document.querySelectorAll('input[name="broadcast"]').forEach(checkbox => {
            checkbox.checked = newBroadcastState;
        });

        const statusVal = form.querySelector('input[name="status"]')?.value || '';
        const hashVal = form.querySelector('input[name="hash"]')?.value || '';

        const formData = new FormData();
        formData.append('status', statusVal);
        formData.append('broadcast', Number(newBroadcastState));
        formData.append('hash', hashVal);

        try {
            let ok = false;
            if (window.ky) {
                const response = await window.ky.post('/edit?act=status', { body: formData });
                ok = response.ok;
            } else {
                const response = await fetch('/edit?act=status', {
                    method: 'POST',
                    body: formData,
                    headers: {
                        'X-Requested-With': 'XMLHttpRequest'
                    }
                });
                ok = response.ok;
            }

            if (!ok) {
                throw new Error('Server returned non-ok status');
            }
            if (window.openvk) {
                window.openvk.broadcast_music = newBroadcastState;
            }
        } catch (err) {
            console.error(err);
            btn.classList.toggle('pressed', isPressed);
            document.querySelectorAll('.bigPlayer .additionalButtons .statusButton').forEach(otherBtn => {
                if (otherBtn !== btn) {
                    otherBtn.classList.toggle('pressed', isPressed);
                }
            });
            document.querySelectorAll('input[name="broadcast"]').forEach(checkbox => {
                checkbox.checked = isPressed;
            });
        }
    }, true);
});

vkify.onPageLifecycle('beforePageLeave', () => musicLayers.get(ge('headerMusicLinkDiv'))?.destroy());
vkify.onPage(init);
})();

vkify.ready(() => {
    const musicKeysDown = [32, 37, 39, 107, 109];
    const musicKeysUp = [87, 65, 83, 68, 82, 77];

    const handleKeyPropagation = (e) => {
        const target = e.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
            const keysToBlock = e.type === 'keydown' ? musicKeysDown : (e.type === 'keyup' ? musicKeysUp : []);
            if (keysToBlock.includes(e.keyCode || e.which)) {
                e.stopPropagation();
            }
        }
    };

    document.documentElement.addEventListener('keydown', handleKeyPropagation, false);
    document.documentElement.addEventListener('keyup', handleKeyPropagation, false);
});
