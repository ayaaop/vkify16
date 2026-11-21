// ovk-equiv: Web/static/js/al_docs.js (__documentAttachment)
import { attachToComposer } from './composer-attachments.js';
import { DEFAULT_PER_PAGE, getPreRenderedHTML, buildUploadButton, buildSearchUI } from './picker-core.js';

const tr = window.tr;

export const DocumentAdapter = {
    title: tr('select_doc'),
    width: '636px',
    supportsClubToggle: true,
    perPage: DEFAULT_PER_PAGE,
    emptyMessage: tr('no_documents'),
    buttons: [tr('close')],
    callbacks: (picker) => [() => picker.close()],
    rowsClass: '',

    buildBody(preRendered) {
        const { itemsHTML, emptyHTML } = getPreRenderedHTML(preRendered, DocumentAdapter.emptyMessage);
        return `<div class="docs_choose_wrap">
            ${buildUploadButton('upload_button', 'docs_choose_upload_area', 'docs_choose_upload_area_label')}
            <div class="docs_choose_search">
                ${buildSearchUI('search_by_documents')}
            </div>
            <div class="picker-content clear_fix docs_choose_content">
                <div class="picker-items docs_choose_rows">${itemsHTML || emptyHTML}</div>
            </div>
        </div>`;
    },

    setupHandlers(picker) {
        const node = picker.msgbox.getNode();

        node.on('click', '.picker-upload-btn', () => {
            const form = picker.form;
            const clubId = picker.club !== 0 && !picker.viewingUser ? Math.abs(picker.club) : NaN;
            picker.close();
            window.showDocumentUploadDialog?.("search", clubId, async (payload) => {
                if (!form?.length || !payload) return;
                if (typeof payload === 'string') {
                    const doc = new DOMParser().parseFromString(payload, 'text/html');
                    const mainItem = doc.querySelector('.docMainItem');
                    const id = mainItem?.dataset?.id || '';
                    if (mainItem && id) {
                        const clone = mainItem.cloneNode(true);
                        clone.querySelector('.doc_volume')?.remove();
                        attachToComposer(form, {
                            type: 'doc',
                            id,
                            alignment: 'vertical',
                            html: `<div class="attachment_doc">${clone.outerHTML}</div>`
                        });
                    }
                    return;
                }
                const docId = payload.id;
                if (!docId) return;
                try {
                    const res = await window.OVKAPI.call('docs.getById', { docs: docId });
                    const d = Array.isArray(res) ? res[0] : (res?.items?.[0] || null);
                    const fullId = d ? `${d.owner_id}_${d.id}${d.access_key ? `_${d.access_key}` : ''}` : docId;
                    const title = d?.title || docId;
                    const urlParts = String(fullId).split('_');
                    const keyQuery = urlParts[2] ? `?key=${urlParts[2]}` : '';
                    attachToComposer(form, {
                        type: 'doc',
                        id: fullId,
                        alignment: 'vertical',
                        html: `<div class="docMainItem attachment_doc attachment_note">
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 10"><polygon points="0 0 0 10 8 10 8 4 4 4 4 0 0 0"/><polygon points="5 0 5 3 8 3 5 0"/></svg>
                            <div class='attachment_note_content'>
                                <span class="attachment_note_text">${tr("document")}</span>
                                <span class="attachment_note_name"><a href="/doc${urlParts[0]}_${urlParts[1]}${keyQuery}">${ovk_proc_strtr(escapeHtml(title), 50)}</a></span>
                            </div>
                        </div>`
                    });
                } catch (_) {}
            }, form);
        });
    },

    async fetch(picker, signal) {
        const fd = new FormData();
        fd.append("context", picker.query ? "search" : "list");
        fd.append("hash", window.router?.csrf || u("meta[name=csrf]").attr("value"));
        if (picker.query) fd.append("ctx_query", picker.query);

        const sourceArg = picker.viewingUser ? "" : (picker.club !== 0 ? picker.club : "");
        const response = await fetch(`/docs${sourceArg}?picker=1&p=${picker.page + 1}`, { method: "POST", body: fd, signal });
        const doc = new DOMParser().parseFromString(await response.text(), "text/html");

        const pagesCount = Number(doc.querySelector("input[name='pagesCount']")?.value || 0);
        const count = Number(doc.querySelector("input[name='count']")?.value || 0);

        return {
            items: Array.from(doc.querySelectorAll("._content")),
            hasMore: picker.page < pagesCount - 1,
            count
        };
    },

    renderItem(picker, docEl) {
        const id = docEl.dataset.attachmentdata;
        const selected = picker.ensureSelected(id);

        return `<div class='document_attachment_header docs_item ${selected ? 'selected' : ''}' data-picker-id="${id}" 
                    data-name="${escapeHtml(docEl.dataset.name || '')}">
            <div class="attachDocument docs_choose_attach picker-item-attach"><span>${selected ? tr("detach") : tr("attach")}</span></div>
            <div class='document_content'>${docEl.outerHTML}</div>
        </div>`;
    },

    getItemData(row, id) {
        const docItem = row.find('.docMainItem').nodes[0];
        if (docItem) {
            const clone = docItem.cloneNode(true);
            clone.querySelector('.doc_volume')?.remove();
            return {
                type: 'doc',
                id,
                alignment: 'vertical',
                html: `<div class="attachment_doc">${clone.outerHTML}</div>`
            };
        }
        const name = row.attr('data-name') || '';
        const urlParts = (id || '').split("_");
        return {
            type: 'doc',
            id,
            alignment: 'vertical',
            html: `<div class="docMainItem attachment_doc attachment_note">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 10"><polygon points="0 0 0 10 8 10 8 4 4 4 4 0 0 0"/><polygon points="5 0 5 3 8 3 5 0"/></svg>
                <div class='attachment_note_content'>
                    <span class="attachment_note_text">${tr("document")}</span>
                    <span class="attachment_note_name"><a href="/doc${urlParts[0]}_${urlParts[1]}${urlParts[2] ? `?key=${encodeURIComponent(urlParts[2])}` : ''}">${ovk_proc_strtr(escapeHtml(name), 50)}</a></span>
                </div>
            </div>`
        };
    }
};
