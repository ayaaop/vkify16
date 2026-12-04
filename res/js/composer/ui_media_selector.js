// ovk-equiv: Web/static/js/al_wall.js (post composer attachment flows)
import { AttachmentPicker, ajloader } from './picker_core.js';
import { PhotoPicker } from './picker_photo.js';
import { VideoAdapter } from './picker_video.js';
import { AudioAdapter } from './picker_audio.js';
import { DocumentAdapter } from './picker_document.js';
import { NoteAdapter } from './picker_note.js';

(() => {
const tr = window.tr;

const adapters = {
    video: VideoAdapter,
    audio: AudioAdapter,
    document: DocumentAdapter,
    note: NoteAdapter
};

async function openPicker(type, form, club = 0, options = {}) {
    const adapter = adapters[type];
    if (!adapter) throw new Error(`Unknown attachment type: ${type}`);

    const picker = new AttachmentPicker({ type, form, club, adapter, playlistMode: !!options.playlistMode && type === 'audio' });
    const request = picker.requests.next();
    try {
        await ajloader.wrap(() => Promise.all([
            stManager.add(['css/composer/media_selector.css', ...(type === 'video' ? ['css/composer/video_choose.css'] : []),
                ...(type === 'document' ? ['css/composer/docs_choose.css'] : [])]),
            type === 'video' && stManager.add({ url: 'js/media/video_upload.js', module: true })
                .catch(vkify.warn),
            picker.prefetch(request.signal),
        ]));
        if (request.isCurrent()) picker.show();
    } catch (err) {
        if (!request.isCurrent()) return picker;
        console.error(`[AttachmentPicker] Error opening ${type} picker:`, err);
        NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
        picker.close();
    }
    return picker;
}

window.AttachmentPicker = AttachmentPicker;
window.PhotoPicker = PhotoPicker;
window.attachmentAdapters = adapters;
window.openAttachmentPicker = openPicker;

})();
