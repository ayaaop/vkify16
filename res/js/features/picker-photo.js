// ovk-equiv: Web/static/js/al_wall.js (__photoAttachment)
import { MAX_ATTACHMENTS, getAttachedCount, canAttach } from './composer-attachments.js';
import { AttachmentPickerBase, ajloader, renderPickerZero, buildUploadButton } from './picker-core.js';

const tr = window.tr;
const CF = window.ContentFetcher;
const LoaderUtils = window.LoaderUtils;

const renderAlbumHTML = (album) => {
    const cover = album.thumb_src || '';
    const noCover = !cover;
    return `
    <div class="page_album_row photos_album ${noCover ? 'photos_album_no_cover' : ''} ${album.description ? 'photos_album_w_description' : ''}">
        <a href="javascript:void(0)" class="picker-album photos_choose_album_row photos_album_thumb" data-album-id="${album.id}">
            ${cover ? `<img class="photos_album_cover" src="${escapeHtml(cover)}" alt="" loading="lazy">` : ''}
            <div class="photos_album_title_wrap">
                <div class="photos_album_title"><span class="page_album_title_text">${escapeHtml(album.title)}</span><span class="photos_album_counter">${album.size}</span></div>
                ${album.description ? `<div class="photos_album_description_wrap"><div class="photos_album_description">${escapeHtml(album.description)}</div></div>` : ''}
            </div>
        </a>
    </div>`;
};

const PHOTO_PER_PAGE = 16;
const ALBUMS_PER_PAGE = 2;

const renderPhotoItem = (photo, isSelected) => {
    const baseId = `${photo.owner_id}_${photo.id}`;
    const key = photo.access_key || '';
    const fullId = baseId + (key ? `_${key}` : '');
    const pageUrl = baseId + (key ? `?key=${key}` : '');
    const bestSize = photo.sizes?.[4] || photo.sizes?.[3] || photo.sizes?.[2] || photo.sizes?.[1] || photo.sizes?.[0];
    const maxSize = photo.sizes?.[9] || photo.sizes?.[photo.sizes.length - 1] || bestSize;
    const thumb = bestSize?.url || '';
    const preview = maxSize?.url || thumb;
    const fullsize = maxSize?.url || thumb;
    const w = maxSize?.width || bestSize?.width || photo.width || 0;
    const h = maxSize?.height || bestSize?.height || photo.height || 0;
    return `<a class="photos_choose_row picker-item-attach ${isSelected ? 'selected' : ''}" href="javascript:void(0)" 
               data-picker-id="${fullId}" data-key="${key}" data-page-url="${pageUrl}" data-preview="${preview}" data-fullsize="${fullsize}" data-width="${w}" data-height="${h}">
        <div class="photo_row_img" style="background-image: url('${thumb}')"></div>
        <div class="photos_choose_row_bg"></div>
        <div class="media_check_btn_wrap picker-item-select"><div class="media_check_btn"></div></div>
    </a>`;
};

const renderPhotosGrid = (photos, picker, hasMore, page) => {
    if (!photos?.length) return renderPickerZero(tr('is_x_photos_zero'), 'photo');
    const itemsHtml = photos.map(p => {
        const fullId = `${p.owner_id}_${p.id}` + (p.access_key ? `_${p.access_key}` : '');
        return renderPhotoItem(p, picker.isSelected(fullId));
    }).join('');
    const showMoreHtml = hasMore ? `<div class="show_more button button_gray picker-show-more" data-page="${page + 1}">${tr('show_more')}</div>` : '';
    return `<div class="photos_choose_rows">${itemsHtml}</div>${showMoreHtml}`;
};

const renderAlbumsGrid = (albums, hasMore) => {
    if (!albums?.items?.length) return renderPickerZero(tr('albums_zero'), 'photo');
    const itemsHtml = albums.items.map(renderAlbumHTML).join('');
    const showMoreHtml = hasMore ? `<div class="show_more button button_gray picker-albums-more">${tr('show_more')}</div>` : '';
    return `<div id="photos_choose_album_rows" class="photos_choose_album_rows">${itemsHtml}</div>${showMoreHtml}`;
};

const fetchAlbums = async (ownerId, page = 0) => {
    return await window.OVKAPI.call('photos.getAlbums', {
        owner_id: ownerId,
        need_covers: 1,
        photo_sizes: 1,
        need_system: 1,
        count: ALBUMS_PER_PAGE,
        offset: page * ALBUMS_PER_PAGE
    });
};

const fetchPhotos = async (ownerId, albumId, page = 0, rev = false) => {
    const params = { owner_id: ownerId, photo_sizes: 1, count: PHOTO_PER_PAGE, offset: page * PHOTO_PER_PAGE };
    if (albumId) {
        params.album_id = albumId;
        if (rev) params.rev = 1;
    }
    const method = albumId ? 'photos.get' : 'photos.getAll';
    const result = await window.OVKAPI.call(method, params);
    if (!result) return { items: [], hasMore: false, count: 0 };
    return { items: result.items || [], hasMore: (page + 1) * PHOTO_PER_PAGE < result.count, count: result.count };
};

class PhotoMainView {
    constructor(picker) {
        this.picker = picker;
        this.albums = null;
        this.photos = null;
        this.albumsPage = 0;
        this.photosPage = 0;
    }

    get showRecentPhotos() { return true; }
    get ownerId() { return this.picker.getOwnerId(); }

    async prefetch() {
        const albumsPromise = fetchAlbums(this.ownerId, 0);
        const [albums, photos] = await Promise.all([albumsPromise, fetchPhotos(this.ownerId, null, 0)]);
        this.albums = albums;
        this.photos = photos;
    }

    buildBody() {
        const albumsHtml = renderAlbumsGrid(this.albums, this.albums && (this.albumsPage + 1) * ALBUMS_PER_PAGE < this.albums.count);
        const photosHtml = this.showRecentPhotos ? renderPhotosGrid(this.photos?.items, this.picker, this.photos?.hasMore, this.photosPage) : '';
        return `<div id="photos_choose_wrap" class="attachment_selector">
            <input type="file" multiple accept="image/*" class="picker-upload-input" style="display:none">
            ${this.showRecentPhotos ? `<div id="photos_choose_upl" class="photos_choose_upload_area_cont">${buildUploadButton('upload_button', 'photos_choose_upload_area photos_choose_upload_area_tickets', 'photos_choose_upload_area_label')}</div>` : ''}
            <div id='attachment_insert' style='height: unset; padding: 0'>
                <div id='albums_content' class="photos_container_albums">${albumsHtml}</div>
                ${this.showRecentPhotos ? `<div id='photos_content'>${photosHtml}</div>` : ''}
            </div>
        </div>`;
    }

    setupHandlers(node) {
        const viewNode = node.find('.ovk-diag-body .attachment_selector');
        if (this.showRecentPhotos) {
            viewNode.on('click', '.picker-upload-btn', () => viewNode.find('.picker-upload-input').nodes[0]?.click());
            viewNode.on('change', '.picker-upload-input', (e) => {
                if (e.target.files?.length) {
                    this.uploadFiles(e.target.files);
                    this.picker.close();
                }
            });
            this._setupDragDrop(node);
        }

        viewNode.on('click', '.picker-album', async (e) => {
            e.preventDefault();
            const albumEl = u(e.currentTarget);
            const albumId = Number(albumEl.attr('data-album-id'));
            const title = albumEl.find('.page_album_title_text').nodes[0]?.textContent?.trim() || tr('select_photo');
            await this.picker.switchToAlbumView(albumId, title);
        });

        viewNode.on('click', '.picker-albums-more', async (e) => {
            e.preventDefault();
            const target = u(e.currentTarget);
            if (target.hasClass('lagged')) return;
            target.addClass('lagged');
            const nextPage = this.albumsPage + 1;
            try {
                const moreAlbums = await fetchAlbums(this.ownerId, nextPage);
                if (!viewNode.nodes[0]?.isConnected || this.picker._currentView !== this) return;
                this.albumsPage = nextPage;
                this.albums.items.push(...moreAlbums.items);
                const container = viewNode.find('#albums_content');
                const rows = container.find('.photos_choose_album_rows');
                rows.append(moreAlbums.items.map(renderAlbumHTML).join(''));
                container.find('.picker-albums-more').remove();
                if ((this.albumsPage + 1) * ALBUMS_PER_PAGE < moreAlbums.count) {
                    container.append(`<div class="show_more button button_gray picker-albums-more">${tr('show_more')}</div>`);
                }
            } catch (err) {
                console.error('[PhotoMainView] Failed to load albums:', err);
            } finally {
                target.removeClass('lagged');
            }
        });

        if (this.showRecentPhotos) {
            this._photosScroller = CF.infiniteScroll('.picker-show-more', {
                container: () => viewNode.find('#photos_content'),
                load: async (page, signal) => {
                    const nextPage = this.photosPage + 1;
                    return fetchPhotos(this.ownerId, null, nextPage);
                },
                render: (result, container) => {
                    if (this.picker._currentView !== this) return;
                    this.photosPage++;
                    this.photos.items.push(...result.items);
                    this.photos.hasMore = result.hasMore;
                    this.photos.count = result.count;
                    const rows = container.find('.photos_choose_rows');
                    rows.append(result.items.map(p => {
                        const fullId = `${p.owner_id}_${p.id}` + (p.access_key ? `_${p.access_key}` : '');
                        return renderPhotoItem(p, this.picker.isSelected(fullId));
                    }).join(''));
                    container.find('.picker-show-more').remove();
                    if (result.hasMore) {
                        container.append(`<div class="show_more button button_gray picker-show-more" data-page="${this.photosPage + 1}">${tr('show_more')}</div>`);
                    }
                },
                hasMore: (result) => result.hasMore,
                onError: (err) => console.error('[PhotoMainView] Failed to load photos:', err)
            });
        }
    }

    disconnectScrollers() {
        this._photosScroller?.disconnect();
        this._photosScroller = null;
    }

    _setupDragDrop(node) {
        const dropTarget = node.find('.attachment_selector').nodes[0];
        if (!dropTarget) return;
        let dragDepth = 0;
        const isFileDrag = (e) => e?.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
        const getImageFiles = (e) => Array.from(e?.dataTransfer?.files || []).filter(f => f && (f.type?.startsWith('image/') || /\.(jpe?g|png|gif|webp)$/i.test(f.name)));
        const setDragState = (on) => node[on ? 'addClass' : 'removeClass']('ovk-photo-dragover');

        dropTarget.addEventListener('dragenter', (e) => { if (isFileDrag(e)) { e.preventDefault(); e.stopPropagation(); dragDepth++; setDragState(true); } });
        dropTarget.addEventListener('dragover', (e) => { if (isFileDrag(e)) { e.preventDefault(); e.stopPropagation(); try { e.dataTransfer.dropEffect = 'copy'; } catch {} setDragState(true); } });
        dropTarget.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) setDragState(false); });
        dropTarget.addEventListener('drop', (e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault(); e.stopPropagation(); dragDepth = 0; setDragState(false);
            const files = getImageFiles(e);
            if (!files.length) return;
            const current = getAttachedCount(this.picker.form);
            const allowed = Math.max(0, MAX_ATTACHMENTS - current);
            if (!allowed) { canAttach(this.picker.form, 1); return; }
            this.uploadFiles(files.slice(0, allowed));
            this.picker.close();
        });
    }

    uploadFiles(files) {
        const composer = this.picker.form?.closest?.('#write');
        const root = composer?.nodes?.[0];
        const groupMode = root && !this.picker.viewingUser && this.picker.club;
        const previousId = root?.dataset.id;
        const previousOid = root?.dataset.oid;
        const hadClubClass = root?.classList.contains('textarea_club');
        // OpenVK's uploader reads these fields synchronously before sending the request.
        if (groupMode) {
            root.classList.add('textarea_club');
            root.dataset.oid = String(-Math.abs(this.picker.club));
            root.dataset.id = root.dataset.oid;
        }
        try {
            Array.from(files).forEach(file => window.__uploadToTextarea?.(file, this.picker.form));
        } finally {
            if (groupMode) {
                if (!hadClubClass) root.classList.remove('textarea_club');
                if (previousOid === undefined) delete root.dataset.oid;
                else root.dataset.oid = previousOid;
                if (previousId === undefined) delete root.dataset.id;
                else root.dataset.id = previousId;
            }
        }
    }

    getState() {
        return {
            albums: this.albums,
            photos: this.photos,
            albumsPage: this.albumsPage,
            photosPage: this.photosPage
        };
    }

    restoreState(state) {
        if (state) {
            this.albums = state.albums;
            this.photos = state.photos;
            this.albumsPage = state.albumsPage || 0;
            this.photosPage = state.photosPage || 0;
        }
    }
}

class PhotoAlbumView {
    constructor(picker, albumId, title) {
        this.picker = picker;
        this.albumId = albumId;
        this.title = title;
        this.photos = null;
        this.page = 0;
    }

    get ownerId() { return this.picker.getOwnerId(); }

    async prefetch() {
        this.photos = await fetchPhotos(this.ownerId, this.albumId, 0, true);
    }

    buildBody() {
        const photosHtml = renderPhotosGrid(this.photos?.items, this.picker, this.photos?.hasMore, this.page);
        return `<div id="photos_choose_wrap" class="attachment_selector">
            <div id='attachment_insert' style='height: unset; padding: 0'>
                <div id='photos_content'>${photosHtml}</div>
            </div>
        </div>`;
    }

    setupHandlers(node) {
        const viewNode = node.find('.ovk-diag-body .attachment_selector');
        this._photosScroller = CF.infiniteScroll('.picker-show-more', {
            container: () => viewNode.find('#photos_content'),
            load: async (page, signal) => {
                const nextPage = this.page + 1;
                return fetchPhotos(this.ownerId, this.albumId, nextPage, true);
            },
            render: (result, container) => {
                if (this.picker._currentView !== this) return;
                this.page++;
                const rows = container.find('.photos_choose_rows');
                rows.append(result.items.map(p => {
                    const fullId = `${p.owner_id}_${p.id}` + (p.access_key ? `_${p.access_key}` : '');
                    return renderPhotoItem(p, this.picker.isSelected(fullId));
                }).join(''));
                container.find('.picker-show-more').remove();
                if (result.hasMore) {
                    container.append(`<div class="show_more button button_gray picker-show-more" data-page="${this.page + 1}">${tr('show_more')}</div>`);
                }
            },
            hasMore: (result) => result.hasMore,
            onError: (err) => console.error('[PhotoAlbumView] Failed to load photos:', err)
        });
    }

    disconnectScrollers() {
        this._photosScroller?.disconnect();
        this._photosScroller = null;
    }

}

export class PhotoPicker extends AttachmentPickerBase {
    constructor(options) {
        super({ ...options, type: 'photo' });
        this._mainViewState = { user: null, group: null };
        this._currentView = null;
        this._navigating = false;
    }

    _getItemData(row, id) {
        const key = row.attr('data-key') || '';
        return {
            type: 'photo',
            id,
            page_url: row.attr('data-page-url') || id,
            key,
            preview: row.attr('data-preview'),
            fullsize_url: row.attr('data-fullsize'),
            width: Number(row.attr('data-width')) || 0,
            height: Number(row.attr('data-height')) || 0
        };
    }

    async open() {
        if (this._navigating) return;
        this._navigating = true;
        try {
            await ajloader.wrap(async () => {
                await vkify.ensureStyle('photos_add');
                if (!this.requests.isClosed) await this._showMainView();
            });
        } catch (err) {
            if (!this.requests.isClosed && err?.name !== 'AbortError') {
                NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
            }
            this.close();
        } finally {
            this._navigating = false;
        }
    }

    showHeaderLoading(node) {
        const header = node?.querySelector('.ovk-diag-head');
        if (header?.querySelector('.toggle_link')) return this.showOwnerLoading();
        const progress = header ? LoaderUtils.show(header, { size: 'small', theme: 'baw' }) : null;
        return () => progress?.remove();
    }

    _mountView(view, title) {
        this._currentView?.disconnectScrollers?.();
        this._currentView = view;

        if (!this.msgbox || !this.msgbox.getNode()?.nodes?.[0]?.isConnected) {
            this._showMessageBox(view, title);
            return;
        }

        const node = this.msgbox.getNode();
        const head = node.find('.ovk-diag-head');
        const closeBtn = head.find('.ovk-diag-head-close').nodes[0];
        const applyBtn = head.find('.ovk-diag-head-apply').nodes[0];
        head.html('');
        if (view instanceof PhotoAlbumView) {
            const label = title || tr('paginator_back');
            const backEl = document.createElement('div');
            backEl.className = 'back picker-header-back';
            backEl.setAttribute('role', 'button');
            backEl.setAttribute('tabindex', '0');
            backEl.setAttribute('aria-label', tr('back'));
            const backIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            backIcon.setAttribute('class', 'mobileonly');
            backIcon.setAttribute('viewBox', '0 0 28 28');
            backIcon.setAttribute('width', '28');
            backIcon.setAttribute('height', '28');
            backIcon.setAttribute('fill', 'currentColor');
            backIcon.innerHTML = '<use href="#arrow-left-outline-28"></use>';
            const backLabel = document.createElement('span');
            backLabel.className = 'picker-header-back-label';
            backLabel.textContent = label;
            backEl.append(backIcon, backLabel);
            const titleSpan = document.createElement('span');
            titleSpan.className = 'ovk-diag-head-title picker-title-text mobileonly';
            titleSpan.textContent = label;
            head.nodes[0]?.append(backEl, titleSpan);
        } else {
            const titleSpan = document.createElement('span');
            titleSpan.className = 'ovk-diag-head-title picker-title-text';
            titleSpan.textContent = title;
            head.nodes[0]?.appendChild(titleSpan);
        }
        if (closeBtn) head.nodes[0]?.appendChild(closeBtn);
        if (applyBtn) head.nodes[0]?.appendChild(applyBtn);
        if (this.club !== 0 && view instanceof PhotoMainView) {
            this.addClubToggleLink();
        }

        const body = node.find('.ovk-diag-body');
        body.html(view.buildBody());
        if (body.nodes[0]) body.nodes[0].scrollTop = 0;

        this._lastSelectedEl = null;
        view.setupHandlers(node);
        this.updateAttachButton();
    }

    async _showMainView() {
        const request = this.requests.next();
        const currentNode = this.msgbox?.getNode()?.nodes?.[0];
        const view = new PhotoMainView(this);
        const stateKey = this.viewingUser ? 'user' : 'group';
        if (this._mainViewState[stateKey]) {
            view.restoreState(this._mainViewState[stateKey]);
        } else {
            const hideLoading = this.showHeaderLoading(currentNode);
            try {
                await view.prefetch();
            } finally {
                hideLoading();
            }
        }
        if (!request.isCurrent() || (currentNode && !currentNode.isConnected)) return;
        this._mainViewState[stateKey] = view.getState();
        this._mountView(view, tr('select_photo'));
    }

    async switchToAlbumView(albumId, title) {
        if (this._navigating) return;
        this._navigating = true;
        const currentNode = this.msgbox?.getNode()?.nodes?.[0];
        if (this._currentView instanceof PhotoMainView) {
            const stateKey = this.viewingUser ? 'user' : 'group';
            this._mainViewState[stateKey] = this._currentView.getState();
        }
        const hideLoading = this.showHeaderLoading(currentNode);
        const request = this.requests.next();
        try {
            const view = new PhotoAlbumView(this, albumId, title);
            await view.prefetch();
            if (request.isCurrent() && currentNode?.isConnected) this._mountView(view, title);
        } catch (err) {
            if (request.isCurrent() && currentNode?.isConnected) NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
        } finally {
            hideLoading();
            this._navigating = false;
        }
    }

    async switchToMainView() {
        if (this._navigating) return;
        this._navigating = true;
        const currentNode = this.msgbox?.getNode()?.nodes?.[0];
        try {
            await this._showMainView();
        } catch (err) {
            if (currentNode?.isConnected) NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
        } finally {
            this._navigating = false;
        }
    }

    async toggleContext() {
        if (this._navigating) return;
        this._navigating = true;
        const currentNode = this.msgbox?.getNode()?.nodes?.[0];
        if (this._currentView instanceof PhotoMainView) {
            const stateKey = this.viewingUser ? 'user' : 'group';
            this._mainViewState[stateKey] = this._currentView.getState();
        }
        const previousOwner = this.viewingUser;
        const previousSelected = this.selected;
        const previousSelectedData = this.selectedData;
        const previousLastSelectedEl = this._lastSelectedEl;
        this.selected = new Set();
        this.selectedData = new Map();
        this._lastSelectedEl = null;
        this.viewingUser = !previousOwner;
        let switched = false;
        try {
            await this._showMainView();
            if (!currentNode?.isConnected) return;
            switched = true;
            this.updateAttachButton();
        } catch (err) {
            if (currentNode?.isConnected) NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
        } finally {
            if (!switched) {
                this.viewingUser = previousOwner;
                this.selected = previousSelected;
                this.selectedData = previousSelectedData;
                this._lastSelectedEl = previousLastSelectedEl;
            }
            this._navigating = false;
        }
    }

    close(outcome = 'destroy') {
        this._currentView?.disconnectScrollers?.();
        this._currentView = null;
        super.close(outcome);
    }

    _showMessageBox(view, title) {
        this.msgbox = new CMessageBox({
            title,
            body: view.buildBody(),
            close_on_buttons: false,
            warn_on_exit: true
        });
        this.msgbox.getNode().addClass('ovk-msg-sheet');
        this.phase = 'open';
        this._installCloseGuard();
        const node = this.msgbox.getNode();
        node.nodes[0].style.width = '640px';

        if (this.club !== 0 && view instanceof PhotoMainView) this.addClubToggleLink();
        view.setupHandlers(node);
        this._setupViewHandlers(node);
        this.updateAttachButton();
    }

    _setupViewHandlers(node) {
        node.on('click', '.picker-toggle-link', async (e) => {
            e.preventDefault();
            await this.toggleContext();
        });

        node.on('click', '.picker-header-back', async (e) => {
            e.preventDefault();
            await this.switchToMainView();
        });

        node.on('click', '.picker-item-select', (e) => {
            e.preventDefault(); e.stopPropagation();
            const row = u(e.target).closest('[data-picker-id]');
            this.handleItemSelect(row, row.attr('data-picker-id'), e);
        });

        node.on('click', '.picker-item-attach', (e) => {
            if (u(e.target).closest('.picker-item-select').length) return;
            e.preventDefault(); e.stopPropagation();
            const row = u(e.target).closest('[data-picker-id]');
            const id = row.attr('data-picker-id');
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                this.handleItemSelect(row, id, e);
            } else {
                this.handleItemAttach(row, id);
            }
        });

        node.on('click', '.picker-attach-selected', () => {
            if (this.attachSelected()) this.complete();
        });

        node.on('click', '.picker-bottom-cancel', (e) => {
            e.preventDefault();
            this.cancel();
        });
    }
}
