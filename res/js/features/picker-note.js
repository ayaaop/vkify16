// ovk-equiv: Web/static/js/al_wall.js (__notesAttachment)
import { getPreRenderedHTML, buildUploadButton } from './picker-core.js';

const tr = window.tr;

export const NoteAdapter = {
    title: tr('select_note'),
    width: '340px',
    supportsClubToggle: false,
    perPage: 10,
    emptyMessage: tr('no_notes'),
    buttons: [tr('close')],
    callbacks: (picker) => [() => picker.close()],
    rowsClass: '',

    buildBody(preRendered) {
        const { itemsHTML, emptyHTML } = getPreRenderedHTML(preRendered, NoteAdapter.emptyMessage);
        return `<div class='attachment_selector'>
            ${buildUploadButton('create_note')}
            <div class="picker-content">
                <div class="picker-items notesInsert">${itemsHTML || emptyHTML}</div>
            </div>
        </div>`;
    },

    setupHandlers(picker) {
        const node = picker.msgbox.getNode();
        node.find('.ovk-diag-body').attr('style', 'height:335px;');

        node.on('click', '.picker-upload-btn', () => {
            picker.close();
            window.router.route('/notes/create');
        });

        // mobile: tap the row itself to mark it instead of the text button
        node.on('click', '.notesInsert [data-picker-id]', (e) => {
            if (!matchMedia('(max-width: 768px)').matches) return;
            if (u(e.target).closest('.picker-item-select, .attachAudio, a').length) return;
            const row = u(e.target).closest('[data-picker-id]');
            picker.handleItemSelect(row, row.attr('data-picker-id'));
        });
    },

    // biome-ignore lint/correctness/noUnusedFunctionParameters: interface
    async fetch(picker, signal) {
        const notes = await window.OVKAPI.call('notes.get', {
            user_id: window.openvk.current_id,
            count: NoteAdapter.perPage,
            offset: picker.page * NoteAdapter.perPage
        });

        if (!notes) return null;

        return {
            items: notes.items || [],
            hasMore: (picker.page + 1) * NoteAdapter.perPage < notes.count
        };
    },

    renderItem(picker, note) {
        const id = `${note.owner_id}_${note.id}`;
        const selected = picker.ensureSelected(id);

        return `<div class='display_flex_row _content ${selected ? 'selected' : ''}' data-picker-id="${id}" data-name='${escapeHtml(note.title)}'>
            <div class="media_check_btn_wrap picker-item-select"><div class="media_check_btn"></div></div>
            <div class="notes_titles" style='width: 73%;'>
                <div class="written">
                    <a href="${note.view_url}">${escapeHtml(note.title)}</a>
                    <small><span>${ovk_proc_strtr(escapeHtml(strip_tags(note.text)), 100)}</span></small>
                </div>
            </div>
            <div class="attachAudio picker-item-attach"><span>${selected ? tr('detach') : tr('attach')}</span></div>
        </div>`;
    },

    getItemData(row, id) {
        const name = row.attr('data-name') || '';
        const rawNoteId = String(id).split('_')[1] || id;
        return {
            type: 'note',
            id,
            alignment: 'vertical',
            html: `<div class="attachment_note">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 10"><polygon points="0 0 0 10 8 10 8 4 4 4 4 0 0 0"/><polygon points="5 0 5 3 8 3 5 0"/></svg>
                <div class='attachment_note_content'>
                    <span class="attachment_note_text">${tr('note')}</span>
                    <span class="attachment_note_name"><a href="javascript:void(showArticle(${rawNoteId}));">${ovk_proc_strtr(escapeHtml(name), 66)}</a></span>
                </div>
            </div>`
        };
    }
};

