// ovk-equiv: Web/static/js/al_photos.js (photo upload)
(function () {
'use strict';

const MAX_FILES_PER_BATCH = 10;

async function rotateImageFile(file, degrees) {
    const normalized = ((degrees % 360) + 360) % 360;
    if (!normalized) return file;
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = url;
        });
        const swap = normalized === 90 || normalized === 270;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? img.naturalHeight : img.naturalWidth;
        canvas.height = swap ? img.naturalWidth : img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((normalized * Math.PI) / 180);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.92));
        return blob ? new File([blob], file.name, { type, lastModified: Date.now() }) : file;
    } finally {
        URL.revokeObjectURL(url);
    }
}

window.PhotosAdd = {
    init() {
        const block = ge('photos_add_block');
        const input = ge('uploadButton');
        if (!block || !input || block.dataset.photosAddInited === '1') return;
        block.dataset.photosAddInited = '1';

        cur.stagedPhotos = cur.stagedPhotos || new Map();
        cur._photoRowSeq = cur._photoRowSeq || 0;

        const dropOverlay = ge('photos_upload_drop');
        const finishBtn = ge('endUploading');
        const grid = ge('photos');
        let dragDepth = 0;
        let draggingRow = null;

        const isExternalFileDrag = e => !draggingRow && Array.from(e.dataTransfer?.types || []).includes('Files');

        const onInputChange = () => {
            if (input.files?.length) {
                PhotosAdd.stageFiles(input.files);
                input.value = '';
            }
        };
        const onWindowDragEnter = e => {
            if (!isExternalFileDrag(e)) return;
            cancelEvent(e);
            dragDepth++;
            addClass(dropOverlay, 'photos_upload_area_enter');
        };
        const onWindowDragOver = e => {
            if (!isExternalFileDrag(e)) return;
            cancelEvent(e);
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        };
        const onWindowDragLeave = e => {
            if (!isExternalFileDrag(e)) return;
            cancelEvent(e);
            dragDepth = Math.max(0, dragDepth - 1);
            if (!dragDepth) removeClass(dropOverlay, 'photos_upload_area_enter');
        };
        const onWindowDrop = e => {
            if (!isExternalFileDrag(e)) return;
            cancelEvent(e);
            dragDepth = 0;
            removeClass(dropOverlay, 'photos_upload_area_enter');
            const files = e.dataTransfer?.files;
            if (files?.length) PhotosAdd.stageFiles(files);
        };
        const onPaste = e => {
            if (!ge('photos_add_block')) return;
            const files = e.clipboardData?.files;
            if (files?.length > 0 && files.length <= MAX_FILES_PER_BATCH) {
                PhotosAdd.stageFiles(files);
            }
        };
        const onFinishClick = () => PhotosAdd.finish();

        const onGridClick = e => {
            const del = e.target.closest?.('.photos_edit_actions #delete');
            if (del) {
                cancelEvent(e);
                PhotosAdd.removeStaged(gpeByClass('photos_photo_edit_row', del));
                return;
            }
            const rotate = e.target.closest?.('.photos_edit_actions #rotate');
            if (rotate) {
                cancelEvent(e);
                PhotosAdd.rotateStaged(gpeByClass('photos_photo_edit_row', rotate));
                return;
            }
            const pe = e.target.closest?.('.photos_edit_actions #pe');
            if (pe) {
                cancelEvent(e);
                PhotosAdd.editStaged(gpeByClass('photos_photo_edit_row', pe));
                return;
            }
            const descWrap = e.target.closest?.('.photos_photo_edit_row_desc_cont');
            if (descWrap) {
                const row = gpeByClass('photos_photo_edit_row', descWrap);
                const ta = geByClass1('photos_photo_edit_row_desc_input', descWrap);
                if (row && ta && !hasClass(row, 'photos_row_desc_editing')) {
                    addClass(row, 'photos_row_desc_editing');
                    ta.focus();
                }
            }
        };
        const onGridBlur = e => {
            if (!e.target?.classList?.contains('photos_photo_edit_row_desc_input')) return;
            const ta = e.target;
            const row = gpeByClass('photos_photo_edit_row', ta);
            const placeholder = geByClass1('photos_photo_edit_row_desc_placeholder', row);
            removeClass(row, 'photos_row_desc_editing');
            if (placeholder) {
                const text = trim(ta.value);
                placeholder.textContent = text || tr('description');
                toggleClass(placeholder, 'photos_edit_has_desc', !!text);
            }
        };
        const onGridDragStart = e => {
            const row = e.target.closest?.('.photos_photo_edit_row');
            if (!row || e.target.closest?.('.photos_photo_edit_row_desc_cont, .photos_edit_actions')) {
                e.preventDefault();
                return;
            }
            draggingRow = row;
            addClass(row, 'sort_taken');
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', row.dataset.uid || '');
            }
        };
        const onGridDragOver = e => {
            if (!draggingRow) return;
            const target = e.target.closest?.('.photos_photo_edit_row');
            if (!target || target === draggingRow || target.parentNode !== grid) return;
            cancelEvent(e);
            const rect = target.getBoundingClientRect();
            const after = e.clientX > rect.left + rect.width / 2;
            grid.insertBefore(draggingRow, after ? target.nextSibling : target);
        };
        const onGridDragEnd = () => {
            if (draggingRow) removeClass(draggingRow, 'sort_taken');
            draggingRow = null;
        };

        addEvent(input, 'change', onInputChange);
        addEvent(document, 'dragenter', onWindowDragEnter);
        addEvent(document, 'dragover', onWindowDragOver);
        addEvent(document, 'dragleave', onWindowDragLeave);
        addEvent(document, 'drop', onWindowDrop);
        addEvent(document, 'paste', onPaste);
        addEvent(finishBtn, 'click', onFinishClick);
        addEvent(grid, 'click', onGridClick);
        addEvent(grid, 'blur', onGridBlur, false, null, true);
        addEvent(grid, 'dragstart', onGridDragStart);
        addEvent(grid, 'dragover', onGridDragOver);
        addEvent(grid, 'dragend', onGridDragEnd);

        const prevBeforeUnload = window.onbeforeunload;
        window.onbeforeunload = () => {
            if (cur.uploadStarted || cur.stagedPhotos?.size > 0) return tr('error_uploading_photo');
            return typeof prevBeforeUnload === 'function' ? prevBeforeUnload() : undefined;
        };

        cur.destroy.push(() => {
            removeEvent(input, 'change', onInputChange);
            removeEvent(document, 'dragenter', onWindowDragEnter);
            removeEvent(document, 'dragover', onWindowDragOver);
            removeEvent(document, 'dragleave', onWindowDragLeave);
            removeEvent(document, 'drop', onWindowDrop);
            removeEvent(document, 'paste', onPaste);
            for (const item of cur.stagedPhotos?.values() || []) {
                URL.revokeObjectURL(item.previewUrl);
            }
            cur.stagedPhotos?.clear();
            window.onbeforeunload = prevBeforeUnload;
            delete cur.uploadStarted;
        });

        const pending = window.__vkifyPendingPhotoUpload;
        if (pending?.files?.length && (!pending.album || pending.album === (ge('album')?.value || ''))) {
            delete window.__vkifyPendingPhotoUpload;
            this.stageFiles(pending.files);
        }
    },

    createRow(uid, previewUrl) {
        const row = ce('div', {
            className: 'photos_photo_edit_row insertedPhoto',
            draggable: true,
            innerHTML: `
                <div class="photos_photo_edit_row_thumb" style="background-image: url('${clean(previewUrl)}')">
                    <div class="photos_photo_edit_row_thumb_dim"></div>
                    <div class="photos_photo_edit_row_progress" style="display: none;"><div class="round_spinner"></div></div>
                </div>
                <div class="photos_edit_actions clear_fix">
                    <div id="pe" onmouseover="window.showTitle?.(this)" data-title="${clean(tr('edit_photo'))}"><div class="icon"></div></div>
                    <div id="delete" onmouseover="window.showTitle?.(this)" data-title="${clean(tr('delete'))}"><div class="icon"></div></div>
                </div>
                <div class="photos_edit_actions photos_actions_bottom clear_fix">
                    <div id="rotate" onmouseover="window.showTitle?.(this)" data-title="${clean(window.vkifylang.player_rotate || 'Rotate')}"><div class="icon"></div></div>
                </div>
                <div class="photos_photo_edit_row_desc_cont">
                    <div class="photos_photo_edit_row_desc_placeholder">${clean(tr('description'))}</div>
                    <textarea class="photos_photo_edit_row_desc_input" maxlength="255" placeholder="${clean(tr('description'))}"></textarea>
                </div>`
        });
        row.dataset.uid = uid;
        return row;
    },

    showError(message) {
        const box = ge('photos_upload_error');
        const msg = ge('photos_upload_error_msg');
        if (box && msg) {
            msg.textContent = message;
            show(box);
        } else {
            MessageBox(tr('error'), clean(message), [tr('ok')], [Function.noop]);
        }
    },

    hideError() {
        hide('photos_upload_error');
    },

    updateProgress(ratio, loadedText = '') {
        const wrap = ge('photos_uploaded_progress');
        const btn = ge('photos_upload_btn');
        const bar = geByClass1('ui_progress_bar', wrap);
        const text = ge('photos_total_progress_text');
        if (ratio === false) {
            addClass(wrap, 'photos_progress_hidden');
            hide(wrap);
            show(btn);
            removeClass(btn, 'photos_progress_hidden');
            if (bar) setStyle(bar, 'width', '0%');
            if (text) val(text, '');
            return;
        }
        addClass(btn, 'photos_progress_hidden');
        hide(btn);
        show(wrap);
        removeClass(wrap, 'photos_progress_hidden');
        if (bar) setStyle(bar, 'width', Math.min(100, Math.max(0, Math.round(ratio * 100))) + '%');
        if (text && loadedText) val(text, loadedText);
    },

    validateFiles(files) {
        if (files.length > MAX_FILES_PER_BATCH) {
            this.showError(tr('too_many_pictures'));
            return false;
        }
        const maxMb = Number(window.openvk?.max_filesize_mb) || 5;
        const maxBytes = maxMb * 1024 * 1024;
        for (const file of files) {
            if (!file.type.startsWith('image/')) {
                this.showError(tr('only_images_accepted', file.name));
                return false;
            }
            if (file.size > maxBytes) {
                this.showError(tr('max_filesize', maxMb));
                return false;
            }
        }
        return true;
    },

    stageFiles(files) {
        if (!this.validateFiles(files)) return;
        this.hideError();
        for (const el of geByClass('photos_skeleton')) hide(el);

        const grid = ge('photos');
        for (const file of files) {
            const uid = 'staged_' + (++cur._photoRowSeq);
            const previewUrl = URL.createObjectURL(file);
            cur.stagedPhotos.set(uid, { uid, file, previewUrl });
            grid.appendChild(this.createRow(uid, previewUrl));
        }
        if (grid.children.length > 0) show('photos_go_to_album');
    },

    uploadFiles(files) {
        this.stageFiles(files);
    },

    async rotateStaged(row) {
        const item = row && cur.stagedPhotos?.get(row.dataset.uid);
        if (!item) return;
        addClass(row, 'lagged');
        try {
            const rotated = await rotateImageFile(item.file, 90);
            URL.revokeObjectURL(item.previewUrl);
            item.file = rotated;
            item.previewUrl = URL.createObjectURL(rotated);
            const thumb = geByClass1('photos_photo_edit_row_thumb', row);
            if (thumb) setStyle(thumb, 'backgroundImage', `url('${item.previewUrl}')`);
        } finally {
            removeClass(row, 'lagged');
        }
    },

    editStaged(row) {
        const item = row && cur.stagedPhotos?.get(row.dataset.uid);
        if (!item || typeof window.openVkPhotoEditor !== 'function') return;
        window.openVkPhotoEditor(null, {
            src: item.previewUrl,
            onSave: blob => {
                const edited = new File([blob], item.file.name || 'edited.jpg', {
                    type: blob.type || 'image/jpeg',
                    lastModified: Date.now()
                });
                URL.revokeObjectURL(item.previewUrl);
                item.file = edited;
                item.previewUrl = URL.createObjectURL(edited);
                const thumb = geByClass1('photos_photo_edit_row_thumb', row);
                if (thumb) setStyle(thumb, 'backgroundImage', `url('${item.previewUrl}')`);
            }
        });
    },

    removeStaged(row) {
        if (!row) return;
        const item = cur.stagedPhotos?.get(row.dataset.uid);
        if (item) {
            URL.revokeObjectURL(item.previewUrl);
            cur.stagedPhotos.delete(row.dataset.uid);
        }
        re(row);
        const grid = ge('photos');
        if (!grid || grid.children.length === 0) {
            hide('photos_go_to_album');
            for (const el of geByClass('photos_skeleton')) show(el);
            if (ge('photos_album_block')) {
                hide('photos_add_block');
                show('photos_album_block');
            }
        }
    },

    uploadBatch(album, batch, totalCount, uploadedSoFar) {
        return new Promise((resolve, reject) => {
            const fd = new FormData();
            batch.forEach((entry, idx) => fd.append(`photo_${idx}`, entry.item.file));
            fd.append('count', String(batch.length));
            fd.append('hash', vkify.getCsrf());

            const xhr = new XMLHttpRequest();
            xhr.open('POST', `/photos/upload?album=${encodeURIComponent(album)}`);
            xhr.upload.onprogress = e => {
                if (e.lengthComputable && e.total > 0) {
                    const frac = (uploadedSoFar + (e.loaded / e.total) * batch.length) / totalCount;
                    this.updateProgress(frac, `${uploadedSoFar + batch.length} / ${totalCount}`);
                }
            };
            xhr.onerror = () => reject(new Error(tr('error_uploading_photo')));
            xhr.onload = () => {
                let result = null;
                try { result = JSON.parse(xhr.responseText); } catch {}
                if (!result?.success || !Array.isArray(result.photos)) {
                    reject(new Error(result?.flash?.message || tr('error_uploading_photo')));
                    return;
                }
                resolve(result.photos);
            };
            xhr.send(fd);
        });
    },

    async finish() {
        const btn = ge('endUploading');
        const rows = geByClass('photos_photo_edit_row', 'photos');
        if (!btn || isButtonLocked(btn) || !rows.length) return;

        const ordered = rows.map(row => ({
            row,
            item: cur.stagedPhotos?.get(row.dataset.uid),
            caption: geByClass1('photos_photo_edit_row_desc_input', row)?.value || '',
        })).filter(entry => entry.item);

        if (!ordered.length) return;

        lockButton(btn);
        this.hideError();
        cur.uploadStarted = true;
        this.updateProgress(0, `0 / ${ordered.length}`);

        const album = ge('album')?.value || '';
        const captions = {};

        try {
            for (const entry of ordered) {
                show(geByClass1('photos_photo_edit_row_progress', entry.row));
            }
            for (let i = 0; i < ordered.length; i += MAX_FILES_PER_BATCH) {
                const batch = ordered.slice(i, i + MAX_FILES_PER_BATCH);
                const uploaded = await this.uploadBatch(album, batch, ordered.length, i);
                batch.forEach((entry, idx) => {
                    const photo = uploaded[idx];
                    if (photo?.id) captions[photo.id] = entry.caption;
                    hide(geByClass1('photos_photo_edit_row_progress', entry.row));
                });
            }

            const result = await ajax.post(`/photos/upload?act=finish&album=${encodeURIComponent(album)}`, {
                photos: JSON.stringify(captions),
                hash: vkify.getCsrf(),
            }, {
                onFail: () => true,
            });
            if (!result?.success) {
                throw new Error(result?.flash?.message || tr('error_uploading_photo'));
            }

            for (const item of cur.stagedPhotos.values()) {
                URL.revokeObjectURL(item.previewUrl);
            }
            cur.stagedPhotos.clear();
            delete cur.uploadStarted;
            const grid = ge('photos');
            if (grid) grid.innerHTML = '';
            hide('photos_go_to_album');
            nav.go(`/album${result.owner}_${result.album}`);
        } catch (err) {
            delete cur.uploadStarted;
            for (const entry of ordered) {
                hide(geByClass1('photos_photo_edit_row_progress', entry.row));
            }
            this.showError(err?.message || tr('error_uploading_photo'));
        } finally {
            this.updateProgress(false);
            unlockButton(btn);
        }
    },
};

vkify.onPage(() => {
    window.PhotosAdd.init();
});

})();
