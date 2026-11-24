// ovk-equiv: Web/static/js/al_wall.js (showFastVideoUpload); Web/static/js/al_videos.js (onUploadVideoClick)
import { getAttachedCount, MAX_ATTACHMENTS } from './composer_attachments.js';

(function () {
    'use strict';

    function extractVideoTitle(filename) {
        const dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.slice(0, dot) : filename;
    }

    function setupVideoTitleAutofill(container) {
        container.addEventListener('change', event => {
            if (event.target.name !== 'blob') return;
            const name = event.target.closest('#video_upload_box_tab')?.querySelector('input[name="name"]')
                || container.querySelector('input[name="name"]');
            const file = event.target.files?.[0];
            if (file && name && !name.value.trim()) {
                name.value = extractVideoTitle(file.name);
                name.dispatchEvent(new Event('input', { bubbles: true }));
            }
        });

        let timeout;
        container.addEventListener('input', event => {
            if (event.target.name !== 'link') return;
            clearTimeout(timeout);
            const link = event.target;
            const panel = link.closest('#video_add_from_youtube_tab');
            const preview = panel?.querySelector('#video_external_image');
            preview?.replaceChildren();
            const url = event.target.value.trim();
            const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/);
            if (!match) return;
            timeout = setTimeout(async () => {
                try {
                    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`);
                    if (!res.ok) return;
                    const data = await res.json();
                    if (!container.isConnected || link.value.trim() !== url) return;
                    const name = panel?.querySelector('input[name="name"]') || container.querySelector('input[name="name"]');
                    if (name && !name.value.trim() && data.title) {
                        name.value = data.title;
                        name.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                    if (preview && /^https?:\/\//i.test(data.thumbnail_url || '')) {
                        const image = document.createElement('img');
                        image.src = data.thumbnail_url;
                        image.alt = '';
                        preview.append(image);
                    }
                } catch { /* Title lookup is optional. */ }
            }, 500);
        });
    }

    function sendVideo(url, data, progress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', url);
            xhr.upload.addEventListener('progress', event => {
                if (event.lengthComputable) progress(event.loaded / event.total);
            });
            xhr.addEventListener('load', () => {
                try {
                    resolve(JSON.parse(xhr.responseText));
                } catch {
                    reject(new Error(tr('error')));
                }
            });
            xhr.addEventListener('error', () => reject(new Error(tr('error'))));
            xhr.addEventListener('abort', () => reject(new Error(tr('error'))));
            xhr.send(data);
        });
    }

    function openVideoUploadDialog(formNode, event, clubId = 0, initialTab = 'file', initialFile = null, options = {}) {
        const existing = window.messagebox_stack?.find(item => item.unique_name === 'video_uploader');
        if (existing) return existing;
        if (initialTab === 'select-file') {
            const chooser = document.createElement('input');
            chooser.type = 'file';
            chooser.accept = 'video/*';
            chooser.hidden = true;
            chooser.style.display = 'none';
            chooser.addEventListener('change', () => {
                const file = chooser.files?.[0];
                chooser.remove();
                if (file) {
                    options.onFileSelected?.();
                    openVideoUploadDialog(formNode, event, clubId, 'file', file, options);
                } else {
                    options.onReturn?.();
                }
            }, { once: true });
            chooser.addEventListener('cancel', () => {
                chooser.remove();
                options.onReturn?.();
            }, { once: true });
            document.body.append(chooser);
            chooser.click();
            return chooser;
        }

        const form = formNode?.nodes?.[0] || formNode;
        const isMessenger = !!(form?.closest?.('.messenger-layer') || event?.target?.closest?.('.messenger-layer'));
        const groupId = Math.abs(Number(clubId || new URLSearchParams(location.search).get('gid') || 0)) || 0;
        const endpoint = groupId ? `/videos/upload?gid=${groupId}` : '/videos/upload';
        let mode = initialTab === 'youtube' ? 'youtube' : 'file';
        let pending = false;
        let completed = false;
        // The upload may finish after the composer fills; keep the parent resumable until insertion succeeds.
        let parentCompleted = false;
        let selectedFile = initialFile;
        let previewUrl = null;

        const msg = new CMessageBox({
            title: tr('upload_new_video'),
            unique_name: 'video_uploader',
            warn_on_exit: true,
            close_on_buttons: false,
            body: `<div class="video_upload_box">
                <div id="video_upload_box_tab" class="video_upload_tab">
                    <div class="video_upload_controls_panel">
                        <div id="video_upload_box_placeholder">
                            <button type="button" class="button upload_btn video_upload_button video_upload_choose">${tr('video_file_upload')}</button>
                        </div>
                        <div class="video_upload_separator">
                            <div class="video_upload_separator_line"></div>
                            <span class="video_upload_separator_text">${window.vkifylang?.or || 'or'}</span>
                        </div>
                        <div class="video_upload_box_more_buttons">
                            <button type="button" class="button button_gray video_upload_button video_upload_external">${tr('video_youtube_upload')}</button>
                        </div>
                    </div>
                    <input id="video_upload_blob" type="file" name="blob" accept="video/*" hidden>
                    <div class="video_upload_item_panel" hidden>
                        <div class="video_upload_item_name"></div>
                        <div class="video_upload__columns">
                            <div class="video_upload_thumb_placeholder_wrap">
                                <div class="video_upload_thumb_placeholder"></div>
                            </div>
                            <div class="video_upload__details">
                                <label class="video_upload_item_label video_upload_name_label" for="video_upload_file_name">${tr('info_name')}</label>
                                <input id="video_upload_file_name" class="textfield" type="text" name="name" maxlength="61">
                                <label class="video_upload_item_label" for="video_upload_file_description">${tr('description')}</label>
                                <textarea id="video_upload_file_description" class="video_upload_description" name="desc" maxlength="300"></textarea>
                            </div>
                        </div>
                    </div>
                </div>
                <div id="video_add_from_youtube_tab" class="video_upload_tab" hidden>
                    <label class="video_upload_share_descr" for="video_external_link">${tr('video_link_to_yt')}</label>
                    <div class="video_upload__item">
                        <input id="video_external_link" class="textfield video_upload_link" type="url" name="link" placeholder="https://www.youtube.com/watch?v=0j7LEEzjrso">
                    </div>
                    <div class="video_extra_settings" hidden>
                        <div class="video_upload__columns">
                            <div id="video_external_image"></div>
                            <div class="video_upload__details">
                                <label class="video_upload_item_label video_upload_name_label" for="video_upload_external_name">${tr('info_name')}</label>
                                <input id="video_upload_external_name" class="textfield" type="text" name="name" maxlength="61">
                                <label class="video_upload_item_label" for="video_upload_external_description">${tr('description')}</label>
                                <textarea id="video_upload_external_description" class="video_upload_description" name="desc" maxlength="300"></textarea>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="video_upload_error" role="alert" hidden></div>
                <div class="video_upload__progress_wrap" hidden>
                    <div class="video_upload__progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                        <div class="video_upload__progress_bar"></div>
                        <div class="video_upload__progress_text"></div>
                    </div>
                </div>
            </div>`,
            buttons: [tr('cancel')],
            callbacks: [() => { if (!pending) msg.close(); }]
        });
        const exitDialog = msg.__exitDialog.bind(msg);
        msg.__exitDialog = (...args) => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            previewUrl = null;
            const result = exitDialog(...args);
            if (!parentCompleted) options.onReturn?.();
            return result;
        };
        const node = msg.getNode().nodes[0];
        node.classList.add('ovk-msg-sheet');
        node.classList.remove('ovk-msg-dialog');
        const body = node.querySelector('.video_upload_box');
        const head = node.querySelector('.ovk-diag-head');
        const filePanel = body.querySelector('#video_upload_box_tab');
        const externalPanel = body.querySelector('#video_add_from_youtube_tab');
        const action = node.querySelector('.ovk-diag-action');
        let uploadButton = null;
        const error = body.querySelector('.video_upload_error');
        const progressWrap = body.querySelector('.video_upload__progress_wrap');
        const progress = body.querySelector('.video_upload__progress');
        const progressBar = body.querySelector('.video_upload__progress_bar');
        const progressText = body.querySelector('.video_upload__progress_text');
        const fileInput = body.querySelector('input[name="blob"]');
        const filePreview = filePanel.querySelector('.video_upload_thumb_placeholder');
        function updateFilePreview(file) {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            previewUrl = null;
            filePreview.replaceChildren();
            if (!file || !/^video\//.test(file.type) || !URL.createObjectURL) return;
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto';
            const url = URL.createObjectURL(file);
            previewUrl = url;
            video.addEventListener('loadeddata', () => {
                if (selectedFile === file && previewUrl === url && node.isConnected) filePreview.append(video);
            }, { once: true });
            video.addEventListener('error', () => {
                if (previewUrl !== url) return;
                URL.revokeObjectURL(url);
                previewUrl = null;
            }, { once: true });
            video.src = url;
        }
        const dropbox = document.createElement('div');
        dropbox.id = 'video_dropbox';
        dropbox.className = 'dropbox choose';
        dropbox.hidden = true;
        dropbox.innerHTML = `<div class="dropbox_wrap"><div class="dropbox_area"><div class="dropbox_label">${tr('video_file_upload')}</div></div></div>`;
        node.querySelector('.ovk-diag').append(dropbox);

        body.querySelector('.video_upload_choose').addEventListener('click', () => fileInput.click());
        function showError(message) {
            error.textContent = message || tr('error');
            error.hidden = false;
        }

        function syncUploadButton() {
            const panel = mode === 'file' ? filePanel : externalPanel;
            const hasSource = mode === 'file'
                ? !!selectedFile : !!panel.querySelector('input[name="link"]').value.trim();
            const ready = !pending && !completed && hasSource && !!panel.querySelector('input[name="name"]').value.trim();
            if (ready && !uploadButton) {
                uploadButton = document.createElement('button');
                uploadButton.type = 'button';
                uploadButton.className = 'button';
                uploadButton.textContent = tr('upload_button');
                uploadButton.addEventListener('click', submit);
                action.prepend(uploadButton);
            } else if (!ready && uploadButton) {
                uploadButton.remove();
                uploadButton = null;
            }
        }

        function showMode(next) {
            if (pending) return;
            mode = next;
            filePanel.hidden = mode !== 'file';
            externalPanel.hidden = mode !== 'youtube';
            error.hidden = true;
            const editingFile = mode === 'file' && !!selectedFile;
            filePanel.querySelector('.video_upload_controls_panel').hidden = editingFile;
            filePanel.querySelector('.video_upload_item_panel').hidden = !editingFile;
            const hasLink = !!externalPanel.querySelector('input[name="link"]').value.trim();
            externalPanel.querySelector('.video_extra_settings').hidden = !hasLink;
            syncUploadButton();
            const close = head.querySelector('.ovk-diag-head-close');
            const apply = head.querySelector('.ovk-diag-head-apply');
            head.replaceChildren();
            if (mode === 'youtube' || editingFile) {
                const link = document.createElement('a');
                link.className = 'back picker-header-back video_upload_back';
                link.href = '#';
                link.setAttribute('aria-label', tr('paginator_back'));
                link.innerHTML = '<svg class="mobileonly" viewBox="0 0 28 28" width="28" height="28" fill="currentColor"><use href="#arrow-left-outline-28"></use></svg>';
                const label = document.createElement('span');
                label.className = 'picker-header-back-label';
                label.textContent = tr('paginator_back');
                link.append(label);
                link.addEventListener('click', e => {
                    e.preventDefault();
                    if (mode === 'file') {
                        selectedFile = null;
                        updateFilePreview(null);
                        fileInput.value = '';
                        filePanel.querySelector('input[name="name"]').value = '';
                        filePanel.querySelector('textarea[name="desc"]').value = '';
                    }
                    if (options.returnToPicker) {
                        msg.close();
                    } else {
                        showMode('file');
                    }
                });
                head.append(link);
                const title = document.createElement('span');
                title.className = 'ovk-diag-head-title mobileonly';
                title.textContent = mode === 'youtube' ? tr('video_youtube_upload') : tr('upload_video');
                head.append(title);
            } else {
                const title = document.createElement('span');
                title.className = 'ovk-diag-head-title';
                title.textContent = tr('upload_new_video');
                head.append(title);
            }
            if (close) head.append(close);
            if (apply) head.append(apply);
        }

        fileInput.addEventListener('change', () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            selectedFile = file;
            updateFilePreview(file);
            body.querySelector('.video_upload_item_name').textContent = file.name;
            const name = filePanel.querySelector('input[name="name"]');
            if (!name.value.trim()) name.value = extractVideoTitle(file.name);
            showMode('file');
        });
        node.addEventListener('dragover', e => {
            if (mode !== 'file' || pending || !Array.from(e.dataTransfer?.types || []).includes('Files')) return;
            e.preventDefault();
            dropbox.hidden = false;
        });
        node.addEventListener('dragleave', e => {
            if (!node.contains(e.relatedTarget)) dropbox.hidden = true;
        });
        node.addEventListener('drop', e => {
            if (dropbox.hidden || mode !== 'file' || pending) return;
            e.preventDefault();
            dropbox.hidden = true;
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            selectedFile = file;
            updateFilePreview(file);
            body.querySelector('.video_upload_item_name').textContent = file.name;
            const name = filePanel.querySelector('input[name="name"]');
            if (!name.value.trim()) name.value = extractVideoTitle(file.name);
            showMode('file');
        });
        body.querySelector('.video_upload_external').addEventListener('click', () => {
            showMode('youtube');
            externalPanel.querySelector('input[name="link"]').focus();
        });
        externalPanel.querySelector('input[name="link"]').addEventListener('input', () => showMode('youtube'));
        body.addEventListener('input', e => {
            if (e.target.name === 'name') syncUploadButton();
        });
        setupVideoTitleAutofill(body);
        if (initialFile) {
            body.querySelector('.video_upload_item_name').textContent = initialFile.name;
            filePanel.querySelector('input[name="name"]').value = extractVideoTitle(initialFile.name);
            updateFilePreview(initialFile);
        }
        showMode(mode);
        if (mode === 'youtube') externalPanel.querySelector('input[name="link"]').focus();

        async function submit() {
            if (!uploadButton || pending || completed) return;
            const panel = mode === 'file' ? filePanel : externalPanel;
            const name = panel.querySelector('input[name="name"]');
            const source = mode === 'file' ? fileInput : panel.querySelector('input[name="link"]');
            if (!name.value.trim()) {
                name.focus();
                return;
            }
            if (mode === 'file' ? !selectedFile : !source.value.trim()) {
                if (mode === 'file') fileInput.click();
                else source.focus();
                return;
            }
            if (form && (typeof window.__appendToTextarea !== 'function' || !form.isConnected)) {
                showError(tr('error'));
                return;
            }
            if (form && getAttachedCount(u(form)) >= MAX_ATTACHMENTS) {
                showError(tr('too_many_attachments'));
                return;
            }
            const csrf = vkify.getCsrf();
            if (!csrf) {
                showError(tr('error'));
                return;
            }
            const data = new FormData();
            data.append('ajax', '1');
            data.append('hash', csrf);
            data.append('name', name.value.trim());
            data.append('desc', panel.querySelector('textarea[name="desc"]').value);
            if (isMessenger) data.append('unlisted', '1');
            data.append(mode === 'file' ? 'blob' : 'link', mode === 'file' ? selectedFile : source.value.trim());
            if (isMessenger) {
                data.append('is_from_messenger', '1');
                const operator = (window.im_variants?.getCompromise?.() || window.im)?.state?.getOperator?.();
                if (operator?.supposed_type === 'club') data.append('club', String(Math.abs(operator.id)));
            }

            pending = true;
            syncUploadButton();
            error.hidden = true;
            progress.classList.toggle('video_upload__progress_processing', mode === 'youtube');
            progressWrap.hidden = false;
            progressBar.style.width = mode === 'file' ? '0%' : '100%';
            progressText.textContent = mode === 'file' ? `${tr('video_uploaded')} 0%` : tr('loading');
            if (mode === 'file') progress.setAttribute('aria-valuenow', '0');
            else progress.removeAttribute('aria-valuenow');
            try {
                const response = await sendVideo(endpoint, data, fraction => {
                    if (mode !== 'file') return;
                    const percent = Math.round(fraction * 100);
                    progressBar.style.width = `${percent}%`;
                    progressText.textContent = `${tr('video_uploaded')} ${percent}%`;
                    progress.setAttribute('aria-valuenow', String(percent));
                });
                if (!response?.success) {
                    showError(response?.flash?.message || tr('error'));
                    return;
                }
                if (!response.payload?.id || response.payload.owner_id == null) {
                    showError(tr('error'));
                    if (typeof response.redirect === 'string' && /^\/video-?\d+_\d+$/.test(response.redirect)) {
                        completed = true;
                        parentCompleted = true;
                        options.onComplete?.();
                        msg.close();
                        vkify.navigate(response.redirect);
                    }
                    return;
                }
                completed = true;
                if (form) {
                    const video = response.payload;
                    const id = `${video.owner_id}_${video.id}`;
                    const key = video.access_key || '';
                    const preview = video.image?.[0]?.url || '';
                    const attached = window.__appendToTextarea({
                        type: 'video',
                        id: id + (key ? `_${key}` : ''),
                        key,
                        page_url: id + (key ? `?key=${key}` : ''),
                        preview,
                        fullsize_url: preview
                    }, u(form));
                    if (!attached) {
                        showError(tr('too_many_attachments'));
                        const link = document.createElement('a');
                        link.href = `/video${id}${key ? `?key=${encodeURIComponent(key)}` : ''}`;
                        link.textContent = link.getAttribute('href');
                        error.append(' ', link);
                        return;
                    }
                }
                parentCompleted = true;
                options.onComplete?.();
                msg.close();
                if (!form) vkify.navigate(response.redirect || location.href);
            } catch (err) {
                if (node.isConnected) showError(err.message);
            } finally {
                pending = false;
                if (node.isConnected) {
                    progressWrap.hidden = true;
                    syncUploadButton();
                }
            }
        }

        return msg;
    }

    window.openVideoUploadDialog = openVideoUploadDialog;
    vkify.hook(window, 'showFastVideoUpload',
        (formNode, event) => openVideoUploadDialog(formNode, event, 0, 'select-file'), 'replace');
    vkify.onPage(() => {
        const uploadForm = document.getElementById('_video_upload_form');
        if (uploadForm) setupVideoTitleAutofill(uploadForm);
    });
})();
