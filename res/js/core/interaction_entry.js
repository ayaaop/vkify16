(function () {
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

    lazy('showAudioUploadPopup', () => stManager.add('js/media/audio_upload.js'));
    lazy('vkifyDocEdit', () => stManager.add('js/media/docs.js'), null, true);

    function lazyViewer(ViewerClass, method, files, canOpen) {
        const stockOpen = ViewerClass[method];
        ViewerClass[method] = async function openViewer(event, ...args) {
            event?.preventDefault();
            event?.stopPropagation();
            if (canOpen && !canOpen()) return;
            try {
                // Don't replace the entry point until its stylesheet is usable.
                await stManager.add(files[0]);
                await stManager.add(files[1]);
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
                await stManager.add(picker);
                if (!button.isConnected) return;
                if (type === 'photo') await new window.PhotoPicker({ form, club }).open();
                else await window.openAttachmentPicker(type, form, club, { playlistMode });
            } catch (error) {
                vkify.warn(error);
                window.makeError?.(tr('error'));
            }
            return;
        }
    }, true);
})();
