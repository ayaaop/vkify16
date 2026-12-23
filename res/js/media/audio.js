// ovk-equiv: Web/static/js/al_music.js (track actions, row menus, playlist CRUD & page controls)
(function () {
'use strict';

const vkify = window.vkify = window.vkify || {};

function getCsrf() {
    if (typeof vkify.getCsrf === 'function') return vkify.getCsrf();
    return document.querySelector('meta[name="csrf"]')?.getAttribute('value') || '';
}

async function postJson(url, fields = {}) {
    const body = fields instanceof FormData ? fields : new FormData();
    if (!(fields instanceof FormData)) {
        for (const [key, value] of Object.entries(fields)) {
            if (value !== undefined && value !== null) body.set(key, String(value));
        }
    }
    if (!body.has('hash')) {
        const csrf = getCsrf();
        if (csrf) body.set('hash', csrf);
    }
    if (window.ContentFetcher?.request) {
        return ContentFetcher.request(url, {
            method: 'POST',
            body,
            responseType: 'json',
            ajaxQuery: false,
            skipRedirectError: true,
        });
    }
    const response = await fetch(url, { method: 'POST', body, credentials: 'same-origin' });
    const data = await response.json().catch(() => null);
    if (!response.ok && !data) throw new Error(`HTTP ${response.status}`);
    return data;
}

function showFastError(message) {
    if (typeof window.fastError === 'function') window.fastError(message);
    else if (typeof window.makeError === 'function') window.makeError(message);
    else if (typeof window.NewNotification === 'function') window.NewNotification(tr('error'), message, null);
}

// =============================================================================
// Track editing & deletion
// =============================================================================

function applyAudioEdit(row, data, info) {
    const lyrics = info.lyrics_unformatted ? data.lyrics : '';
    const explicit = Number(info.explicit);
    const edit = row.querySelector('.musicIcon.edit-icon');
    if (edit) {
        Object.assign(edit.dataset, {
            performer: data.performer,
            title: data.name,
            lyrics,
            explicit,
            searchable: Number(!info.unlisted),
            albumId: data.album_id,
        });
    }
    row.dataset.genre = info.genre;
    row.dataset.name = `${data.performer} \u2014 ${data.name}`;
    const performer = row.querySelector('.performer');
    if (performer) {
        performer.replaceChildren();
        data.performer.split(', ').forEach((artist, index) => {
            if (index) performer.append(', ');
            performer.append(ce('a', {
                draggable: false,
                href: `/search?section=audios&order=listens&only_performers=on&q=${encodeURIComponent(artist)}`,
                textContent: artist,
            }));
        });
    }
    const title = row.querySelector('.title');
    if (title) {
        title.textContent = data.name;
        title.classList.toggle('withLyrics', Boolean(lyrics));
    }
    const lyricsAction = row.querySelector('[data-audio-action="lyrics"]');
    if (lyricsAction) lyricsAction.hidden = !lyrics;
    let lyricsNode = row.querySelector('.lyrics');
    if (!lyrics) {
        lyricsNode?.remove();
    } else {
        if (!lyricsNode) row.append(lyricsNode = ce('div', { className: 'lyrics' }));
        lyricsNode.replaceChildren();
        lyrics.split('\n').forEach((line, index) => {
            if (index) lyricsNode.append(ce('br'));
            lyricsNode.append(line);
        });
    }
    const media = row.querySelector('.mediaInfo');
    const mark = media?.querySelector('.explicitMark');
    if (!explicit) mark?.remove();
    else if (!mark) media?.insertAdjacentHTML('beforeend', '<svg class="explicitMark" width="11" height="11" aria-hidden="true"><use href="#audio-explicit-11"/></svg>');
    vkify.musicPopup?.refreshArtwork?.();
}

async function openAudioEditDialog(edit) {
    const row = edit.closest('.audioEmbed');
    const id = Number(row?.dataset.realid);
    if (!Number.isSafeInteger(id) || id <= 0 || !vkify.isLoggedIn?.()) return;

    const page = window.cur;
    try {
        await stManager.add('css/settings/settings.css');
    } catch (error) {
        vkify.warn?.(error);
        if (edit.isConnected && window.cur === page) NewNotification(tr('error'), error.message, null);
        return;
    }
    if (!edit.isConnected || window.cur !== page) return;

    const field = (fieldId, label, control) => `<div class="form_field">
        ${fieldId ? `<label class="form_label" for="${fieldId}">${escapeHtml(label)}:</label>` : '<div class="form_label" aria-hidden="true"></div>'}
        <div class="form_data">${control}</div>
    </div>`;
    const checkbox = (name, label) => field(null, null, `<label class="checkbox">
        <input type="checkbox" name="${name}">
        <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
        <span>${escapeHtml(tr(label))}</span>
    </label>`);

    const msg = new CMessageBox({
        title: tr('edit_audio'),
        unique_name: 'audio_edit_box',
        body: `<form id="audio_edit" class="form_group label_end">
            ${field('audio_performer_edit', tr('performer'), '<input id="audio_performer_edit" class="text dark" name="performer" type="text" maxlength="256" required>')}
            ${field('audio_title_edit', tr('title'), '<input id="audio_title_edit" class="text dark" name="name" type="text" maxlength="256" required>')}
            <div class="clear_fix"><a id="audio_extra_link" href="#" class="fl_r" aria-controls="audio_extra_edit">${tr('show_more')}</a></div>
            <div id="audio_extra_edit" tabindex="-1" hidden>
                ${field('audio_genre_edit', tr('genre'), '<select id="audio_genre_edit" name="genre" data-vkify-dropdown></select>')}
                ${checkbox('unlisted', 'audios_unlisted')}
                ${field('audio_album_edit', tr('album'), '<select id="audio_album_edit" name="album_id" data-vkify-dropdown disabled></select><div class="audio_edit_album_status" role="status"></div>')}
                ${field('audio_lyrics_edit', tr('lyrics'), '<textarea id="audio_lyrics_edit" class="text dark" name="lyrics" maxlength="5000"></textarea>')}
                ${checkbox('explicit', 'audios_explicit')}
            </div>
            <div class="audio_edit_status" role="alert" hidden></div>
            <footer class="audio_button_save_wrap clear_fix">
                <button type="button" class="audio_edit_delete button button_light fl_l">${tr('fully_delete_audio')}</button>
                <button id="audio_save_btn" class="button fl_r" type="submit">${tr('save')}</button>
            </footer>
        </form>`,
    });
    const node = msg.getNode()?.first();
    if (!node) return;
    node.classList.add('audio_edit_layer');

    const form = node.querySelector('#audio_edit');
    const fields = form.elements;
    const save = form.querySelector('#audio_save_btn');
    const remove = form.querySelector('.audio_edit_delete');
    const status = form.querySelector('.audio_edit_status');
    const album = fields.album_id;
    const currentAlbum = edit.dataset.albumId || '0';
    const currentGenre = row.dataset.genre || 'undefined';

    fields.performer.value = edit.dataset.performer || '';
    fields.name.value = edit.dataset.title || '';
    fields.lyrics.value = edit.dataset.lyrics || '';
    fields.explicit.checked = edit.dataset.explicit === '1';
    fields.unlisted.checked = edit.dataset.searchable === '0';
    for (const genre of new Set([...(window.openvk?.audio_genres || []), currentGenre])) {
        fields.genre.add(new Option(genre, genre, false, genre === currentGenre));
    }
    album.add(new Option(tr('none'), '0'));
    if (currentAlbum !== '0') album.add(new Option(currentAlbum, currentAlbum, false, true));

    async function loadAlbums() {
        const albumStatus = form.querySelector('.audio_edit_album_status');
        try {
            const result = await window.OVKAPI.call('audio.getAlbums', { count: 100, owner_id: edit.dataset.ownerId });
            if (!Array.isArray(result?.items)) throw new Error();
            if (!node.isConnected) return;
            for (const item of result.items) {
                const value = String(item.id);
                if (value === currentAlbum) album.options[album.selectedIndex].text = item.title;
                else album.add(new Option(item.title, value));
            }
            album.disabled = false;
        } catch {
            albumStatus.textContent = `${tr('album')}: ${tr('error')}`;
        }
    }
    loadAlbums();

    let confirmation;
    const close = () => {
        if (confirmation?.getNode().first()?.isConnected) confirmation.close();
        if (node.isConnected) msg.close();
    };
    window.cur?.destroy?.push(close);

    const more = form.querySelector('#audio_extra_link');
    const extra = form.querySelector('#audio_extra_edit');
    more.addEventListener('click', (event) => {
        event.preventDefault();
        more.hidden = true;
        extra.hidden = false;
        extra.focus({ preventScroll: true });
    });
    form.addEventListener('keydown', (event) => {
        if (event.target.matches('input[type="text"]:not(.selector_input)') && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    async function submit(action, data = {}) {
        if (save.disabled || !node.isConnected) return;
        save.disabled = status.hidden = true;
        remove.disabled = true;
        try {
            const params = new URLSearchParams();
            for (const [key, value] of Object.entries(data)) {
                if (value !== undefined && value !== null) params.set(key, String(value));
            }
            params.set('hash', getCsrf());
            const response = await fetch(`/audio${id}/action?act=${action}`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: params.toString(),
            });
            const json = await response.json().catch(() => null);
            if (!response.ok || !json?.success || (action === 'edit' && !json.new_info)) {
                throw new Error(json?.flash?.message || tr('error'));
            }
            const rows = document.querySelectorAll(`.audioEmbed[data-realid="${id}"]`);
            for (const item of rows) {
                if (action === 'delete') (item.closest('[data-audio-sort="queue"] > .scroll_node') || item).remove();
                else applyAudioEdit(item, data, json.new_info);
            }
            if (action === 'delete') {
                await window.player?.removeTrack?.(id);
            } else {
                window.player?.updateTrack?.(id, {
                    performer: data.performer,
                    name: data.name,
                    genre: json.new_info.genre,
                    explicit: Boolean(json.new_info.explicit),
                });
            }
            close();
        } catch (error) {
            status.textContent = error.message || tr('error');
            status.hidden = false;
        } finally {
            save.disabled = false;
            remove.disabled = false;
        }
    }

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit('edit', {
            performer: fields.performer.value,
            name: fields.name.value,
            genre: fields.genre.value,
            album_id: album.value,
            lyrics: fields.lyrics.value,
            explicit: Number(fields.explicit.checked),
            unlisted: Number(fields.unlisted.checked),
        });
    });
    remove.addEventListener('click', (event) => {
        event.preventDefault();
        if (save.disabled) return;
        confirmation = new CMessageBox({
            title: tr('confirm'),
            body: tr('confirm_deleting_audio'),
            buttons: [tr('yes'), tr('no')],
            callbacks: [() => submit('delete'), Function.noop],
        });
    });
}

// =============================================================================
// Track library / group / report / lyrics / status actions
// =============================================================================

function syncLibraryIcons(id, added) {
    for (const row of document.querySelectorAll(`.audioEmbed[data-realid="${id}"]`)) {
        const icon = row.querySelector('.buttons > .remove-icon, .buttons > .add-icon');
        if (icon) {
            icon.classList.toggle('remove-icon', added);
            icon.classList.toggle('add-icon', !added);
            icon.classList.remove('lagged');
            icon.dataset.title = tr(added ? 'remove' : 'add');
        }
        if (!added && row.classList.contains('withdrawn')) {
            row.remove();
        }
    }
}

async function toggleLibraryTrack(icon, add) {
    const id = Number(icon.dataset.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    icon.classList.add('lagged');
    try {
        const json = await postJson(`/audio${id}/action?act=${add ? 'add' : 'remove'}`);
        if (json?.success) {
            syncLibraryIcons(id, add);
        } else {
            icon.classList.remove('lagged');
            showFastError(json?.flash?.message || tr('error'));
        }
    } catch (error) {
        icon.classList.remove('lagged');
        showFastError(error.message || tr('error'));
    }
}

async function removeTrackFromGroup(icon) {
    const id = Number(icon.dataset.id);
    const club = icon.dataset.club;
    if (!Number.isSafeInteger(id) || id <= 0 || !club) return;
    icon.classList.add('lagged');
    try {
        const json = await postJson(`/audio${id}/action?act=remove_club`, { club });
        if (json?.success) {
            icon.closest('.audioEmbed')?.remove();
        } else {
            icon.classList.remove('lagged');
            showFastError(json?.flash?.message || tr('error'));
        }
    } catch (error) {
        icon.classList.remove('lagged');
        showFastError(error.message || tr('error'));
    }
}

function bindTrackRowActionsOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioTrackRowActions', bindTrackRowActionsOnce)) return;

    document.addEventListener('click', (event) => {
        if (!(event.target instanceof Element)) return;

        const edit = event.target.closest('.musicIcon.edit-icon');
        if (edit) {
            openAudioEditDialog(edit);
            return;
        }

        const lyricsTitle = event.target.closest('.audioEmbed .title.withLyrics');
        if (lyricsTitle) {
            lyricsTitle.closest('.audioEmbed')?.querySelector('.lyrics')?.classList.toggle('showed');
            return;
        }

        const removeIcon = event.target.closest('.musicIcon.remove-icon');
        if (removeIcon) {
            event.stopImmediatePropagation();
            if (event.detail > 1 || event.altKey) {
                removeIcon.closest('.audioEmbed')?.querySelector('.add-icon-group')?.click();
                return;
            }
            toggleLibraryTrack(removeIcon, false);
            return;
        }

        const removeGroup = event.target.closest('.musicIcon.remove-icon-group');
        if (removeGroup) {
            event.stopImmediatePropagation();
            removeTrackFromGroup(removeGroup);
            return;
        }

        const addGroup = event.target.closest('.musicIcon.add-icon-group');
        if (addGroup) {
            const menu = addGroup.closest('.audioEmbed')?.querySelector('.audio_row__action_menu');
            const action = menu?.querySelector('[data-audio-action="add-group"]');
            if (action) {
                if (!menu.classList.contains('shown')) menu.querySelector('.audio_row__action_more')?.click();
                if (action.getAttribute('aria-expanded') !== 'true') action.click();
            } else {
                window.__showAudioAddDialog?.(Number(addGroup.dataset.id));
            }
            return;
        }

        const addIcon = event.target.closest('.musicIcon.add-icon');
        if (addIcon) {
            if (event.detail > 1 || event.altKey) {
                addIcon.closest('.audioEmbed')?.querySelector('.add-icon-group')?.click();
                return;
            }
            toggleLibraryTrack(addIcon, true);
            return;
        }

        const reportIcon = event.target.closest('.musicIcon.report-icon');
        if (reportIcon) {
            const id = reportIcon.dataset.id;
            MessageBox(tr('report_question'), `
                ${tr('going_to_report_audio')}
                <br/>${tr('report_question_text')}
                <br/><br/><b> ${tr('report_reason')}</b>: <input type='text' id='uReportMsgInput' placeholder='${tr('reason')}' />`,
            [tr('confirm_m'), tr('cancel')], [async () => {
                const reason = document.querySelector('#uReportMsgInput')?.value || '';
                try {
                    const response = await fetch(`/report/${id}?reason=${encodeURIComponent(reason)}&type=audio`, { credentials: 'same-origin' });
                    const text = await response.text();
                    if (text.indexOf('reason') === -1) {
                        MessageBox(tr('error'), tr('error_sending_report'), ['OK'], [Function.noop]);
                    } else {
                        MessageBox(tr('action_successfully'), tr('will_be_watched'), ['OK'], [Function.noop]);
                    }
                } catch {
                    MessageBox(tr('error'), tr('error_sending_report'), ['OK'], [Function.noop]);
                }
            }, Function.noop]);
            return;
        }

        const processedBtn = event.target.closest('.audioEmbed.processed .playerButton');
        if (processedBtn) {
            new CMessageBox({
                title: tr('error'),
                body: tr('audio_embed_processing'),
                unique_name: 'processing_notify',
                buttons: [tr('audio_embed_processing_bait'), tr('ok')],
                callbacks: [() => {
                    const row = processedBtn.closest('.audioEmbed');
                    row?.classList.remove('processed');
                    row?.querySelector('.playIcon')?.click();
                }, Function.noop],
            });
            return;
        }

        const withdrawn = event.target.closest('.audioEmbed.withdrawn');
        if (withdrawn && !event.target.closest('.musicIcon, .audio_row__action_menu')) {
            new CMessageBox({
                title: tr('error'),
                body: tr('audio_embed_withdrawn'),
                unique_name: 'withdrawn_notify',
                buttons: [tr('ok')],
                callbacks: [Function.noop],
            });
        }
    });
}

// =============================================================================
// Row action menu & inline destination submenus (add to playlist / group)
// =============================================================================

function audioLyrics(row) {
    const edit = row.querySelector('.edit-icon');
    if (edit) return edit.dataset.lyrics || '';
    const lyrics = row.querySelector('.lyrics')?.cloneNode(true);
    if (!lyrics) return '';
    lyrics.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    return lyrics.textContent || '';
}

function openAudioDestinationPicker(id, destination) {
    if (!Number.isSafeInteger(id) || id <= 0 || !vkify.isLoggedIn?.()) return;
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
        try {
            const response = await postJson(`/audio${id}/action?act=add_to_${playlist ? 'playlist' : 'club'}`, {
                [field]: ids.join(','),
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

function hideAudioDestinationMenu(trigger) {
    const list = activeAudioDestinations.get(trigger);
    if (list) list.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
}

function openAudioDestinationMenu(wrap, trigger) {
    const row = wrap.closest('.audioEmbed');
    const id = Number(row?.dataset.realid);
    if (!wrap.classList.contains('shown') || !Number.isSafeInteger(id) || id <= 0 ||
        row.matches('.withdrawn, [data-readonly="1"]') || trigger.hidden || !vkify.isLoggedIn?.()) return;

    const existing = activeAudioDestinations.get(trigger);
    if (existing?.isConnected) {
        existing.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        window.uiActionsMenu?.syncTopLayer?.();
        return;
    }
    if (existing) activeAudioDestinations.delete(trigger);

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
    const isAttached = () => list.isConnected;

    function item(label, onClick) {
        const button = ce('a', {
            className: 'ui_actions_menu_item audio_row__action_playlist',
            textContent: label,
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
        const action = remove ? 'remove_club' : `add_to_${destination}`;
        const response = await postJson(`/audio${id}/action?act=${action}`, {
            [remove ? 'club' : field]: entry.key,
        });
        if (!response?.success || (!remove && typeof response.detailed?.[entry.key] !== 'boolean')) {
            throw new Error(response?.flash?.message || tr(response?.success ? 'access_denied' : 'error'));
        }
        return true;
    }

    async function hasAudio(entry) {
        const pageCount = 100;
        for (let pageOffset = 0; isAttached(); pageOffset += pageCount) {
            const result = await OVKAPI.call('audio.get', {
                ...(playlist ? { album_id: entry.id } : { owner_id: -entry.id }),
                offset: pageOffset,
                count: pageCount,
                need_user: 0,
            });
            if (!Array.isArray(result?.items)) throw new Error(tr('error'));
            if (result.items.some(track => Number(track?.global_id) === id)) return true;
            if (!result.items.length || (playlist && result.items.length < pageCount)) return false;
        }
        return false;
    }

    function markAdded(button, added) {
        button.classList.toggle('audio_row__more_playlist_added', added);
        button.setAttribute('aria-pressed', String(added));
        button.title = added ? tr(playlist ? 'remove_from_playlist' : 'c_remove_from_group') : '';
    }

    async function load() {
        if (loading) return;
        loading = true;
        const restoreFocus = tail.contains(document.activeElement);
        const progress = ce('div', { className: 'audio_row__destination_loading', role: 'status' });
        tail.replaceChildren(progress);
        let nextFocus;
        window.LoaderUtils?.show(progress, { size: 'small' });
        window.uiActionsMenu?.syncTopLayer?.();
        try {
            while (pending.length <= limit && !exhausted) {
                const response = await (playlist
                    ? OVKAPI.call('audio.searchAlbums', { query: '', from_me: 1, offset, limit: limit + 1 })
                    : OVKAPI.call('groups.get', { filter: 'admin', offset, count: limit + 1 }));
                if (!isAttached()) return;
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
            if (!isAttached()) return;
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
            if (isAttached()) {
                nextFocus = item(window.vkifylang?.retry || 'Try again', load);
                tail.replaceChildren(nextFocus);
            }
        } finally {
            loading = false;
            window.uiActionsMenu?.syncTopLayer?.();
            if (restoreFocus && isAttached() && wrap.classList.contains('shown') && !list.hidden &&
                document.activeElement === document.body) {
                (nextFocus || trigger).focus();
            }
        }
    }

    load();
}

function bindRowActionMenusOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioRowActionMenus', bindRowActionMenusOnce)) return;

    window.addEventListener('keydown', (event) => {
        if (event.key !== ' ' || !event.target.matches?.('.audio_row__more_actions a[role="button"]')) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) event.target.click();
    }, true);

    // Handle manual actions before uiActionsMenu's document capture auto-close.
    window.addEventListener('click', (event) => {
        if (!(event.target instanceof Element) || !window.uiActionsMenu) return;
        const wrap = event.target.closest('.audio_row__action_menu');
        if (!wrap) return;
        const row = wrap.closest('.audioEmbed');
        const trigger = wrap.querySelector('.audio_row__action_more');

        if (trigger?.contains(event.target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            const library = wrap.querySelector('[data-audio-action="library"]');
            const libraryIcon = row.querySelector('.buttons > .remove-icon, .buttons > .add-icon');
            if (library) {
                library.hidden = !libraryIcon;
                if (libraryIcon) library.textContent = tr(libraryIcon.classList.contains('remove-icon') ? 'remove' : 'add');
            }
            const removeGroup = wrap.querySelector('[data-audio-action="remove-group"]');
            if (removeGroup) removeGroup.hidden = !row.querySelector('.buttons > .remove-icon-group');
            const lyrics = wrap.querySelector('[data-audio-action="lyrics"]');
            if (lyrics) lyrics.hidden = !audioLyrics(row);
            document.querySelectorAll('.ui_actions_menu_wrap.shown').forEach(open => {
                if (open !== wrap) window.uiActionsMenu.toggle(open, false, { immediate: true });
            });
            const opening = !wrap.classList.contains('shown');
            wrap.querySelectorAll(audioDestinationTriggers).forEach(hideAudioDestinationMenu);
            window.uiActionsMenu.toggle(wrap, opening, { immediate: true });
            trigger.setAttribute('aria-expanded', String(wrap.classList.contains('shown')));
            return;
        }

        const destinationItem = event.target.closest('.audio_row__destination_items .ui_actions_menu_item');
        if (destinationItem) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (destinationItem.getAttribute('aria-disabled') !== 'true' && wrap.classList.contains('shown')) {
                destinationItem.onclick?.(event);
            }
            return;
        }

        const action = event.target.closest('[data-audio-action]');
        if (!action) return;
        event.stopImmediatePropagation();
        const type = action.dataset.audioAction;
        if (action.hidden || !wrap.classList.contains('shown') ||
            (row.dataset.readonly === '1' && ['copy', 'add-group', 'add-playlist', 'download'].includes(type))) {
            event.preventDefault();
            return;
        }
        if (action.matches(audioDestinationTriggers)) {
            event.preventDefault();
            if (action.getAttribute('aria-expanded') === 'true') {
                hideAudioDestinationMenu(action);
                window.uiActionsMenu.syncTopLayer?.();
            } else {
                openAudioDestinationMenu(wrap, action);
            }
            return;
        }
        window.uiActionsMenu.toggle(wrap, false, { immediate: true });
        if (event.detail === 0) trigger.focus({ preventScroll: true });
        if (type === 'download') return;
        event.preventDefault();

        const iconSelector = {
            library: '.buttons > .remove-icon, .buttons > .add-icon',
            'remove-group': '.buttons > .remove-icon-group',
            edit: '.buttons > .edit-icon',
            report: '.buttons > .report-icon',
        }[type];
        if (iconSelector) {
            row.querySelector(iconSelector)?.click();
        } else if (type === 'lyrics') {
            const msg = new CMessageBox({
                title: '',
                body: '',
                buttons: [tr('close')],
                callbacks: [() => {}],
            });
            const body = msg.getNode().find('.ovk-diag-body').nodes[0];
            body.textContent = audioLyrics(row);
            body.style.whiteSpace = 'pre-wrap';
        } else if (type === 'copy') {
            const prettyId = row.dataset.prettyid;
            if (/^-?\d+_\d+$/.test(prettyId || '')) copyToClipboard(`${location.origin}/audio${prettyId}`);
            else makeError(tr('copy_link_to_audio_error_not_selected_track'));
        }
    }, true);
}

// =============================================================================
// Playlist bookmarking, CRUD modals, comments, and Playlist.latte controls
// =============================================================================

function updatePlaylistBookmarkButton(el, wasUnbookmark) {
    const isBookmarked = !wasUnbookmark;
    el.setAttribute('id', isBookmarked ? 'unbookmarkPlaylist' : 'bookmarkPlaylist');

    if (el.classList.contains('ActionButton--add')) {
        el.classList.toggle('ActionButton--add--added', isBookmarked);
        const textSpan = el.querySelector('.ActionButton--add__text');
        if (textSpan) textSpan.textContent = isBookmarked ? tr('unbookmark') : tr('bookmark');
        else el.textContent = isBookmarked ? tr('unbookmark') : tr('bookmark');
        return;
    }

    const label = el.querySelector('.action_label');
    if (label) {
        label.textContent = isBookmarked ? tr('unbookmark') : tr('bookmark');
        el.classList.toggle('post_add', !isBookmarked);
        el.classList.toggle('post_remove', isBookmarked);
        return;
    }

    if (el.classList.contains('audio_pl__actions_add') || el.classList.contains('audio_pl__actions_remove')) {
        el.classList.toggle('audio_pl__actions_add', !isBookmarked);
        el.classList.toggle('audio_pl__actions_remove', isBookmarked);
        return;
    }

    el.textContent = isBookmarked ? tr('unbookmark') : tr('bookmark');
}

function isCurrentPlaylistContext() {
    const player = window.player;
    const ctx = player?.context?.object;
    const pageCtx = window.__current_page_audio_context;
    if (!ctx || !pageCtx || pageCtx.name !== 'playlist_context') return false;
    return (ctx.name === 'playlist_context' && Number(ctx.entity_id) === Number(pageCtx.entity_id)) ||
        ctx.url === location.pathname ||
        ctx.url === location.pathname + location.search;
}

function updatePlaylistCoverState() {
    const covers = document.querySelector('.AudioPlaylistSnippet__covers');
    if (!covers) return;
    const playing = typeof window.player?.isPlaying === 'function'
        ? window.player.isPlaying()
        : Boolean(window.player?.audioPlayer && !window.player.audioPlayer.paused);
    covers.classList.toggle('AudioPlaylistSnippet__covers--playing', isCurrentPlaylistContext() && playing);
}

function serializePlaylistForm(form) {
    if (typeof window.serializeForm === 'function') return window.serializeForm(form);
    return new FormData(form);
}

async function openPlaylistFormModal({ url, title, errorMsg, saveButtonSelector, successUrl }) {
    try {
        const doc = await window.ContentFetcher.fetchPageContent(url, null, { showLoader: true });
        const editBox = doc.querySelector('.audio_pl_edit_box');
        if (!editBox) throw new Error('Edit box not found');

        const styleOwner = Symbol('playlist-editor');
        await stManager.add({ url: 'css/media/playlist_edit.css', owner: styleOwner });

        const modal = new CMessageBox({
            title,
            body: `<div class="PE_wrapper">${editBox.outerHTML}</div>`,
            buttons: [],
            close_on_buttons: false,
            warn_on_exit: true,
        });
        modal.getNode().addClass('ovk-msg-sheet');

        setTimeout(() => {
            const node = modal.getNode().nodes[0];
            const form = node?.querySelector('.PE_playlistEditPage');
            if (!form) return;

            modal.getNode().attr('style', 'width: 560px;');
            modal.getNode().find('.ovk-diag-body').attr('style', 'padding: 0 !important;');
            vkify.musicPopup?.refreshArtwork?.();

            const saveBtn = node.querySelector(saveButtonSelector);
            saveBtn?.addEventListener('click', async (event) => {
                event.preventDefault();
                event.stopPropagation();

                LoaderUtils.showInButton(saveBtn);
                const ids = Array.from(node.querySelectorAll('.PE_audios .vertical-attachment'), el => el.dataset.id);
                const fd = serializePlaylistForm(form);
                fd.set('hash', getCsrf());
                fd.set('ajax', '1');
                fd.set('audios', ids.join(','));

                try {
                    const result = await ContentFetcher.postForm(url, fd, {
                        responseType: 'json',
                        csrf: false,
                        throwOnError: false,
                    });
                    if (result?.success) {
                        modal.close();
                        window.router.route(successUrl ?? result.redirect);
                    } else {
                        makeError(result?.flash?.message || errorMsg);
                    }
                } catch (err) {
                    console.error(errorMsg, err);
                    NewNotification(tr('error'), errorMsg, null);
                } finally {
                    LoaderUtils.restoreButton(saveBtn);
                }
            }, true);

            const originalClose = modal.close;
            modal.close = function (...args) {
                stManager.release(styleOwner);
                originalClose.apply(this, args);
            };

            node.querySelector('#ape_pl_name')?.focus();
        }, 50);

        return modal;
    } catch (err) {
        console.error('Failed to load playlist modal:', err);
        NewNotification(tr('error'), 'Failed to load playlist form', null);
    }
    return false;
}

window.showEditPlaylistModal = (playlistId, e) => {
    e?.preventDefault();
    e?.stopPropagation();
    openPlaylistFormModal({
        url: `/playlist${playlistId}/edit`,
        title: tr('edit_playlist') || 'Edit playlist',
        saveButtonSelector: '#playlist_edit',
        errorMsg: 'Failed to save playlist',
        successUrl: location.pathname + location.search,
    });
    return false;
};

window.showNewPlaylistModal = (e, gid = null) => {
    e?.preventDefault();
    e?.stopPropagation();
    openPlaylistFormModal({
        url: `/audios/newPlaylist${gid ? `?gid=${gid}` : ''}`,
        title: tr('new_playlist') || 'New playlist',
        saveButtonSelector: '#playlist_create',
        errorMsg: 'Failed to create playlist',
    });
    return false;
};

// Playlist comments load on demand into a dialog; the page itself only
// renders them for ?act=comments, which doubles as the fetch source.
window.openPlaylistComments = async (playlistPrettyId) => {
    const existing = window.messagebox_stack?.find(box => box.unique_name === 'playlist_comments');
    if (existing) {
        if (existing.hidden) existing.reveal();
        return existing;
    }

    const modal = new CMessageBox({
        title: tr('comments'),
        body: '<div class="playlist_comments_mount"></div>',
        unique_name: 'playlist_comments',
    });
    const node = modal.getNode().nodes[0];
    node.classList.add('playlist_comments', 'ovk-msg-sheet');
    // ajax_posting() reaches into msg._viewer after a comment is posted.
    modal._viewer = { _removeCacheForCurrentEntry: Function.noop };

    const mount = node.querySelector('.playlist_comments_mount');
    const commentsPath = `/playlist${playlistPrettyId}`;
    const load = async (url) => {
        LoaderUtils.show(mount);
        try {
            const fragment = await ContentFetcher.fetchPageContent(url, '.AudioPlaylistSnippet__comments');
            mount.innerHTML = fragment.innerHTML;
            try { bsdnHydrate(); } catch {}
        } catch (err) {
            vkify.warn?.(err);
            NewNotification(tr('error'), tr('error_occured'), null);
            mount.textContent = '';
        } finally {
            LoaderUtils.hide(mount);
        }
    };

    node.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[href]');
        if (!link || !mount.contains(link) || link.closest('.vkify-paginator')) return;
        const url = new URL(link.href, location.origin);
        if (link.classList.contains('sort_link')) {
            event.preventDefault();
            event.stopPropagation();
            load(`${url.pathname}${url.search}`);
            return;
        }
        if (url.pathname !== commentsPath) return;
        event.preventDefault();
        event.stopPropagation();
        if (url.hash) node.querySelector(url.hash)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    load(`${commentsPath}?act=comments`);
    return modal;
};

function updatePlaylistEmptyState() {
    for (const container of document.querySelectorAll('.PE_audios')) {
        const emptyPlaceholder = container.nextElementSibling;
        if (!emptyPlaceholder?.classList?.contains('ape_audios_empty_list')) continue;
        const hasTracks = container.querySelectorAll('.vertical-attachment').length > 0;
        container.style.display = hasTracks ? 'block' : 'none';
        emptyPlaceholder.style.display = hasTracks ? 'none' : 'flex';
    }
}

function bindPlaylistActionsOnce() {
    if (vkify.bindOnce && !vkify.bindOnce('audioPlaylistActions', bindPlaylistActionsOnce)) return;

    document.addEventListener('click', async (event) => {
        if (!(event.target instanceof Element)) return;

        const bookmarkBtn = event.target.closest('#bookmarkPlaylist, #unbookmarkPlaylist');
        if (bookmarkBtn) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const wasUnbookmark = bookmarkBtn.id === 'unbookmarkPlaylist';
            bookmarkBtn.classList.add('lagged');
            try {
                const response = await postJson(`/playlist${bookmarkBtn.dataset.id}/action?act=${wasUnbookmark ? 'unbookmark' : 'bookmark'}`);
                if (response?.success) {
                    updatePlaylistBookmarkButton(bookmarkBtn, wasUnbookmark);
                } else {
                    showFastError(response?.flash?.message || tr('error'));
                }
            } catch (err) {
                console.error(err);
            } finally {
                bookmarkBtn.classList.remove('lagged');
            }
            return;
        }

        const deleteBtn = event.target.closest('#_deletePlaylist');
        if (deleteBtn) {
            const id = deleteBtn.dataset.id;
            MessageBox(tr('warning'), tr('sure_delete_playlist'), [tr('yes'), tr('no')], [async () => {
                deleteBtn.classList.add('lagged');
                try {
                    const response = await postJson(`/playlist${id}/action?act=delete`);
                    if (response?.success) {
                        window.router.route(`/playlists${response.id}`);
                    } else {
                        showFastError(response?.flash?.message || tr('error'));
                    }
                } catch (err) {
                    showFastError(err.message || tr('error'));
                } finally {
                    deleteBtn.classList.remove('lagged');
                }
            }, Function.noop]);
            return;
        }

        const savePageBtn = event.target.closest('.PE_end #playlist_create, .PE_end #playlist_edit');
        if (savePageBtn) {
            const form = savePageBtn.closest('.PE_playlistEditPage');
            if (!form || savePageBtn.disabled) return;
            const data = serializePlaylistForm(form);
            data.set('ajax', '1');
            data.set('audios', Array.from(form.querySelectorAll('.PE_audios .vertical-attachment'), row => row.dataset.id).join(','));
            savePageBtn.disabled = true;
            try {
                const result = await ContentFetcher.postForm(location.href, data, { responseType: 'json' });
                if (result?.success && result.redirect) window.router.route(result.redirect);
                else makeError(result?.flash?.message || tr('error'));
            } catch {
                makeError(tr('error'));
            } finally {
                savePageBtn.disabled = false;
            }
            return;
        }

        if (event.target.closest('.AudioPlaylistSnippet__play')) {
            if (isCurrentPlaylistContext() && window.player?.currentTrack) {
                await window.player.play();
            } else {
                const firstRow = document.querySelector('.audiosContainer .audioEmbed:not(.processed, .withdrawn)');
                const firstPlayBtn = firstRow?.querySelector('.playerButton .playIcon');
                if (firstPlayBtn) firstPlayBtn.click();
                else if (isCurrentPlaylistContext() && window.player?.tracks?.length) {
                    await window.player.setTrack(window.player.tracks[0].id, null, { preserveContext: true });
                    await window.player.play();
                }
            }
            updatePlaylistCoverState();
            return;
        }

        if (event.target.closest('.AudioPlaylistSnippet__stop')) {
            window.player?.pause?.();
            updatePlaylistCoverState();
            return;
        }

        if (event.target.closest('#playlistShuffleBtn')) {
            event.preventDefault();
            if (!window.player) return;
            if (isCurrentPlaylistContext()) {
                await window.player.shuffle();
            } else {
                window.player.__renewContext();
                await window.player.loadContext(window.__current_page_audio_context?.page ?? 1);
                await window.player.shuffle();
            }
            updatePlaylistCoverState();
        }
    }, true);

    if (typeof window.player?.on === 'function') {
        window.player.on('playlistCover', 'start pause stop curr update', updatePlaylistCoverState);
    }
}

bindTrackRowActionsOnce();
bindRowActionMenusOnce();
bindPlaylistActionsOnce();

if (typeof vkify.ready === 'function') {
    vkify.ready(() => {
        updatePlaylistEmptyState();
        updatePlaylistCoverState();
        vkify.onPage?.(() => {
            updatePlaylistEmptyState();
            updatePlaylistCoverState();
            if (typeof window.player?.on === 'function') {
                window.player.on('playlistCover', 'start pause stop curr update', updatePlaylistCoverState);
            }
        });
        vkify.observeDOM?.(updatePlaylistEmptyState);
    });
}

})();
