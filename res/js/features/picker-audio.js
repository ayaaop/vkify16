// ovk-equiv: Web/static/js/al_music.js (__audioAttachment)
import { attachToComposer } from './composer-attachments.js';
import { DEFAULT_PER_PAGE, getPreRenderedHTML, buildUploadButton, buildSearchUI } from './picker-core.js';

const tr = window.tr;

export const AudioAdapter = {
    title: tr('select_audio'),
    width: '560px',
    supportsClubToggle: true,
    perPage: DEFAULT_PER_PAGE,
    emptyMessage: tr('no_audios_thisuser'),
    buttons: [tr('close')],
    callbacks: (picker) => [() => picker.close()],
    rowsClass: '',

    buildBody(preRendered) {
        const { itemsHTML, emptyHTML } = getPreRenderedHTML(preRendered, AudioAdapter.emptyMessage);
        return `<div class="attachment_selector audio_pl_edit_box">
            ${buildUploadButton()}
            <div class="audios_tab_content ape_content_list">
                <div class="audios_search_container ape_search clear_fix">
                    ${buildSearchUI('header_search', 'text')}
                    <span class="audio_search_type picker-search-type" name="audio_search_type"></span>
                </div>
                <div class="picker-content audiosInsert ape_item_list">
                    <div class="picker-items _ape_item_list">${itemsHTML || emptyHTML}</div>
                </div>
            </div>
        </div>`;
    },

    setupHandlers(picker) {
        const node = picker.msgbox.getNode();
        picker._searchType = 'by_name';

        node.on('click', '.picker-upload-btn', () => {
            const form = picker.form;
            const playlistMode = picker.playlistMode;
            picker.close();
            window.showAudioUploadPopup?.({
                ownerId: picker.getOwnerId(),
                targetForm: form,
                playlistMode,
                onUploaded: (newAudioEmbeds) => {
                    form?.closest?.('.model_content_textarea')?.addClass('shown');
                    newAudioEmbeds.forEach(audioEl => {
                        const id = audioEl.getAttribute('data-prettyid') || audioEl.getAttribute('data-realid') || audioEl.getAttribute('data-id');
                        attachToComposer(form, {
                            type: 'audio',
                            id,
                            html: audioEl.outerHTML,
                            alignment: 'vertical'
                        }, playlistMode);
                    });
                }
            });
        });

        new vkify.InlineDropdown(node.find('.picker-search-type').nodes[0], {
            items: [['by_name', tr('by_name')], ['by_performer', tr('by_performer')]],
            withArrow: true,
            portal: window.isMobile?.(),
            selected: 'by_name',
            onSelect: async (value) => {
                picker._searchType = value;
                picker.page = 0;
                await picker.load();
                picker._infiniteScroll?.reset();
            }
        });

        // mobile: tap the row itself to mark it instead of the text button;
        // stopPropagation keeps stock's document-level .status handler from playing the track
        node.on('click', '.audio_attachment_header', (e) => {
            if (!matchMedia('(max-width: 768px)').matches) return;
            if (u(e.target).closest('.picker-item-select, .attachAudio, .playerButton, .mini_timer, .subTracks, a').length) return;
            e.preventDefault();
            e.stopPropagation();
            const row = u(e.target).closest('.audio_attachment_header');
            picker.handleItemSelect(row, row.attr('data-picker-id'));
        });
    },

    // biome-ignore lint/correctness/noUnusedFunctionParameters: interface
    async fetch(picker, signal) {
        const PlayersSearcher = window.playersSearcher || (typeof playersSearcher !== 'undefined' ? playersSearcher : null);
        if (!PlayersSearcher) throw new Error('playersSearcher not available');

        return new Promise((resolve, reject) => {
            const onAbort = () => reject(new DOMException('Audio load cancelled', 'AbortError'));
            if (signal?.aborted) return onAbort();
            signal?.addEventListener('abort', onAbort, { once: true });
            const settle = (callback, result) => {
                signal?.removeEventListener('abort', onAbort);
                callback(result);
            };
            const searcher = new PlayersSearcher("entity_audios", picker.getOwnerId());
            if (picker.query) {
                searcher.context_type = "search_context";
                searcher.query = picker.query;
                searcher.searchType = picker._searchType || 'by_name';
            }

            searcher.successCallback = (response, ctx) => {
                const doc = new DOMParser().parseFromString(response, "text/html");
                const pagesCount = Number(doc.querySelector("input[name='pagesCount']")?.value || 0);
                const count = Number(doc.querySelector("input[name='count']")?.value || 0);

                settle(resolve, {
                    items: Array.from(doc.querySelectorAll(".audioEmbed")),
                    hasMore: ctx.page < pagesCount,
                    count
                });
            };
            searcher.errorCallback = () => settle(reject, new Error('Audio load failed'));
            try {
                searcher.movePage(picker.page + 1);
            } catch (err) {
                settle(reject, err);
            }
        });
    },

    renderItem(picker, audioEl) {
        const id = picker.playlistMode ? audioEl.dataset.realid : audioEl.dataset.prettyid;
        const selected = picker.ensureSelected(id);

        return `<div class="ape_audio_item_wrap _ape_audio_item audio_attachment_header ${selected ? 'selected' : ''}" data-picker-id="${id}">
            <div class="media_check_btn_wrap picker-item-select"><div class="media_check_btn"></div></div>
            <div class="ape_audio_item_inner player_part">${audioEl.outerHTML}</div>
            <div class="ape_attach attachAudio picker-item-attach"><span>${selected ? tr("detach") : tr("attach")}</span></div>
        </div>`;
    },

    getItemData(row, id) {
        return {
            type: 'audio',
            id,
            html: row.find('.player_part').html(),
            alignment: 'vertical'
        };
    }
};
