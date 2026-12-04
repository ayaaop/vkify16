// ovk-equiv: Web/static/js/al_music.js (audio upload)
import { bindFileDrop, filenameWithoutExtension, uploadForm } from '../utils/upload.js';
import { attachToComposer } from '../composer/composer_attachments.js';

const markup = Handlebars.compile(`<div class="audio_add_box">
    <ul class="audio_add_restrictions"><li>{{requirements}}</li><li>{{copyright}}</li></ul>
    <div class="audio_add_upload_btn">
        <input type="file" multiple accept="audio/*" hidden>
        <button type="button" class="button upload_btn">{{choose}}</button>
        <div class="audio_add_queue" aria-live="polite"></div>
    </div>
    <div class="audio_add_drop" hidden>{{drop}}</div>
    <div class="audio_add_error" role="status"></div>
</div>`);

let id3Module;
async function readTags(file) {
    try {
        const id3 = window.id3 || await (id3Module ??= import('/assets/packages/static/openvk/js/node_modules/id3js/lib/id3.js'));
        return await (id3.fromFile || id3.default?.fromFile)?.(file) || {};
    } catch {
        return {};
    }
}

async function trackData(file, csrf) {
    const tags = await readTags(file);
    const artist = (String(tags.artist || '').trim() || tr('track_unknown')).slice(0, 80);
    const title = (String(tags.title || '').trim() || filenameWithoutExtension(file.name))
        .slice(0, Math.min(80, 128 - Array.from(artist).length));
    const genre = String(tags.genre || '').split(', ').find(value => window.openvk?.audio_genres?.includes(value));
    const data = new FormData();
    data.set('blob', file);
    data.set('performer', artist);
    data.set('name', title);
    data.set('genre', genre || 'Other');
    if (typeof tags.comments === 'string') data.set('lyrics', tags.comments);
    data.set('hash', csrf);
    data.set('ajax', '1');
    return data;
}

function mountUploader(root, options, close) {
    root.innerHTML = markup({
        requirements: tr('audio_requirements', 1, 30, 25), copyright: tr('audio_requirements_2'),
        choose: tr('select_file'), drop: tr('drag_files_here')
    });
    const input = root.querySelector('input');
    const choose = root.querySelector('.upload_btn');
    const queue = root.querySelector('.audio_add_queue');
    const error = root.querySelector('.audio_add_error');
    const drop = root.querySelector('.audio_add_drop');
    const owner = Number(options.ownerId ?? window.openvk?.current_id);
    const endpoint = new URL('/player/upload', location.origin);
    if (options.playlist) endpoint.searchParams.set('playlist', options.playlist);
    else if (owner < 0) endpoint.searchParams.set('gid', -owner);
    const retryLabel = window.vkifylang?.retry || tr('continue');
    const completed = new Set();
    const entries = [];
    let pending = false;
    let uploaded = 0;
    let destination;

    async function finish() {
        if (!uploaded) return;
        if (!destination) throw new Error(tr('error'));
        if (options.onUploaded || options.targetForm) {
            const doc = await ContentFetcher.fetchPageContent(destination, null);
            if (!root.isConnected) return;
            const tracks = Array.from(doc.querySelectorAll('.audiosContainer .audioEmbed')).slice(0, uploaded);
            if (!tracks.length) throw new Error(tr('error'));
            if (options.onUploaded) options.onUploaded(tracks);
            else for (const track of tracks) {
                const id = track.dataset.prettyid || track.dataset.realid || track.dataset.id;
                attachToComposer(options.targetForm, { type: 'audio', id, html: track.outerHTML, alignment: 'vertical' }, options.playlistMode);
            }
        }
        uploaded = 0;
        close?.();
        if (!options.onUploaded && !options.targetForm) {
            if (window.nav?.go) window.nav.go(destination);
            else location.assign(destination);
        }
    }

    async function send() {
        if (pending) return;
        const csrf = vkify.getCsrf();
        if (entries.length && !csrf) {
            error.textContent = tr('error');
            return;
        }
        pending = true;
        choose.disabled = input.disabled = true;
        choose.hidden = true;
        error.replaceChildren();
        try {
            while (entries.length) {
                if (!root.isConnected) return;
                const entry = entries[0];
                const { file } = entry;
                const row = ce('div', { className: 'audio_add_queue_item' });
                const progress = ce('div', {
                    className: 'progress', role: 'progressbar', 'aria-label': file.name,
                    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'
                });
                const bar = ce('div', { className: 'progress-bar' });
                bar.style.width = '0%';
                progress.append(bar);
                row.append(progress);
                queue.replaceChildren(row);
                try {
                    const data = await trackData(file, csrf);
                    if (!root.isConnected) return;
                    const result = await uploadForm(endpoint.href, data, fraction => {
                        const percent = Math.round(Math.min(1, fraction) * 100);
                        bar.style.width = `${percent}%`;
                        progress.setAttribute('aria-valuenow', String(percent));
                    });
                    if (result?.success !== true) throw new Error(result?.flash?.message || tr('error'));
                    if (/^\/(?:audios-?\d+|playlist-?\d+_\d+)$/.test(result.redirect_link || '')) destination = result.redirect_link;
                    completed.add(entry.key);
                    uploaded++;
                    entries.shift();
                    row.remove();
                } catch (err) {
                    const retry = ce('button', { type: 'button', className: 'button button_light', textContent: retryLabel });
                    retry.onclick = () => send();
                    progress.remove();
                    row.append(ce('div', { className: 'audio_add_error', textContent: err.message || tr('error') }), retry);
                    return;
                }
            }
            if (root.isConnected) await finish();
        } catch (err) {
            error.textContent = err.message || tr('error');
            const proceed = ce('button', { type: 'button', className: 'button button_light', textContent: tr('continue') });
            proceed.onclick = () => send();
            error.append(proceed);
        } finally {
            pending = false;
            choose.disabled = input.disabled = entries.length > 0;
            choose.hidden = entries.length > 0;
        }
    }

    function select(files) {
        if (pending || entries.length) return;
        error.replaceChildren();
        if (!vkify.getCsrf()) {
            error.textContent = tr('error');
            return;
        }
        const seen = new Set(completed);
        for (const file of files) {
            if (!file.type.startsWith('audio/') && !/\.(mp3|ogg|wav|flac|m4a|aac|opus)$/i.test(file.name)) {
                error.append(ce('div', { textContent: tr('only_audios_accepted', file.name) }));
                continue;
            }
            const key = JSON.stringify([file.name, file.size, file.lastModified]);
            if (seen.has(key)) continue;
            seen.add(key);
            entries.push({ file, key });
        }
        if (entries.length) send();
    }

    choose.onclick = () => input.click();
    input.onchange = () => {
        const files = Array.from(input.files);
        input.value = '';
        select(files);
    };
    bindFileDrop(root.closest('.ovk-diag') || root, {
        canDrop: () => !pending && !entries.length,
        onHover: active => { drop.hidden = !active; },
        onFiles: select
    });
}

// Uses the server-rendered new_audio box.
window.showAudioUploadPopup = function (options = {}) {
    const existing = window.messagebox_stack?.find(box => box.unique_name === 'audio_uploader');
    if (existing) return existing;
    const box = new CMessageBox({
        title: tr('upload_audio'), body: '<div class="audio_add_mount"></div>',
        unique_name: 'audio_uploader', buttons: [tr('close')], callbacks: [() => {}]
    });
    box.getNode().addClass('ovk-msg-sheet audio_add_dialog');
    mountUploader(box.getNode().find('.audio_add_mount').first(), options, () => box.close());
    return box;
};

// Playlist comments load on demand into a dialog; the page itself only
// renders them for ?act=comments, which doubles as the fetch source.
window.openPlaylistComments = vkify.once('openPlaylistComments', () => async (playlistPrettyId) => {
    const existing = window.messagebox_stack?.find(box => box.unique_name === 'playlist_comments');
    if (existing) {
        if (existing.hidden) existing.reveal();
        return existing;
    }

    const modal = new CMessageBox({
        title: tr('comments'),
        body: '<div class="playlist_comments_mount"></div>',
        unique_name: 'playlist_comments'
    });
    const node = modal.getNode().nodes[0];
    node.classList.add('playlist_comments', 'ovk-msg-sheet');
    // ajax_posting() reaches into msg._viewer after a comment is posted
    modal._viewer = { _removeCacheForCurrentEntry: Function.noop };

    const mount = node.querySelector('.playlist_comments_mount');
    const commentsPath = `/playlist${playlistPrettyId}`;
    const load = async (url) => {
        LoaderUtils.show(mount);
        try {
            const fragment = await ContentFetcher.fetchPageContent(url, '.AudioPlaylistSnippet__comments');
            mount.innerHTML = fragment.innerHTML;
            try { bsdnHydrate(); } catch (e) { }
        } catch (err) {
            vkify.warn(err);
            NewNotification(tr('error'), tr('error_occured'), null);
            mount.textContent = '';
        } finally {
            LoaderUtils.hide(mount);
        }
    };

    node.addEventListener('click', (e) => {
        const link = e.target.closest?.('a[href]');
        if (!link || !mount.contains(link) || link.closest('.vkify-paginator')) return;
        const url = new URL(link.href, location.origin);
        if (link.classList.contains('sort_link')) {
            e.preventDefault();
            e.stopPropagation();
            load(`${url.pathname}${url.search}`);
            return;
        }
        if (url.pathname !== commentsPath) return;
        e.preventDefault();
        e.stopPropagation();
        if (url.hash) node.querySelector(url.hash)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });

    load(`${commentsPath}?act=comments`);
    return modal;
});

const mounted = new WeakSet();
vkify.onPage(() => {
    for (const root of document.querySelectorAll('[data-audio-upload-page]')) {
        if (mounted.has(root)) continue;
        mounted.add(root);
        mountUploader(root, { ownerId: root.dataset.ownerId, playlist: root.dataset.playlist });
    }
});
