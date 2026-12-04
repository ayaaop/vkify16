(function () {
    const vendor = '/assets/packages/static/openvk/js/node_modules/';
    const pending = new WeakSet();
    let busyCount = 0;
    async function withFeedback(target, action) {
        if (target && pending.has(target)) return;
        const previousBusy = target?.getAttribute('aria-busy');
        if (target) {
            pending.add(target);
            target.setAttribute('aria-busy', 'true');
        }
        if (++busyCount === 1) document.body.classList.add('vkify-interaction-loading');
        try {
            return await action();
        } finally {
            if (target) {
                pending.delete(target);
                if (previousBusy === null) target.removeAttribute('aria-busy');
                else target.setAttribute('aria-busy', previousBusy);
            }
            if (--busyCount === 0) document.body.classList.remove('vkify-interaction-loading');
        }
    }

    const loadCropper = () => stManager.add([
        vendor + 'cropperjs/dist/cropper.css',
        { url: vendor + 'cropperjs/dist/cropper.js', module: true },
    ]);
    vkify.loadAvatarCropper = () => withFeedback(null, loadCropper);
    const stockAvatar = window.OpenAvatarUpdateDialogue;
    if (typeof stockAvatar === 'function') {
        window.OpenAvatarUpdateDialogue = async function (...args) {
            const source = location.href;
            try {
                await withFeedback(null, loadCropper);
                if (source === location.href) return stockAvatar.apply(this, args);
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
        };
    }

    const loadMap = (geocoder = false) => stManager.add([
        vendor + 'leaflet/dist/leaflet.css',
        vendor + 'leaflet/dist/leaflet.js',
        ...(geocoder ? [
            vendor + 'leaflet-control-geocoder/dist/Control.Geocoder.css',
            vendor + 'leaflet-control-geocoder/dist/Control.Geocoder.js',
        ] : []),
    ]);
    const stockOpenGeo = window.openGeo;
    if (typeof stockOpenGeo === 'function') {
        window.openGeo = async function (...args) {
            const source = location.href;
            try {
                await withFeedback(null, () => loadMap());
                if (source === location.href) return stockOpenGeo.apply(this, args);
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
        };
    }

    function lazy(name, load, fallback, cancelEvent = false) {
        const entry = async function (...args) {
            if (cancelEvent) args[0]?.preventDefault?.();
            try {
                await load();
                if (cancelEvent && args[0]?.target?.isConnected === false) return;
                if (window[name] !== entry) return window[name].apply(this, args);
                throw new Error(name + ' did not register');
            } catch (error) {
                if (fallback) return fallback.apply(this, args);
                vkify.warn(error);
            }
        };
        window[name] = entry;
    }

    const editor = async () => {
        await stManager.add('css/media/pe.css');
        return stManager.add('js/media/pe.js');
    };
    lazy('openVkPhotoEditor', editor);
    lazy('openVkStickersEditor', editor);

    lazy('initGraffiti', () => stManager.add('js/media/graffiti.js'), window.initGraffiti);
    lazy('initVKGraffiti', () => stManager.add('js/media/graffiti.js'));
    lazy('vkifyGraffiti', () => stManager.add('js/media/graffiti.js'));
    window.initVKGraffiti.__vkifyIsGraffitiStub = true;
    window.vkifyGraffiti.__vkifyIsGraffitiStub = true;

    lazy('showAudioUploadPopup', () => stManager.add({ url: 'js/media/audio_upload.js', module: true }));
    lazy('openPlaylistComments', () => stManager.add({ url: 'js/media/audio_upload.js', module: true }));
    lazy('vkifyDocEdit', () => stManager.add('js/media/docs.js'), null, true);

    function lazyViewer(ViewerClass, method, files, canOpen) {
        const stockOpen = ViewerClass[method];
        ViewerClass[method] = async function openViewer(event, ...args) {
            event?.preventDefault();
            event?.stopPropagation();
            if (canOpen && !canOpen()) return;
            const target = event?.target?.closest?.('a, button, [role="button"]') || null;
            if (target && pending.has(target)) return;
            try {
                // Don't replace the entry point until its stylesheet is usable.
                await withFeedback(target, async () => {
                    await stManager.add(files[0]);
                    await stManager.add(files[1]);
                });
                if (ViewerClass[method] === openViewer) throw new Error(method + ' did not register');
            } catch (error) {
                vkify.warn(error);
                if (event?.target?.isConnected !== false) return stockOpen?.call(this, event, ...args);
                return;
            }
            if (event?.target?.isConnected !== false) return ViewerClass[method](event, ...args);
        };
    }

    if (typeof PostViewer !== 'undefined') {
        lazyViewer(PostViewer, 'openById', ['css/social/wkview.css', 'js/social/wkview.js']);
    }
    if (typeof LikersWindow !== 'undefined') {
        lazyViewer(LikersWindow, 'byTypeAndId', ['css/social/fansbox.css', 'js/social/fansbox.js'], vkify.requireAuth);
    }

    const picker = { url: 'js/composer/ui_media_selector.js', module: true };
    lazy('openAttachmentPicker', () => stManager.add(picker));

    const buttons = [
        ['photo', '#__photoAttachment, .im-attach-photo'],
        ['video', '#__videoAttachment'],
        ['audio', '#__audioAttachment'],
        ['document', '#__documentAttachment, .attach_document'],
        ['note', '#__notesAttachment, .attach_note'],
        ['audio', '#_vkifyPlaylistAppendTracks'],
    ];

    document.addEventListener('click', async event => {
        if (event.defaultPrevented || event.button || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const geo = event.target.closest?.('#__geoAttacher');
        if (geo && !window.L?.Control?.geocoder) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (pending.has(geo)) return;
            try {
                await withFeedback(geo, () => loadMap(true));
                if (geo.isConnected && window.L?.Control?.geocoder) geo.click();
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
            return;
        }
        const pollForm = event.target.closest?.('.attach_poll')?.closest('.post-buttons')?.closest('form');
        const videoDelete = event.target.closest?.('.video_thumb_action_delete[href*="/remove"]');
        if (pollForm?.querySelector('input[name="poll"]') || videoDelete) {
            event.preventDefault();
            event.stopImmediatePropagation();
            try {
                if (videoDelete) {
                    await stManager.add('js/media/video.js');
                    if (videoDelete.isConnected) await vkify.deleteVideoFromList(videoDelete);
                } else {
                    await stManager.add(['css/social/wkpoll.css', 'js/social/wkpoll.js']);
                    if (pollForm.isConnected) vkify.openPollEditor(pollForm);
                }
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
            return;
        }
        for (const [type, selector] of buttons) {
            const button = event.target.closest?.(selector);
            if (!button) continue;
            event.preventDefault();
            event.stopImmediatePropagation();
            const playlistMode = button.id === '_vkifyPlaylistAppendTracks';
            const form = playlistMode ? u('.PE_wrapper') : u(button).closest('form, #write');
            const club = Number(button.dataset.club ?? 0);
            try {
                await withFeedback(button, async () => {
                    await stManager.add(picker);
                    if (!button.isConnected) return;
                    if (type === 'photo') await new window.PhotoPicker({ form, club }).open();
                    else await window.openAttachmentPicker(type, form, club, { playlistMode });
                });
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
            return;
        }
    }, true);
})();
