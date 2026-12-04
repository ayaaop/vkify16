// ovk-equiv: Web/static/js/al_music.js (__audioAttachment)
import { attachToComposer } from './composer_attachments.js';
import { DEFAULT_PER_PAGE, buildUploadButton, buildSearchUI, renderPickerZero } from './picker_core.js';

const tr = window.tr;

async function fetchPlaylists(owner, isCurrent) {
    const pageSize = 50;
    const playlists = new Map();
    for (let offset = 0; isCurrent(); offset += pageSize) {
        const response = await window.OVKAPI.call('audio.getPlaylists', {
            owner_id: owner, offset, count: pageSize, drop_private: 0
        });
        if (!isCurrent()) break;
        if (!Array.isArray(response?.items)) throw new Error('Invalid audio playlists response');
        for (const playlist of response.items) {
            const id = Number(playlist?.id);
            if (playlist?.accessible && Number.isSafeInteger(id) && id > 0) {
                playlists.set(id, { id, title: String(playlist.title ?? ''), size: Number(playlist.size) || 0 });
            }
        }
        if (response.items.length < pageSize) break;
    }
    return [...playlists.values()];
}

export const AudioAdapter = {
    title: tr('select_audio'),
    width: '560px',
    supportsClubToggle: true,
    perPage: DEFAULT_PER_PAGE,
    emptyMessage: tr('no_audios_thisuser'),
    rowsClass: '',

    buildBody() {
        return `<div class="attachment_selector audio_pl_edit_box">
            ${buildUploadButton()}
            <div class="audios_tab_content ape_content_list">
                <div class="audios_search_container ape_search clear_fix">
                    ${buildSearchUI('header_search', 'text')}
                    <span class="audio_search_type picker-search-type" name="audio_search_type"></span>
                </div>
                <button type="button" id="ape_add_audios_from_playlists_btn" class="ape_add_pl_audios_btn" hidden>
                    ${window.vkifylang?.add_tracks_from_playlists || 'Add tracks from playlists'}
                </button>
                <div class="ape_playlist_browser" hidden>
                    ${buildSearchUI('header_search', 'text')}
                    <div class="ape_playlist_list"></div>
                </div>
                <div class="picker-content audiosInsert ape_item_list">
                    <div class="picker-items _ape_item_list"></div>
                </div>
            </div>
        </div>`;
    },

    setupHandlers(picker) {
        const node = picker.msgbox.getNode();
        const owner = Number(picker.getOwnerId());
        const browse = node.find('.ape_add_pl_audios_btn').first();
        const browser = node.find('.ape_playlist_browser').first();
        const list = node.find('.ape_playlist_list').first();
        const tracks = node.find('.picker-content').first();
        const searchRow = node.find('.audios_search_container').first();
        const search = searchRow.querySelector('.picker-search');
        const isCurrent = () => browse.isConnected && !picker.requests.isClosed &&
            picker.msgbox?.getNode().first() === node.first() && Number(picker.getOwnerId()) === owner;
        picker._audioPlaylists ??= new Map();
        const playlist = () => picker._audioPlaylists.get(owner);
        let view = playlist() ? 'playlist' : 'default';
        const catalogRequests = vkify.createRequestScope();
        let catalog;
        let filter = '';
        let lastPlaylistId = playlist()?.id;

        const showView = (next, focus = true) => {
            if (view === 'playlists' && next !== view) catalogRequests.next();
            view = next;
            browser.hidden = next !== 'playlists';
            tracks.hidden = next === 'playlists';
            searchRow.hidden = next !== 'default';
            browse.hidden = next !== 'default' || !window.OVKAPI?.call;
            const back = next === 'default' ? picker.msgbox.setBackTitle()
                : picker.msgbox.setBackTitle(goBack, next === 'playlists' ? tr('playlists') : playlist()?.title);
            if (focus) {
                node.find('.ovk-diag-body').first()?.scrollTo({ top: 0 });
                (next === 'default' ? browse : back).focus();
            }
        };
        const loadTracks = item => {
            if (item) picker._audioPlaylists.set(owner, item);
            else picker._audioPlaylists.delete(owner);
            clearTimeout(search._searchTimeout);
            search.querySelector('.ui_search_field').value = '';
            search.classList.add('ui_search_field_empty');
            window.uiSearch?.updateResetButton?.(search, '');
            picker.query = '';
            picker.page = 0;
            showView(item ? 'playlist' : 'default');
            picker.load();
        };
        const renderCatalog = () => {
            if (!catalog || view !== 'playlists') return;
            const matches = catalog.filter(item => item.title.toLocaleLowerCase().includes(filter));
            list.replaceChildren(...matches.map(item => {
                const row = ce('button', { type: 'button', className: 'ape_pl_item', 'data-playlist-id': String(item.id) });
                const inner = ce('span', { className: 'ape_pl_item_inner' });
                inner.append(ce('span', { className: 'ape_pl_title', textContent: item.title }),
                    ce('span', { className: 'ape_pl_size', textContent: String(item.size) }));
                row.append(inner);
                return row;
            }));
            if (!matches.length) {
                const key = filter ? 'no_results' : owner < 0 ? 'no_playlists_club' : 'no_playlists_thisuser';
                list.innerHTML = renderPickerZero(tr(key));
            }
        };
        const showCatalog = async () => {
            if (!isCurrent() || picker._switchingOwner) return;
            clearTimeout(search._searchTimeout);
            showView('playlists');
            if (catalog) {
                renderCatalog();
                list.querySelector(`[data-playlist-id="${lastPlaylistId}"]`)?.focus();
                return;
            }
            const request = catalogRequests.next();
            const canRender = () => request.isCurrent() && isCurrent() && view === 'playlists';
            list.innerHTML = '<div class="picker-loading" role="status"></div>';
            window.LoaderUtils?.show(list.firstElementChild, { theme: 'baw' });
            try {
                const result = await fetchPlaylists(owner, canRender);
                if (!canRender()) return;
                catalog = result;
                renderCatalog();
            } catch (_) {
                if (!canRender()) return;
                list.innerHTML = renderPickerZero(tr('error'));
                const retry = ce('button', { type: 'button', className: 'button button_gray', textContent: window.vkifylang?.retry || 'Try again' });
                retry.addEventListener('click', showCatalog);
                list.firstElementChild.append(retry);
            }
        };
        browse.addEventListener('click', showCatalog);
        function goBack() {
            if (!isCurrent() || picker._switchingOwner) return;
            if (view === 'playlist') showCatalog();
            else if (playlist()) loadTracks(null);
            else showView('default');
        }
        list.addEventListener('click', event => {
            if (!isCurrent() || picker._switchingOwner || view !== 'playlists') return;
            const row = event.target.closest('.ape_pl_item');
            const item = catalog?.find(entry => entry.id === Number(row?.dataset.playlistId));
            if (!item) return;
            lastPlaylistId = item.id;
            loadTracks(item);
        });
        const catalogSearch = browser.querySelector('.picker-search');
        catalogSearch.dataset.searchId = `audio_picker_playlists_${picker.msgbox.id}`;
        window.uiSearch?.init(catalogSearch, {
            onInput: query => {
                filter = query.trim().toLocaleLowerCase();
                renderCatalog();
            },
        });
        showView(view, false);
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
    async fetch(picker, signal, page = picker.page) {
        const owner = Number(picker.getOwnerId());
        const playlist = picker._audioPlaylists?.get(owner)?.id;
        const query = playlist ? '' : picker.query;
        const doc = await vkify.fetchAudioContext(playlist ? 'playlist_context' : query ? 'search_context' : 'entity_audios',
            playlist || owner, page + 1, { signal, query, type: picker._searchType });
        const pagesCount = Number(doc.querySelector('input[name="pagesCount"]')?.value || 0);
        return {
            items: Array.from(doc.querySelectorAll('.audioEmbed')),
            hasMore: page + 1 < pagesCount,
            count: Number(doc.querySelector('input[name="count"]')?.value || 0)
        };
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
