// ovk-equiv: Web/static/js/al_music.js (audio context and playback)
(function() {
'use strict';

vkify.musicPopup = vkify.musicPopup || {};
const musicLayers = new WeakMap();
const queueActionSources = new WeakMap();
const queueRenderContexts = new WeakMap();
const musicLoading = '<div class="audio_layer_loading" role="status"><div class="pr"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>';

function audioCoverUrl(source) {
    if (typeof source !== 'string' || !source) return '';
    try {
        const url = new URL(source, location.origin);
        if (/^https?:$/.test(url.protocol)) return url.href;
    } catch {}
    return '';
}

const artworkRows = '.audioEmbed:has(.audio_row__cover .playIcon)';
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
        !!vkify.getSetting?.('audioArtwork');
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
        const img = ce('img', { className: 'audio_cover_image', alt: '', referrerPolicy: 'no-referrer' });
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
    const track = player.currentTrack;
    const context = player.context?.object;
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
    const playing = Boolean(player?.audioPlayer && !player.audioPlayer.paused &&
        Number(player.current_track_id) === Number(row.dataset.realid));
    row.querySelector('.audio_row .playIcon')?.classList.toggle('paused', playing);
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
    document.querySelectorAll(artworkRows).forEach(row => {
        syncRowPlayback(row);
        refreshRowArtwork(row);
    });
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
    vkify.observeDOM(records => {
        for (const record of records) {
            for (const node of record.removedNodes) {
                if (node.nodeType !== 1 || node.isConnected) continue;
                if (node.matches('.audioEmbed')) artworkObserver?.unobserve(node);
                node.querySelectorAll('.audioEmbed').forEach(row => artworkObserver?.unobserve(row));
            }
            for (const node of record.addedNodes) {
                if (node.nodeType !== 1 || !node.isConnected || !node.matches('.audioEmbed') && !node.childElementCount) continue;
                const rows = node.matches(artworkRows) ? [node] : node.querySelectorAll(artworkRows);
                rows.forEach(row => {
                    syncRowPlayback(row);
                    refreshRowArtwork(row);
                });
                const row = node.closest(artworkRows);
                if (row && node.matches('.audio_row__cover, .audio_row__cover .playGlyph')) {
                    syncRowPlayback(row);
                    refreshRowArtwork(row);
                }
            }
        }
    });
    vkify.musicPopup.refreshArtwork();
});
vkify.onPageLifecycle('afterPageReady', vkify.musicPopup.refreshArtwork);

function audioLyrics(player) {
    const edit = player.querySelector('.edit-icon');
    if (edit) return edit.dataset.lyrics || '';
    const lyrics = player.querySelector('.lyrics')?.cloneNode(true);
    if (!lyrics) return '';
    lyrics.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    return lyrics.textContent || '';
}

function openAudioDestinationPicker(id, destination) {
    if (!Number.isSafeInteger(id) || id <= 0 || !vkify.isLoggedIn()) return;
    const playlist = destination === 'playlist';
    const field = playlist ? 'playlists' : 'clubs';
    let saving = false;
    const msg = new CMessageBox({
        title: tr(playlist ? 'audio_ctx_add_to_playlist' : 'audio_ctx_add_to_group'),
        body: `<div class="audio_pl_edit_box audio_atp_content${playlist ? '' : ' audio_atp_groups'}"><div class="audio_atp_list"></div><p class="audio_atp_status" role="status"></p></div>`,
        buttons: [tr('add'), tr('cancel')],
        close_on_buttons: false,
        callbacks: [save, () => msg.close()],
    });
    const node = msg.getNode().nodes[0];
    const list = node.querySelector('.audio_atp_list');
    const status = node.querySelector('.audio_atp_status');
    const submit = node.querySelector('.ovk-diag-action button');
    const more = ce('button', { type: 'button', className: 'button button_gray', textContent: tr('show_more') });
    list.after(more);
    more.hidden = submit.disabled = true;
    let offset = 0;
    const count = 50;
    const selected = new Set();

    async function save() {
        if (saving || !selected.size) return;
        saving = submit.disabled = true;
        const ids = [...selected];
        const body = new FormData();
        body.set('hash', vkify.getCsrf());
        body.set(field, ids.join(','));
        try {
            const response = await ContentFetcher.request(`/audio${id}/action?act=add_to_${playlist ? 'playlist' : 'club'}`, {
                method: 'POST', body, responseType: 'json', skipRedirectError: true,
            });
            if (!response?.success) throw new Error(response?.flash?.message || tr('error'));
            let added = 0;
            for (const key of ids) {
                if (typeof response.detailed?.[key] !== 'boolean') continue;
                if (response.detailed[key]) added++;
                selected.delete(key);
                const checkbox = list.querySelector(`input[value="${key}"]`);
                if (checkbox) checkbox.checked = false;
            }
            if (selected.size) throw new Error(tr('access_denied'));
            if (node.isConnected) msg.close();
            if (added) NewNotification(tr('audio_was_successfully_added'), '');
        } catch (error) {
            status.textContent = error.message;
        } finally {
            saving = false;
            submit.disabled = !selected.size;
        }
    }

    async function load() {
        more.disabled = true;
        status.textContent = '…';
        try {
            const response = await (playlist
                ? OVKAPI.call('audio.searchAlbums', { query: '', from_me: 1, offset, limit: count })
                : OVKAPI.call('groups.get', { filter: 'admin', offset, count }));
            if (!node.isConnected) return;
            if (!Array.isArray(response?.items)) throw new Error(tr('error'));
            for (const item of response.items) {
                const itemId = Number(item?.id);
                const owner = Number(item?.owner_id);
                if (!Number.isSafeInteger(itemId) || itemId <= 0 ||
                    (playlist && (!item.editable || !Number.isSafeInteger(owner) || !owner))) continue;
                const key = playlist ? `${owner}_${itemId}` : String(itemId);
                if (list.querySelector(`input[value="${key}"]`)) continue;
                const title = (playlist ? item.title : item.name) || '';
                const checkbox = ce('input', { type: 'checkbox', value: key, 'aria-label': title });
                const check = ce('span', { className: 'ape_check' });
                const icon = ce('span', { className: 'ape_check_icon', 'aria-hidden': 'true' });
                icon.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M6 12l3 3 7-7"/></svg>';
                check.append(checkbox, icon);
                const inner = ce('span', { className: 'ape_pl_item_inner' });
                inner.append(ce('span', { className: 'ape_pl_title', textContent: title }));
                if (playlist && Number.isSafeInteger(item.size)) {
                    inner.append(ce('span', { className: 'ape_pl_size', textContent: tr('audios_count', item.size) }));
                }
                const label = ce('label', { className: 'ape_pl_item' });
                label.append(check, inner);
                list.append(label);
                checkbox.addEventListener('change', () => {
                    if (saving || (checkbox.checked && selected.size >= 10)) {
                        checkbox.checked = selected.has(key);
                        return;
                    }
                    if (checkbox.checked) selected.add(key);
                    else selected.delete(key);
                    submit.disabled = !selected.size;
                });
            }
            offset += count;
            more.hidden = offset >= Number(response.count) || response.items.length === 0;
            more.textContent = tr('show_more');
            status.textContent = !list.childElementCount && more.hidden
                ? tr(playlist ? 'no_access_playlists' : 'no_access_clubs') : '';
        } catch (error) {
            status.textContent = error.message;
            more.textContent = window.vkifylang?.retry || 'Try again';
            more.hidden = false;
        } finally {
            more.disabled = false;
        }
    }

    more.addEventListener('click', load);
    load();
}

window.__showAudioAddDialog = openAudioDestinationPicker;

const audioDestinationTriggers = '[data-audio-action="add-playlist"], [data-audio-action="add-group"]';
const activeAudioDestinations = new WeakMap();

function resetAudioDestinationMenu(trigger) {
    activeAudioDestinations.get(trigger)?.remove();
    activeAudioDestinations.delete(trigger);
    trigger.setAttribute('aria-expanded', 'false');
}

function openAudioDestinationMenu(wrap, trigger) {
    const row = wrap.closest('.audioEmbed');
    const id = Number(row?.dataset.realid);
    if (!wrap.classList.contains('shown') || !Number.isSafeInteger(id) || id <= 0 ||
        row.matches('.withdrawn, [data-readonly="1"]') || trigger.hidden || !vkify.isLoggedIn()) return;
    if (activeAudioDestinations.has(trigger)) return;

    const playlist = trigger.dataset.audioAction === 'add-playlist';
    const destination = playlist ? 'playlist' : 'club';
    const field = playlist ? 'playlists' : 'clubs';
    const list = ce('div', { className: 'audio_row__destination_items' });
    const tail = ce('div');
    list.append(tail);
    trigger.after(list);
    trigger.setAttribute('aria-expanded', 'true');
    activeAudioDestinations.set(trigger, list);
    const limit = 5;
    let offset = 0;
    let pending = [];
    let exhausted = false;
    let loading = false;
    const isCurrent = () => list.isConnected && wrap.classList.contains('shown');

    function item(label, onClick) {
        const button = ce('a', {
            className: 'ui_actions_menu_item audio_row__action_playlist', textContent: label,
        });
        if (onClick) {
            button.href = '#';
            button.setAttribute('role', 'button');
            button.onclick = onClick;
        } else {
            button.setAttribute('aria-disabled', 'true');
        }
        return button;
    }

    async function changeDestination(entry, remove) {
        if (remove && playlist) {
            const result = await OVKAPI.call('audio.removeFromAlbum', { album_id: entry.id, audio_ids: id });
            if (result !== 1) vkify.navigate(`/playlist${entry.key}/edit`);
            return result === 1;
        }
        const body = new FormData();
        body.set('hash', vkify.getCsrf());
        body.set(remove ? 'club' : field, entry.key);
        const action = remove ? 'remove_club' : `add_to_${destination}`;
        const response = await ContentFetcher.request(`/audio${id}/action?act=${action}`, {
            method: 'POST', body, responseType: 'json', skipRedirectError: true,
        });
        if (!response?.success || (!remove && typeof response.detailed?.[entry.key] !== 'boolean')) {
            throw new Error(response?.flash?.message || tr(response?.success ? 'access_denied' : 'error'));
        }
        return true;
    }

    async function hasAudio(entry) {
        const count = 100;
        for (let offset = 0; isCurrent(); offset += count) {
            const result = await OVKAPI.call('audio.get', {
                ...(playlist ? { album_id: entry.id } : { owner_id: -entry.id }),
                offset, count, need_user: 0,
            });
            if (!Array.isArray(result?.items)) throw new Error(tr('error'));
            if (result.items.some(track => Number(track?.global_id) === id)) return true;
            if (!result.items.length || (playlist && result.items.length < count)) return false;
        }
        return false;
    }

    async function load() {
        if (loading) return;
        loading = true;
        const restoreFocus = tail.contains(document.activeElement);
        const progress = ce('div', { className: 'audio_row__destination_loading', role: 'status' });
        tail.replaceChildren(progress);
        let nextFocus;
        window.LoaderUtils?.show(progress, { size: 'small' });
        window.uiActionsMenu.syncTopLayer?.();
        try {
            while (pending.length <= limit && !exhausted) {
                const response = await (playlist
                    ? OVKAPI.call('audio.searchAlbums', { query: '', from_me: 1, offset, limit: limit + 1 })
                    : OVKAPI.call('groups.get', { filter: 'admin', offset, count: limit + 1 }));
                if (!isCurrent()) return;
                if (!Array.isArray(response?.items) || !Number.isFinite(Number(response.count))) throw new Error(tr('error'));
                offset += response.items.length;
                exhausted = !response.items.length || offset >= Number(response.count);
                for (const entry of response.items) {
                    const itemId = Number(entry?.id);
                    const owner = Number(entry?.owner_id);
                    if (!Number.isSafeInteger(itemId) || itemId <= 0 ||
                        (playlist && (!entry.editable || !Number.isSafeInteger(owner) || !owner))) continue;
                    const title = playlist ? entry.title : entry.name;
                    if (typeof title !== 'string' || !title) continue;
                    pending.push({ id: itemId, key: playlist ? `${owner}_${itemId}` : String(itemId), title });
                }
            }

            const page = pending.slice(0, limit);
            const membership = await Promise.allSettled(page.map(hasAudio));
            if (!isCurrent()) return;
            pending = pending.slice(limit);
            const buttons = page.map((entry, index) => {
                const status = membership[index];
                let added = status.status === 'fulfilled' && status.value;
                const button = item(entry.title, async () => {
                    button.setAttribute('aria-disabled', 'true');
                    try {
                        if (await changeDestination(entry, added)) {
                            added = !added;
                            markAdded(button, added);
                        }
                    } catch (error) {
                        makeError(error.message);
                    } finally {
                        button.removeAttribute('aria-disabled');
                    }
                });
                markAdded(button, added);
                return button;
            });
            tail.before(...buttons);
            const more = pending.length || !exhausted ? item(tr('show_more'), load) : null;
            if (more) tail.replaceChildren(more);
            else if (!tail.previousElementSibling) tail.replaceChildren(item(tr(playlist ? 'no_access_playlists' : 'no_access_clubs')));
            else tail.replaceChildren();
            nextFocus = buttons[0] || more;
        } catch {
            if (isCurrent()) {
                nextFocus = item(window.vkifylang?.retry || 'Try again', load);
                tail.replaceChildren(nextFocus);
            }
        } finally {
            loading = false;
            window.uiActionsMenu.syncTopLayer?.();
            if (restoreFocus && isCurrent() && document.activeElement === document.body) {
                (nextFocus || trigger).focus();
            }
        }
    }

    function markAdded(button, added) {
        button.classList.toggle('audio_row__more_playlist_added', added);
        button.setAttribute('aria-pressed', String(added));
        button.title = added ? tr(playlist ? 'remove_from_playlist' : 'c_remove_from_group') : '';
    }

    load();
}

window.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse') return;
    const trigger = event.target.closest?.(audioDestinationTriggers);
    if (!trigger) return;
    const wrap = trigger.closest('.audio_row__action_menu');
    if (wrap) openAudioDestinationMenu(wrap, trigger);
});

window.addEventListener('keydown', event => {
    if (event.key !== ' ' || !event.target.matches?.('.audio_row__more_actions a[role="button"]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) event.target.click();
}, true);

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

// Handle manual actions before uiActionsMenu's document capture auto-close.
window.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !window.uiActionsMenu) return;
    const wrap = e.target.closest('.audio_row__action_menu');
    if (!wrap) return;
    const player = wrap.closest('.audioEmbed');
    const trigger = wrap.querySelector('.audio_row__action_more');
    if (trigger?.contains(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const library = wrap.querySelector('[data-audio-action="library"]');
        const libraryIcon = player.querySelector('.buttons > .remove-icon, .buttons > .add-icon');
        if (library) {
            library.hidden = !libraryIcon;
            if (libraryIcon) library.textContent = tr(libraryIcon.classList.contains('remove-icon') ? 'remove' : 'add');
        }
        const removeGroup = wrap.querySelector('[data-audio-action="remove-group"]');
        if (removeGroup) removeGroup.hidden = !player.querySelector('.buttons > .remove-icon-group');
        const lyrics = wrap.querySelector('[data-audio-action="lyrics"]');
        if (lyrics) lyrics.hidden = !audioLyrics(player);
        document.querySelectorAll('.ui_actions_menu_wrap.shown').forEach(open => {
            if (open !== wrap) window.uiActionsMenu.toggle(open, false, { immediate: true });
        });
        const opening = !wrap.classList.contains('shown');
        wrap.querySelectorAll(audioDestinationTriggers).forEach(resetAudioDestinationMenu);
        window.uiActionsMenu.toggle(wrap, opening, { immediate: true });
        trigger.setAttribute('aria-expanded', String(wrap.classList.contains('shown')));
        return;
    }

    const destinationItem = e.target.closest('.audio_row__destination_items .ui_actions_menu_item');
    if (destinationItem) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (destinationItem.getAttribute('aria-disabled') !== 'true' && wrap.classList.contains('shown')) destinationItem.onclick?.(e);
        return;
    }

    const action = e.target.closest('[data-audio-action]');
    if (action) {
        e.stopImmediatePropagation();
        const type = action.dataset.audioAction;
        if (action.hidden || !wrap.classList.contains('shown') ||
            (player.dataset.readonly === '1' && ['copy', 'add-group', 'add-playlist', 'download'].includes(type))) {
            e.preventDefault();
            return;
        }
        if (action.matches(audioDestinationTriggers)) {
            e.preventDefault();
            if (activeAudioDestinations.has(action) && (e.pointerType === 'touch' || e.detail === 0)) {
                resetAudioDestinationMenu(action);
                window.uiActionsMenu.syncTopLayer?.();
            } else openAudioDestinationMenu(wrap, action);
            return;
        }
        window.uiActionsMenu.toggle(wrap, false, { immediate: true });
        if (e.detail === 0) trigger.focus({ preventScroll: true });
        if (type === 'download') return;
        e.preventDefault();
        const icon = {
            library: '.buttons > .remove-icon, .buttons > .add-icon',
            'remove-group': '.buttons > .remove-icon-group',
            edit: '.buttons > .edit-icon',
            report: '.buttons > .report-icon'
        }[type];
        if (icon) {
            player.querySelector(icon)?.click();
        } else if (type === 'lyrics') {
            const msg = new CMessageBox({
                title: '',
                body: '',
                buttons: [tr('close')],
                callbacks: [() => {}]
            });
            const body = msg.getNode().find('.ovk-diag-body').nodes[0];
            body.textContent = audioLyrics(player);
            body.style.whiteSpace = 'pre-wrap';
        } else if (type === 'copy') {
            const id = player.dataset.prettyid;
            if (/^-?\d+_\d+$/.test(id || '')) copyToClipboard(`${location.origin}/audio${id}`);
            else makeError(tr('copy_link_to_audio_error_not_selected_track'));
        }
        return;
    }
}, true);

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

function fetchMusicContext(context, entity, page, signal) {
    return vkify.fetchAudioContext(context, entity, page, { signal, actions: true });
}

async function loadQueueActionSources(tracks, context, signal, newPage) {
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
        const pages = newPage ? [newPage] :
            Array.from(new Set(context.playedPages?.map(Number).filter(page => Number.isSafeInteger(page) && page > 0)));
        await gather(pages, page => fetchMusicContext(source.name, source.entity_id ?? 0, page, signal));
    }
    // Ad hoc queues and tracks no longer present on a context page need the single-track lookup.
    await gather(missing(), id => fetchMusicContext('alone_audio', id, 1, signal));
    return sources;
}

function applyQueueActionSource(row, source) {
    const wrap = source?.querySelector('.audio_row__action_menu');
    if (!wrap) return;
    for (const key of ['readonly', 'prettyid', 'genre']) row.dataset[key] = source.dataset[key] || '';
    const buttons = row.querySelector('.audio_row__actions');
    const icons = source.querySelectorAll('.audio_row__actions > .musicIcon');
    const menu = wrap.cloneNode(true);
    menu.classList.remove('shown', 'ui_actions_menu_top', 'ui_actions_menu_top_layer');
    menu.querySelector('.audio_row__action_more')?.setAttribute('aria-expanded', 'false');
    const items = menu.querySelector('.ui_actions_menu');
    items?.removeAttribute('popover');
    items?.removeAttribute('style');
    for (const child of menu.querySelectorAll('.audio_row__destination_items')) child.remove();
    for (const action of menu.querySelectorAll('a.ui_actions_menu_item')) {
        action.classList.remove('mobileonly');
        if (action.matches(audioDestinationTriggers)) action.setAttribute('aria-expanded', 'false');
    }
    if (menu.querySelector('a.ui_actions_menu_item:not([hidden])')) buttons.append(menu);
    buttons.prepend(...Array.from(icons, icon => icon.cloneNode(true)));
    if (buttons.querySelector('.audio_row__action_menu, .musicIcon:not([hidden], .hidden)')) {
        row.querySelector('.audio_row__duration')?.classList.add('hideOnHover');
    }
}

async function renderMusicPopupTracks(container, signal, newPage) {
    const player = window.player;
    const tracks = player?.tracks?.filter(track => Number.isSafeInteger(Number(track?.id)) && Number(track.id) > 0);
    if (!container || !tracks?.length || signal.aborted) return false;
    const context = player.context;
    const currentList = container.querySelector('[data-audio-sort="queue"]');
    const reuse = currentList && queueRenderContexts.get(currentList) === context?.object;
    const existing = new Map();
    if (reuse) {
        for (const row of currentList.querySelectorAll(':scope > .scroll_node > .audioEmbed')) {
            existing.set(Number(row.dataset.realid), row.parentElement);
        }
    } else {
        container.innerHTML = musicLoading;
    }
    const missing = tracks.filter(track => !existing.has(Number(track.id)));
    const sources = await loadQueueActionSources(missing, context, signal, newPage);
    if (signal.aborted || player.context !== context) return false;
    const playlistCover = escapeHtml(audioCoverUrl(context?.object?.cover));
    const html = missing
        .map(track => {
            const performer = escapeHtml(track.performer || tr('track_unknown'));
            const title = escapeHtml(track.name || tr('track_unknown'));
            const keysJson = escapeHtml(JSON.stringify(track.keys || {}));
            const url = escapeHtml(track.url || '');
            const length = Number(track.length) || 0;
            return `
<div class="scroll_node">
<div id="audioEmbed-${Number(track.id)}" data-realid="${Number(track.id)}" data-readonly="1" data-name="${performer} — ${title}" data-audio-cover="${escapeHtml(audioCoverUrl(track.album?.thumb?.photo_135))}" data-genre="Other" data-length="${length}" data-keys='${keysJson}' data-url="${url}" class="audioEmbed ctx_place">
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
                <span class="nobold audio_duration audio_row__duration" data-unformatted="${length}">${formatTime(length)}</span>
                <div class="buttons audio_row__actions audio_acts"></div>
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

    const stage = document.createElement('template');
    stage.innerHTML = `
<div class="audiosContainer audiosPaddingContainer">
<div class="scroll_container" data-audio-sort="queue" data-playlist-cover="${playlistCover}">${html}${loadMoreNode}</div>
</div>`;
    const list = stage.content.querySelector('.scroll_container');
    for (const row of list.querySelectorAll('.audioEmbed')) {
        const id = Number(row.dataset.realid);
        applyQueueActionSource(row, sources.get(id));
        existing.set(id, row.parentElement);
    }
    const ordered = player.tracks.filter(track => existing.has(Number(track?.id)));
    if (reuse) currentList.querySelector(':scope > .loadMore_node')?.remove();
    const target = reuse ? currentList : list;
    let before = target.firstElementChild;
    for (const track of ordered) {
        const node = existing.get(Number(track.id));
        if (node !== before) target.insertBefore(node, before);
        before = node.nextElementSibling;
        queueActionSources.delete(track);
    }
    while (before && !before.classList.contains('loadMore_node')) {
        const next = before.nextElementSibling;
        before.remove();
        before = next;
    }
    if (reuse) {
        const more = list.querySelector('.loadMore_node');
        if (more) currentList.append(more);
    } else {
        queueRenderContexts.set(list, context?.object);
        container.replaceChildren(stage.content);
    }
    return true;
}

async function loadMoreAudio(signal) {
    if (!window.player?.context?.playedPages?.length || !signal || signal.aborted) return;
    const panel = window.musHtml;
    const context = window.player.context;

    const nextPage = Number(Math.max(...window.player.context.playedPages)) + 1;
    const loadMoreBtn = panel?.querySelector('.audiosContainer .loadMore');
    if (!loadMoreBtn || loadMoreBtn.dataset.loading) return;
    loadMoreBtn.dataset.loading = '1';
    loadMoreBtn.disabled = true;
    try {
        const load = async () => {
            await window.player.loadContext(nextPage, true);
            if (window.musHtml !== panel || window.player.context !== context || signal.aborted) return;
            if (await renderMusicPopupTracks(panel.querySelector('.vkifytracksplaceholder'), signal, nextPage)) highlightLayerTrack(panel);
        };
        if (window.LoaderUtils) await LoaderUtils.withAsyncButton(loadMoreBtn, load);
        else await load();
    } catch (e) {
        console.error(e);
    }

    loadMoreBtn.disabled = false;
    delete loadMoreBtn.dataset.loading;
}

const topPlayerAudioPlayers = new WeakSet();

function updateTopPlayer() {
    if (window.player) updatePlayerCovers(window.player);
    document.querySelectorAll(artworkRows).forEach(row => syncRowPlayback(row));
    if (window.musHtml) highlightLayerTrack(window.musHtml);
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
}

function initTopPlayerOnce() {
    const player = window.player;
    if (player && typeof player.__updateFace === 'function' && !player.__vkifyMusicPopupWrappedUpdateFace) {
        player.__vkifyMusicPopupWrappedUpdateFace = true;
        vkify.hook(player, '__updateFace', updateTopPlayer, 'after');
    }
    updateTopPlayer();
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

    vkify.musicPopup.updateTopPlayer = updateTopPlayer;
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
                .filter(item => Number.isSafeInteger(item?.id) && item.id > 0 && !item.deactivated)
                .slice(0, Math.min(items.length, friendsd?.count || items.length))
                .map(item => {
                    return `
<a class="ui_rmenu_item ui_ownblock" href="/audios${item.id}" data-audio-friend="${item.id}">
<img class="ui_ownblock_img" src="${escapeHtml(vkify.getAvatarUrl(item.photo_50))}" alt="">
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
    <button type="submit" class="ui_search_button_search" aria-label="${escapeHtml(tr('audio_search'))}"><svg class="ui_search_glyph" width="24" height="24" aria-hidden="true"><use href="#ui-search-24"/></svg></button>
    <div class="ui_search_input_inner"><input type="search" class="ui_search_field" name="q" required maxlength="59" aria-label="${escapeHtml(tr('search_for_audios'))}" placeholder="${escapeHtml(tr('search_for_audios'))}"></div>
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
    <span class="audio_layer_now_playing">${escapeHtml(window.vkifylang?.currentlyplaying || 'Now playing: ')}</span>
    <strong hidden></strong><a class="audio_layer_source" hidden></a>
    <button type="button" class="audio_layer_clear">${window.vkifylang?.clear_playlist || 'Clear playlist'}</button>
</div>`;
}

function loadMusicPlaylists(placeholder, account, signal, openPlaylist) {
    const list = ce('div', { className: 'list_view scroll_container playlistContainer' });
    const status = ce('div', { className: 'audio_layer_status', 'aria-live': 'polite' });
    const more = ce('button', { type: 'button', className: 'button button_gray audio_layer_more' });
    placeholder.replaceChildren(list, status, more);
    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    let next = `/playlists${account}`;
    let failed = false;
    list.addEventListener('click', event => {
        const link = event.target.closest('a');
        const card = link?.closest('.audio_pl_item');
        if (!card || checkEvent(event) ||
            event.target.closest('.audio_pl__actions_btn:not(.audio_pl__actions_play)')) return;
        const id = /^\/playlist(-?\d+)_(\d+)$/.exec(link.getAttribute('href'));
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        openPlaylist({
            id: Number(id[2]),
            title: card.querySelector('.audio_item__title')?.textContent.trim() || '',
            url: link.getAttribute('href'),
            cover: audioCoverUrl(card.querySelector('.audio_pl__cover img')?.getAttribute('src')),
        });
    }, { signal });
    const { run } = ContentFetcher.bindLoadMore({
        host: placeholder, scroller, signal, trigger: () => more,
        canAutoLoad: () => !failed && !more.hidden && autoLoadInLayer(scroller),
        load: async () => {
            more.hidden = true;
            status.innerHTML = musicLoading;
            try {
                const catalog = await ContentFetcher.request(next, {
                    responseType: 'document', selector: '[data-audio-playlists]', signal, skipRedirectError: true,
                });
                if (signal.aborted) return;
                list.append(...catalog.querySelectorAll('.playlistContainer > .audio_pl_item'));
                const href = catalog.querySelector('.vkify-paginator-loader')?.getAttribute('href');
                const nextPage = href && new URL(href, new URL(next, location.origin));
                next = nextPage?.origin === location.origin && nextPage.pathname === `/playlists${account}`
                    ? nextPage.pathname + nextPage.search : null;
                failed = false;
                more.textContent = tr('show_more');
                more.hidden = !next;
                status.textContent = !list.childElementCount && !next ? tr('no_playlists_thisuser') : '';
            } catch {
                if (signal.aborted) return;
                failed = true;
                status.textContent = tr('error');
                more.textContent = window.vkifylang?.retry || 'Try again';
                more.hidden = false;
            }
        }
    });
    run();
}

function loadMusicTracks(panel, placeholder, account, signal, playlist, onPlay, friend) {
    const uploaded = panel.dataset.audioLayerView === 'uploaded';
    const url = playlist?.url ?? (uploaded ? '/audios/uploaded' : `/audios${friend || account}`);
    const context = { name: playlist ? 'playlist_context' : uploaded ? 'uploaded' : 'entity_audios', entity_id: playlist?.id ?? (friend || account), url };
    if (playlist) Object.assign(context, { title: playlist.title, cover: playlist.cover });
    const list = ce('div', { className: 'scroll_container' });
    if (playlist || !uploaded && !friend) list.dataset.audioSort = url;
    if (playlist) list.classList.add('AudioPlaylistSnippet__list');
    if (playlist) list.dataset.playlistCover = playlist.cover || '';
    const status = ce('div', { className: 'audio_layer_status', 'aria-live': 'polite' });
    const more = ce('button', { type: 'button', className: 'button button_gray audio_layer_more' });
    const container = ce('div', { className: 'audiosContainer audiosPaddingContainer' });
    container.append(list, status, more);
    placeholder.replaceChildren(container);
    const current = () => !signal.aborted && Number(window.openvk?.current_id) === account;
    let page = 0;
    let pagesCount = 0;
    let count = 0;
    let selecting = false;
    let failed = false;
    const load = async () => {
        more.hidden = true;
        status.innerHTML = musicLoading;
        const next = page + 1;
        try {
            const doc = await fetchMusicContext(context.name, context.entity_id, next, signal);
            if (!current()) return;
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
            status.textContent = count ? '' : playlist
                ? window.vkifylang?.empty_playlist_desc || tr('no_audios_thisuser') : tr('no_audios_thisuser');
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
    const scroller = placeholder.closest('.audio_layer_rows_wrap');
    const pagination = ContentFetcher.bindLoadMore({
        host: placeholder, trigger: () => more, load, signal, scroller,
        canAutoLoad: () => !failed && !more.hidden && scroller.contains(more) && autoLoadInLayer(scroller)
    });
    list.addEventListener('click', async event => {
        const button = event.target.closest('.playerButton > .playIcon');
        const row = button?.closest('.audioEmbed');
        if (!row || row.matches('.processed, .withdrawn')) return;
        cancelEvent(event);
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
                const track = {
                    id: Number(item.dataset.realid),
                    performer: item.querySelector('.performer')?.textContent.trim() || '',
                    name: item.querySelector('.info .title')?.textContent.trim() || '',
                    length: Number(item.dataset.length),
                    keys: JSON.parse(item.dataset.keys || '{}'),
                    url: item.dataset.url,
                    available: true,
                };
                queueActionSources.set(track, item.cloneNode(true));
                return track;
            }).filter(track => track.id && track.url);
            if (!tracks.some(track => track.id === id)) throw new Error('Track unavailable');
            player.__resetContext();
            Object.assign(player.context, {
                object: context,
                count, pagesCount, playedPages: Array.from({ length: page }, (_, i) => i + 1),
            });
            context.preserveSelection = true;
            tracks.forEach(track => player.appendTrack(track));
            await player.setTrack(id, null, { preserveContext: true });
            if (Number(player.current_track_id) !== id) throw new Error('Track not selected');
            await player.play();
            if (current()) onPlay();
        } catch (error) {
            if (current()) status.textContent = tr('unable_to_load_queue');
        } finally {
            selecting = false;
        }
    }, { capture: true, signal });
    pagination.run();
}

function autoLoadInLayer(scroller) {
    return scroller.isConnected && localStorage.getItem('ux.auto_scroll') !== '0';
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
    const activeId = Number(window.player.current_track_id);
    const row = panel.querySelector(`.audioEmbed[data-realid="${activeId}"] .audioEntry`);
    for (const previous of panel.querySelectorAll('.audioEntry.nowPlaying')) {
        if (previous !== row) previous.classList.remove('nowPlaying');
    }
    row?.classList.add('nowPlaying');
    panel.querySelectorAll(artworkRows).forEach(row => syncRowPlayback(row));
    return row;
}

async function refreshMusicQueue(panel, signal) {
    if (!await renderMusicPopupTracks(panel.querySelector('.vkifytracksplaceholder'), signal)) return;
    const row = highlightLayerTrack(panel);
    window.player.__updateFace?.();
    window.player.audioPlayer?.onvolumechange?.();
    window.player.audioPlayer?.ontimeupdate?.();
    const scroller = panel.querySelector('.audio_layer_rows_wrap');
    if (row && scroller) {
        scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top -
            (scroller.clientHeight - row.clientHeight) / 2;
    }
    vkify.musicPopup.updateSidebarPlayer?.();
}

function initMusicPopupOnce() {
    const host = ge('headerMusicLinkDiv');
    const account = Number(window.openvk?.current_id);
    const playerTemplate = ge('vkify_audio_layer_player');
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
        if (view === 'queue') {
            updateAudioLayerBottom(panel);
            refreshMusicQueue(panel, controller.signal);
        }
        else {
            updateAudioLayerBottom(panel);
            panel.querySelector('.audio_layer_rows_wrap').scrollTop = 0;
            const placeholder = panel.querySelector('.vkifytracksplaceholder');
            if (view === 'playlists') {
                loadMusicPlaylists(placeholder, account, controller.signal, item => showView(panel, 'playlist', false, item));
            } else {
                loadMusicTracks(panel, placeholder, account, controller.signal, playlist,
                    () => {
                        if (view === 'library' && document.body.classList.contains('mode-2018')) {
                            showView(panel, 'queue', true);
                            return;
                        }
                        controls.classList.add('bigPlayer');
                        controls.hidden = false;
                        updateAudioLayerTabs(panel);
                        highlightLayerTrack(panel);
                        window.player.__updateFace?.();
                        window.player.audioPlayer?.onvolumechange?.();
                        window.player.audioPlayer?.ontimeupdate?.();
                    }, friend);
            }
        }
    };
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
                if (tracks.length && panel.dataset.audioLayerView === 'queue' &&
                    (renderedTracks !== tracks || displayedTrack !== trackId)) {
                    controller.abort();
                    controller = new AbortController();
                    refreshMusicQueue(panel, controller.signal);
                }
                else {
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
            const scroller = panel.querySelector('.audio_layer_rows_wrap');
            ContentFetcher.bindLoadMore({
                host: scroller, scroller, trigger: () => scroller.querySelector('.loadMore'),
                canAutoLoad: () => autoLoadInLayer(scroller), load: () => loadMoreAudio(controller?.signal)
            });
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
                    } else if (!document.body.classList.contains('mode-2018')) hide();
                    else {
                        renderedTracks = window.player.tracks;
                        displayedTrack = window.player.current_track_id;
                        showView(panel, 'library');
                    }
                    return;
                }
                if (event.target.closest('.loadMore')) {
                    event.preventDefault();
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

function bindAudioSliderHintsOnce() {
    if (!vkify.bindOnce('audioSliderHints', bindAudioSliderHintsOnce)) return;

    const seekSelectors = [
        '.bigPlayer .trackPanel .selectableTrack',
        '.audioEntry .subTracks .lengthTrackWrapper .selectableTrack'
    ];
    const volumeSelectors = [
        '.bigPlayer .volumePanelTrack .selectableTrack',
        '.audioEntry .subTracks .volumeTrack .selectableTrack'
    ];
    const seekSelectorStr = seekSelectors.join(', ');
    const volumeSelectorStr = volumeSelectors.join(', ');
    const combinedSelectorStr = `${seekSelectorStr}, ${volumeSelectorStr}`;

    const handleTrackPointer = e => {
        const track = e.target?.closest?.(combinedSelectorStr);
        const player = window.player;
        if (!track || !player?.audioPlayer || (player.isAtAudiosPage?.() && player.current_track_id === 0)) return;
        const seeking = track.matches(seekSelectorStr);
        if (seeking && !player.currentTrack) return;
        if (document.querySelector('.ui-draggable-dragging')) return;
        const rect = track.getBoundingClientRect();
        if (!rect.width) return;
        const offset = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const ratio = offset / rect.width;
        const time = seeking ? Math.round(ratio * (player.currentTrack.length || 0)) : 0;

        if (e.type === 'mousemove' ? (e.buttons & 1) : e.button === 0) {
            if (seeking) {
                player.listen_coef -= 0.5;
                player.audioPlayer.currentTime = time;
            } else {
                player.audioPlayer.volume = ratio;
            }
        }

        let tip = track.querySelector('.audio_player_hint');
        if (!tip) {
            // OpenVK's stock slider rules size direct div children as rails.
            tip = ce('span', { className: 'slider_hint audio_player_hint' });
            tip.setAttribute('aria-hidden', 'true');
            track.append(tip);
        }
        tip.textContent = seeking ? fmtTime(time) : `${Math.round(ratio * 100)}%`;
        tip.style.left = `${offset}px`;
        tip.classList.add('visible');
    };

    const handleMouseout = e => {
        const track = e.target?.closest?.(combinedSelectorStr);
        if (!track || track.contains(e.relatedTarget)) return;
        track.querySelector('.audio_player_hint')?.classList.remove('visible');
    };

    ['mousemove', 'click', 'mouseup'].forEach(evt => {
        document.addEventListener(evt, handleTrackPointer, true);
    });
    document.addEventListener('mouseout', handleMouseout, true);
}

async function init() {
    patchPlayerFaviconOnce();
    initTopPlayerOnce();
    bindAudioSliderHintsOnce();
    bindAudioSorter();
    initMusicPopupOnce();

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
