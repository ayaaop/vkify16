// ovk-equiv: Web/static/js/al_wall.js (post composer attachment flows)
import { AttachmentPicker, ajloader } from './picker-core.js';
import { PhotoPicker } from './picker-photo.js';
import { VideoAdapter } from './picker-video.js';
import { AudioAdapter } from './picker-audio.js';
import { DocumentAdapter } from './picker-document.js';
import { NoteAdapter } from './picker-note.js';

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
            type === 'video' && vkify.ensureStyle('video_choose'),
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

vkify.bindOnce('pickerButtons', () => {
    const resolveForm = (el) => (el ? u(el).closest('form, #write') : u());

    document.addEventListener('click', async (e) => {
        const photo = e.target.closest('#__photoAttachment, .im-attach-photo');
        if (photo) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const club = Number(photo.dataset.club ?? 0);
            const picker = new PhotoPicker({ form: resolveForm(photo), club });
            await picker.open();
            return;
        }

        const video = e.target.closest('#__videoAttachment');
        if (video) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const club = Number(video.dataset.club ?? 0);
            await openPicker('video', resolveForm(video), club);
            return;
        }

        const audio = e.target.closest('#__audioAttachment');
        if (audio) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const club = Number(audio.dataset.club ?? 0);
            await openPicker('audio', resolveForm(audio), club);
            return;
        }

        const docBtn = e.target.closest('#__documentAttachment, .attach_document');
        if (docBtn) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const club = Number(docBtn.dataset.club ?? 0);
            await openPicker('document', resolveForm(docBtn), club);
            return;
        }

        const noteBtn = e.target.closest('#__notesAttachment, .attach_note');
        if (noteBtn) {
            e.preventDefault();
            e.stopImmediatePropagation();
            await openPicker('note', resolveForm(noteBtn));
            return;
        }
    }, true);

    u(document).on('click', '#_vkifyPlaylistAppendTracks', async (e) => {
        if (e.__vkifyHandled) return;
        e.__vkifyHandled = true;
        await openPicker('audio', u('.PE_wrapper'), 0, { playlistMode: true });
    });
});


})();
