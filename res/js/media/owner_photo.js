// ovk-equiv: Web/static/js/al_wall.js (OpenAvatarUpdateDialogue)
(function() {
    if (!window.vkify) return;

    function applyAvatarUploadPatches(response, options) {
        if (!response?.success) return;

        const isGroup = options.isGroup;
        const clubId = options.clubId;
        const target = window.vkifyLastAvatarTarget;

        const bigAvatar = document.querySelector("#bigAvatar");
        if (bigAvatar) {
            bigAvatar.src = response.url;
            if (response.new_photo) {
                bigAvatar.setAttribute("onclick", `PhotoViewer.openById('${response.new_photo}', event);`);
            }
            if (bigAvatar.parentNode && bigAvatar.parentNode.tagName === 'A' && response.new_photo) {
                bigAvatar.parentNode.href = "/photo" + response.new_photo;
            }
        }

        const mobileHeroImg = document.querySelector(".mobile-hero-img");
        if (mobileHeroImg) mobileHeroImg.src = response.url;

        const mobileHeroWrap = document.querySelector(".mobile-hero-img-wrap");
        if (mobileHeroWrap) {
            mobileHeroWrap.classList.add("has-avatar-photo");
            mobileHeroWrap.onclick = (event) => {
                event.preventDefault();
                if (response.new_photo) PhotoViewer.openById(response.new_photo, event);
            };
        }

        const mobileHeroEdit = document.querySelector(".mobile-hero-avatar-edit");
        if (mobileHeroEdit && typeof tr === 'function') {
            mobileHeroEdit.textContent = tr('upload_new_picture');
        }

        document.querySelectorAll("#vkify_add_image, .add_image_text").forEach((el) => {
            if (!el.classList.contains("_add_image")) {
                el.style.display = "none";
            }
        });

        const avatarControls = document.querySelector(".avatar_controls");
        if (avatarControls) {
            avatarControls.style.display = "block";
            if (response.new_photo) {
                avatarControls.querySelectorAll("[data-pe-action]").forEach((btn) => {
                    btn.dataset.photoId = String(response.new_photo);
                    if (response.url) {
                        btn.dataset.src = response.url;
                        btn.dataset.largeSrc = response.url;
                    }
                });
            }
        }

        if (!isGroup) {
            const sidebarImg = document.querySelector(".ui_ownblock_img");
            if (sidebarImg) sidebarImg.src = response.url;

            const menuAvatar = document.querySelector("#userMenuAvatar");
            if (menuAvatar) menuAvatar.src = response.url;
        }

        const entityUrl = isGroup ? `/club${clubId}` : `/id${window.openvk?.current_id}`;
        if (entityUrl) {
            const altUrl = `/${entityUrl.substring(1)}`;
            document.querySelectorAll(`a[href="${entityUrl}"], a[href="${altUrl}"]`).forEach(link => {
                const img = link.querySelector('img');
                if (!img) return;
                const isAvatar = img.classList.contains('post-avatar') ||
                                 img.classList.contains('reply_img') ||
                                 img.classList.contains('cell_img') ||
                                 img.classList.contains('people_cell_img') ||
                                 img.closest('.people_cell_img') ||
                                 img.closest('.search_row .img') ||
                                 img.classList.contains('ui_ownblock_img') ||
                                 img.classList.contains('post_field_user_image') ||
                                 img.classList.contains('feedback_image') ||
                                 img.closest('.feedback_image') ||
                                 img.id === 'userMenuAvatar' ||
                                 img.id === 'bigAvatar';
                if (isAvatar) img.src = response.url;
            });
        }

        if (!options.skipSavedLabel && window.vkifyShowSavedLabel && target) {
            const form = target.closest('form') || target.closest('.page_block');
            if (form) vkifyShowSavedLabel(form);
        }
    }

    window.vkifyApplyAvatarUploadPatches = applyAvatarUploadPatches;

    const dialogName = 'avatar_upload_step1';
    const page = window.Page ||= {};

    async function openOwnerPhoto(oid, file) {
        oid = Number(oid || window.openvk?.current_id);
        if (!Number.isSafeInteger(oid) || !oid || dialogOpen()) return;
        if (oid > 0 && oid !== Number(window.openvk?.current_id)) return;
        const source = location.href;
        await Promise.all([
            stManager.add(['css/media/owner_photo.css', 'js/utils/loader_utils.js']),
            vkify.loadAvatarCropper?.(),
        ]);
        if (location.href !== source || dialogOpen()) return;
        if (!window.Cropper || typeof CMessageBox !== 'function') throw new Error('Avatar editor unavailable');

        const clubId = oid < 0 ? -oid : null;
        const msg = new CMessageBox({
            unique_name: dialogName,
            title: tr('uploading_new_image'),
            body: `<div class="owner_photo_box">
                <div class="error" role="alert" hidden></div>
                <section id="owner_photo_upload">
                    <div class="owner_photo_content" id="owner_dropbox">
                        <p class="owner_photo_desc">${tr(clubId ? 'groups_avatar' : 'friends_avatar')}</p>
                        <div class="owner_photo_input_wrap">
                            <button type="button" id="owner_photo_input" class="button">${tr('browse')}</button>
                            <input type="file" accept="image/jpeg,image/png,image/gif,image/bmp" hidden>
                        </div>
                        <p class="owner_photo_desc">${tr('formats_avatar')}</p>
                    </div>
                    <div class="owner_photo_additional">
                        <div>${tr('troubles_avatar')}</div>
                        <a href="#" class="owner_photo_camera_open">${window.vkifylang?.webcam_selfie}</a>
                    </div>
                </section>
                <section id="owner_photo_edit" class="owner_photo_content" hidden>
                    <p class="owner_photo_desc">${tr(clubId ? 'selected_area_club' : 'selected_area_user')}</p>
                    <div class="owner_photo_controls">
                        <img class="owner_photo_img" alt="">
                        <div class="owner_photo_rotate_wrap">
                            <button type="button" class="owner_photo_rotate_left" aria-label="${window.vkifylang?.avatar_rotate_left || 'Rotate left'}"></button>
                            <button type="button" class="owner_photo_rotate_right" aria-label="${window.vkifylang?.avatar_rotate_right || 'Rotate right'}"></button>
                        </div>
                    </div>
                    <fieldset class="owner_photo_ratio">
                        <legend>${window.vkifylang?.avatar_crop_ratio || 'Aspect ratio'}</legend>
                        <div class="owner_photo_ratio_items">
                            ${[
                                ['', window.vkifylang?.avatar_crop_free || 'Free'],
                                [1, '1:1'], [2 / 3, '2:3'], [3 / 2, '3:2'], [16 / 9, '16:9'],
                            ].map(([value, label]) => `<label>
                                <input type="radio" name="avatar_crop_ratio" value="${value}" ${value === '' ? 'checked' : ''}>
                                <span class="button button_gray">${label}</span>
                            </label>`).join('')}
                        </div>
                    </fieldset>
                    <div class="owner_photo_actions">
                        <button type="button" id="owner_photo_done_edit" class="button">${tr('next')}</button>
                    </div>
                </section>
                <section id="owner_photo_crop" class="owner_photo_content" hidden>
                    <p class="owner_photo_desc">${tr(clubId ? 'selected_area_club' : 'selected_area_user')}</p>
                    <div class="owner_photo_crop_thumb">
                        <img class="owner_photo_crop_img" alt="">
                        <div class="owner_photo_previews">
                            <img class="owner_photo_preview100" alt="" width="100" height="100">
                            <img class="owner_photo_preview50" alt="" width="50" height="50">
                        </div>
                    </div>
                    <label class="checkbox">
                        <input type="checkbox" name="on_wall" checked>
                        <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                        <span>${tr('publish_on_wall')}</span>
                    </label>
                    <div class="owner_photo_actions">
                        <button type="button" id="owner_photo_done" class="button" aria-label="${tr('save')}">${tr('save')}</button>
                    </div>
                </section>
                <section id="owner_photo_camera" class="owner_photo_content" hidden>
                    <div class="owner_photo_webcam_wrap"><video class="owner_photo_webcam" autoplay muted playsinline></video></div>
                    <div class="owner_photo_actions">
                        <button type="button" class="button owner_photo_camera_take">${tr('save')}</button>
                    </div>
                </section>
            </div>`,
        });
        const node = msg.getNode().nodes[0];
        addClass(node, 'owner_photo_layer');
        const box = geByClass1('owner_photo_box', node);
        const [upload, edit, crop, camera] = box.querySelectorAll('section');
        const error = geByClass1('error', box);
        const input = upload.querySelector('input');
        const image = geByClass1('owner_photo_img', box);
        const ratios = geByClass1('owner_photo_ratio', edit);
        const aspectRatio = () => Number(ratios.querySelector('input:checked')?.value) || NaN;
        const save = crop.querySelector('#owner_photo_done');
        const next = edit.querySelector('#owner_photo_done_edit');
        const video = camera.querySelector('video');
        const cameraOpen = geByClass1('owner_photo_camera_open', box);
        const cameraTake = geByClass1('owner_photo_camera_take', box);
        cameraOpen.hidden = !navigator.mediaDevices?.getUserMedia;
        let cropper, imageUrl, rendered, pending, cameraRequest;

        function showStep(step) {
            for (const section of [upload, edit, crop, camera]) section.hidden = section !== step;
            error.hidden = true;
            if (step === upload) {
                msg.setBackTitle();
            } else {
                const title = tr(step === crop ? 'save_changes' : 'uploading_new_image');
                msg.setBackTitle(() => {
                    if (pending) return;
                    if (step === crop) {
                        showStep(edit);
                        return;
                    }
                    if (step === camera) stopCamera();
                    else {
                        clearImage();
                        ratios.querySelector('input').checked = true;
                    }
                    showStep(upload);
                    upload.querySelector('button').focus();
                }, title);
            }
        }

        function showError(message = tr('error_upload_failed')) {
            error.textContent = message;
            error.hidden = false;
        }

        function clearImage() {
            cropper?.destroy();
            cropper = null;
            image.onload = image.onerror = null;
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            imageUrl = null;
            image.removeAttribute('src');
            input.value = '';
        }

        function stopCamera() {
            cameraRequest = null;
            video.srcObject?.getTracks().forEach(track => track.stop());
            video.srcObject = null;
        }

        function selectFile(file) {
            if (!file || upload.hidden) return;
            const supported = /\.(jpe?g|png|gif|bmp)$/i.test(file.name) || /^image\/(?:jpeg|png|gif|bmp)$/i.test(file.type);
            if (!supported || file.size > 25 * 1024 * 1024) {
                input.value = '';
                return showError(tr('formats_avatar'));
            }
            clearImage();
            imageUrl = URL.createObjectURL(file);
            showStep(edit);
            next.disabled = true;
            image.onload = () => {
                image.onload = null;
                cropper = new window.Cropper(image, {
                    viewMode: 2, dragMode: 'move', background: false, guides: false, center: false,
                    aspectRatio: aspectRatio(),
                    ready: () => { next.disabled = false; },
                });
            };
            image.onerror = () => {
                clearImage();
                showStep(upload);
                showError();
            };
            image.src = imageUrl;
        }

        addEvent(upload.querySelector('button'), 'click', () => input.click());
        addEvent(input, 'change', () => selectFile(input.files[0]));
        addEvent(node, 'paste', event => selectFile(event.clipboardData?.files[0]));
        const drop = upload.querySelector('#owner_dropbox');
        addEvent(drop, 'dragover', event => {
            if (Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault();
        });
        addEvent(drop, 'drop', event => {
            event.preventDefault();
            selectFile(event.dataTransfer.files[0]);
        });
        addEvent(cameraOpen, 'click', async event => {
            event.preventDefault();
            showStep(camera);
            cameraTake.disabled = true;
            const request = {};
            cameraRequest = request;
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
                if (!node.isConnected || cameraRequest !== request) {
                    stream.getTracks().forEach(track => track.stop());
                    return;
                }
                video.srcObject = stream;
            } catch (_) {
                if (cameraRequest !== request) return;
                stopCamera();
                showStep(upload);
                showError();
            }
        });
        addEvent(video, 'loadeddata', () => { cameraTake.disabled = !video.srcObject; });
        addEvent(cameraTake, 'click', () => {
            if (!video.videoWidth || !video.videoHeight) return;
            cameraTake.disabled = true;
            const request = cameraRequest;
            const canvas = ce('canvas', { width: video.videoWidth, height: video.videoHeight });
            canvas.getContext('2d').drawImage(video, 0, 0);
            canvas.toBlob(blob => {
                if (!node.isConnected || cameraRequest !== request) return;
                stopCamera();
                showStep(upload);
                if (blob) selectFile(new File([blob], 'camera.jpg', { type: 'image/jpeg' }));
                else showError();
            }, 'image/jpeg');
        });
        addEvent(geByClass1('owner_photo_rotate_left', box), 'click', () => cropper?.rotate(-90));
        addEvent(geByClass1('owner_photo_rotate_right', box), 'click', () => cropper?.rotate(90));
        addEvent(ratios, 'change', () => cropper?.setAspectRatio(aspectRatio()));
        addEvent(next, 'click', () => {
            rendered = cropper?.getCroppedCanvas({ fillColor: '#fff', maxWidth: 4096, maxHeight: 4096 });
            if (!rendered?.width || !rendered.height) return showError();
            const preview = rendered.toDataURL('image/jpeg', 0.85);
            for (const img of crop.querySelectorAll('img')) img.src = preview;
            showStep(crop);
        });
        addEvent(save, 'click', async () => {
            if (pending || !rendered) return;
            pending = true;
            error.hidden = true;
            try {
                save.setAttribute('aria-busy', 'true');
                window.LoaderUtils?.showInButton(save);
                const blob = await new Promise(resolve => rendered.toBlob(resolve, 'image/jpeg', 0.92));
                if (!node.isConnected || location.href !== source) return;
                if (!blob) return showError();
                const data = new FormData();
                data.append('blob', blob, 'avatar.jpg');
                data.append('ajax', '1');
                data.append('on_wall', crop.querySelector('[name="on_wall"]').checked ? '1' : '0');
                data.append('hash', vkify.getCsrf());
                const response = await fetch(clubId ? `/club${clubId}/al_avatar` : '/al_avatars', { method: 'POST', body: data });
                const result = await response.json();
                if (!response.ok || result.success !== true || !result.url || !result.new_photo) {
                    if (node.isConnected) showError(result.flash?.message);
                    return;
                }
                if (!node.isConnected || location.href !== source) return;
                applyAvatarUploadPatches(result, { isGroup: Boolean(clubId), clubId, skipSavedLabel: true });
                msg.close();
            } catch (_) {
                if (node.isConnected) showError();
            } finally {
                pending = false;
                save.removeAttribute('aria-busy');
                window.LoaderUtils?.restoreButton(save);
            }
        });
        const exit = msg.__exitDialog.bind(msg);
        msg.__exitDialog = (...args) => {
            stopCamera();
            clearImage();
            rendered = null;
            return exit(...args);
        };
        if (file) selectFile(file);
    }

    function dialogOpen() {
        return window.messagebox_stack?.some(box => box.unique_name === dialogName);
    }

    vkify.onPageLifecycle('beforePageLeave', () => {
        window.messagebox_stack?.find(box => box.unique_name === dialogName)?.close();
    });

    page.ownerPhoto = oid => {
        openOwnerPhoto(oid).catch(() => window.fastError?.(tr('error_upload_failed')));
        return false;
    };

    page.ownerPhotoFast = oid => {
        if (dialogOpen()) return false;
        const input = ce('input', { type: 'file', accept: 'image/jpeg,image/png,image/gif,image/bmp' });
        input.onchange = () => {
            if (input.files[0]) openOwnerPhoto(oid, input.files[0]).catch(() => window.fastError?.(tr('error_upload_failed')));
        };
        input.click();
        return false;
    };

    function installAjaxPrefilter() {
        if (!window.$ || !$.ajaxPrefilter) return;

        $.ajaxPrefilter((options) => {
            const url = options.url;
            const isAvatars = url === '/al_avatars';
            const isClubAvatar = url && /^\/club\d+\/al_avatar$/.test(url);
            const isDeleteAvatar = url === '/delete_avatar' || (url && /^\/club\d+\/delete_avatar$/.test(url));
            if (!isAvatars && !isClubAvatar && !isDeleteAvatar) return;

            if (isDeleteAvatar) {
                const origDelSuccess = options.success;
                options.success = function(response, ...args) {
                    try {
                        if (typeof origDelSuccess === 'function') {
                            origDelSuccess.apply(this, [response, ...args]);
                        }
                    } catch (_) {}
                    if (response?.success && !response.has_new_photo) {
                        const avatarControls = document.querySelector(".avatar_controls");
                        if (avatarControls) avatarControls.style.display = "none";
                        document.querySelectorAll("#vkify_add_image, .add_image_text").forEach((el) => {
                            if (!el.classList.contains("_add_image")) {
                                el.style.display = "";
                            }
                        });
                    } else if (response?.success && response.new_photo) {
                        const avatarControls = document.querySelector(".avatar_controls");
                        if (avatarControls) {
                            avatarControls.querySelectorAll("[data-pe-action]").forEach((btn) => {
                                btn.dataset.photoId = String(response.new_photo);
                                if (response.url) {
                                    btn.dataset.src = response.url;
                                    btn.dataset.largeSrc = response.url;
                                }
                            });
                        }
                    }
                };
                return;
            }

            const isGroup = isClubAvatar;
            const clubMatch = isClubAvatar ? url.match(/^\/club(\d+)\/al_avatar$/) : null;
            const clubId = clubMatch ? Number(clubMatch[1]) : null;

            const origSuccess = options.success;
            options.success = function(response, ...args) {
                try {
                    if (typeof origSuccess === 'function') {
                        origSuccess.apply(this, [response, ...args]);
                    }
                } catch (_) {}
                applyAvatarUploadPatches(response, { isGroup, clubId });
            };
        });
    }

    function initAvatarUpload() {
        vkify.bindOnce('avatar-upload-ajax-prefilter', installAjaxPrefilter);

        vkify.bindOnce('avatar-upload-edit-v2', () => {
            document.addEventListener('click', (e) => {
                const peTarget = e.target.closest('.avatar_controls [data-pe-action]');
                if (peTarget) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    const action = peTarget.dataset.peAction;
                    let photoId = peTarget.dataset.photoId || '';
                    if (!photoId) {
                        const bigAva = document.querySelector('#bigAvatar');
                        const href = bigAva?.parentNode?.getAttribute?.('href') || '';
                        const m = href.match(/\/photo(-?\d+_\d+)/);
                        if (m) photoId = m[1];
                    }
                    if (!photoId) return;
                    const avatarBlock = peTarget.closest('.avatar_block');
                    const clubId = avatarBlock?.dataset?.club ? Number(avatarBlock.dataset.club) : null;
                    const src = peTarget.dataset.src || document.querySelector('#bigAvatar')?.src || '';
                    const largeSrc = peTarget.dataset.largeSrc || src;
                    const opts = { isAvatar: true, clubId, src, largeSrc };
                    if (action === 'spe' && typeof window.openVkStickersEditor === 'function') {
                        window.openVkStickersEditor(photoId, opts);
                    } else if (typeof window.openVkPhotoEditor === 'function') {
                        window.openVkPhotoEditor(photoId, opts);
                    }
                    return;
                }

                const target = e.target.closest('#vkify_add_image, #add_image, ._add_image, .add_image_text, ._edit_avatar_btn');
                if (!target || target.hasAttribute('data-owner-photo')) return;

                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();

                window.vkifyLastAvatarTarget = target;

                const avatarBlock = target.closest('.avatar_block');
                const groupId = (avatarBlock ? avatarBlock.dataset.club : null) || target.dataset.club || null;
                const chatId = (avatarBlock ? avatarBlock.dataset.chat : null) || target.dataset.chat || null;

                if (chatId) window.OpenAvatarUpdateDialogue?.(groupId || null, chatId);
                else page.ownerPhoto(groupId ? -Number(groupId) : undefined);
            }, true);
        });
    }

    vkify.onPage(initAvatarUpload);
})();
