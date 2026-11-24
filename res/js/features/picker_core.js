// ovk-equiv: Web/static/js/al_wall.js (composer attachment chooser state)
import { MAX_ATTACHMENTS, getAttachedCount, isAttached, canAttach, attachToComposer } from './composer_attachments.js';

const tr = window.tr;
export const DEFAULT_PER_PAGE = window.openvk?.default_per_page || 10;

export const ajloader = {
    _count: 0,
    show() { this._count++; u('#ajloader').addClass('shown'); },
    hide() { this._count = Math.max(0, this._count - 1); if (!this._count) u('#ajloader').removeClass('shown'); },
    async wrap(fn) { this.show(); try { return await fn(); } finally { this.hide(); } }
};

export const renderPickerZero = (message, type = '') => {
    const zeroClass = type === 'photo' ? 'photos_choose_empty'
        : type === 'video' ? 'video_empty_placeholder no_rows' : 'no_rows';
    return `<div class="picker-zero ${zeroClass}">${message}</div>`;
};

export function renderPickerMore(hasMore) {
    return hasMore ? `<div class="ui_load_more_btn_wrap">
        <button type="button" class="button ui_load_more_btn">
            <span class="ui_load_more_label">${tr('show_more')}</span>
            <span class="ui_load_more_progress pr" aria-hidden="true"><i class="pr_bt"></i><i class="pr_bt"></i><i class="pr_bt"></i></span>
        </button>
    </div>` : '';
}

export function updatePickerMore(content, hasMore) {
    const footer = content.querySelector(':scope > .ui_load_more_btn_wrap');
    if (!hasMore) footer?.remove();
    else if (!footer) content.insertAdjacentHTML('beforeend', renderPickerMore(true));
}

export function bindPickerMore(content, load, canLoad, auto = true) {
    const listeners = new AbortController();
    let pending = false;
    let failedTrigger;
    let observed;
    const button = () => content.querySelector(':scope > .ui_load_more_btn_wrap > button');
    const observer = auto ? new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting || entry.target !== button() || entry.target === failedTrigger) return;
        if (window.openvk?.disable_ajax === 1) return;
        try {
            if (localStorage.getItem('ux.disable_ajax_routing') === '1' || localStorage.getItem('ux.auto_scroll') === '0') return;
        } catch {}
        next(entry.target);
    }) : null;

    function observeButton() {
        const trigger = button();
        if (trigger === observed) return;
        if (observed) observer.unobserve(observed);
        observed = trigger;
        if (trigger) observer.observe(trigger);
    }
    const changes = observer && new MutationObserver(observeButton);
    changes?.observe(content, { childList: true });
    if (observer) observeButton();

    async function next(trigger) {
        if (!trigger || pending || !canLoad()) return;
        pending = true;
        failedTrigger = null;
        trigger.setAttribute('aria-disabled', 'true');
        trigger.setAttribute('aria-busy', 'true');
        try {
            const result = await load();
            if (result && observer && observed === trigger && button() === trigger && !listeners.signal.aborted) {
                observer.unobserve(trigger);
                observer.observe(trigger);
            }
        } catch (error) {
            failedTrigger = trigger;
            if (!listeners.signal.aborted && trigger.isConnected) {
                console.error('[AttachmentPicker] Pagination failed:', error);
                window.makeError?.(tr('error'));
            }
        } finally {
            pending = false;
            trigger.removeAttribute('aria-disabled');
            trigger.removeAttribute('aria-busy');
        }
    }

    content.addEventListener('click', event => {
        const trigger = button();
        if (trigger?.contains(event.target)) next(trigger);
    }, { signal: listeners.signal });
    return () => {
        listeners.abort();
        changes?.disconnect();
        observer?.disconnect();
    };
}

export const buildUploadButton = (labelKey = 'upload_button', areaClass = '', labelClass = '') => `
    <div class="choose_upload_area picker-upload-btn ${areaClass}" role="button" tabindex="0">
        <span class="choose_upload_area_label ${labelClass}">${tr(labelKey)}</span>
    </div>`;

export const buildVideoUploadButtons = () => `
    <div class="video_choose_upload_area_cont clear_fix">
        <div class="choose_upload_area video_choose_upload_area picker-upload-btn" data-upload-tab="file" role="button" tabindex="0">
            <span class="choose_upload_area_label">${tr('upload_video')}</span>
        </div>
        <div class="video_add_external picker-upload-external-btn" data-upload-tab="youtube" role="button" tabindex="0">
            <span class="video_choose_upload_separator"></span>
            <span class="video_add_external_icon">${tr('video_youtube_upload')}</span>
        </div>
    </div>`;

export const buildSearchUI = (placeholderKey, inputType = 'search') => `
    <div class="ui_search_new ui_search ui_search_field_empty picker-search">
        <div class="ui_search_input_block">
            <button class="ui_search_button_search">&nbsp;</button>
            <div class="ui_search_input_inner">
                <div class="ui_search_reset" style="visibility: hidden; opacity: 0;"></div>
                <input type="${inputType}" maxlength="100" class="ui_search_field" placeholder="${tr(placeholderKey)}">
            </div>
        </div>
    </div>`;

export class AttachmentPickerBase {
    constructor(options) {
        this.form = options.form;
        this.club = Number(options.club) || 0;
        this.type = options.type || 'photo';
        this.playlistMode = !!options.playlistMode;
        this.selected = new Set();
        this.selectedData = new Map();
        this._lastSelectedEl = null;
        this.viewingUser = this.club === 0;
        this.msgbox = null;
        this.phase = 'opening';
        this.requests = vkify.createRequestScope();
        this._offPageLeave = vkify.onPageLifecycle('beforePageLeave', () => {
            this.requests.close();
            queueMicrotask(() => this.close());
        });
    }

    getOwnerId() {
        return (this.club !== 0 && !this.viewingUser) ? -Math.abs(this.club) : window.openvk.current_id;
    }

    isSelected(id) {
        return this.selected.has(id) || isAttached(this.form, this.type, id, this.playlistMode);
    }

    suspendUnderChild(child) {
        if (this.phase !== 'open' || !child) return false;
        this.phase = 'suspended';
        return true;
    }

    resume() {
        if (this.phase !== 'suspended') return false;
        this.phase = 'open';
        return true;
    }

    complete() {
        this.close('success');
    }

    cancel() {
        this.close('cancel');
    }

    clearSelection() {
        this.selected.clear();
        this.selectedData.clear();
        this._lastSelectedEl = null;
        for (const row of this.msgbox.getNode().find('[data-picker-id]').nodes) {
            this._syncRowSelection(u(row), row.dataset.pickerId);
        }
        this.updateAttachButton();
    }

    close(outcome = 'destroy') {
        if (this.phase !== 'success' && this.phase !== 'cancel') this.phase = outcome;
        this._offPageLeave?.();
        this._offPageLeave = null;
        this.requests.close();
        this.msgbox?.close();
        this.msgbox = null;
    }

    _installCloseGuard() {
        const msgbox = this.msgbox;
        if (!msgbox) return;
        const exitDialog = msgbox.__exitDialog.bind(msgbox);
        msgbox.__exitDialog = (...args) => {
            if (this._replacingBox !== msgbox) {
                if (this.phase !== 'success' && this.phase !== 'cancel') this.phase = 'destroy';
                this._offPageLeave?.();
                this._offPageLeave = null;
                this.requests.close();
                this._unbindMore?.();
                this._currentView?.disconnectScrollers?.();
                if (this.msgbox === msgbox) this.msgbox = null;
            }
            return exitDialog(...args);
        };
        const origShowClose = msgbox.__showCloseConfirmationDialog.bind(msgbox);
        msgbox.__showCloseConfirmationDialog = async () => {
            const hasNew = [...this.selected].some(id => !isAttached(this.form, this.type, id, this.playlistMode));
            if (!hasNew) return true;
            return origShowClose();
        };
    }

    addClubToggleLink() {
        const header = this.msgbox.getNode().find('.ovk-diag-head');
        if (!header.length) return;
        const existingTitle = header.nodes[0]?.firstChild;
        if (existingTitle?.nodeType === Node.TEXT_NODE) {
            const titleSpan = document.createElement('span');
            titleSpan.className = 'picker-title-text';
            titleSpan.textContent = existingTitle.textContent;
            header.nodes[0].replaceChild(titleSpan, existingTitle);
        }
        const linkId = `${this.type}_picker_toggle`;
        const labelKey = this.viewingUser ? `back_to_club_${this.type}s` : `choose_from_my_${this.type}s`;
        header.append(`<span class="toggle_link" id="${linkId}"><span class="divider">|</span><a href="#" class="tab_link picker-toggle-link"><vkifyloc name="${labelKey}"></vkifyloc></a></span>`);
        window.processVkifyLocTags?.();
    }

    showOwnerLoading() {
        const toggle = this.msgbox?.getNode().find('.toggle_link').nodes[0];
        if (!toggle || !window.LoaderUtils) return () => {};
        const slot = document.createElement('span');
        slot.className = 'picker-toggle-loading';
        toggle.append(slot);
        window.LoaderUtils.show(slot, { size: 'small', theme: 'baw' });
        return () => slot.remove();
    }

    updateAttachButton() {
        const bar = this.msgbox?.getNode().find('.ovk-diag-action');
        if (!bar?.length) return;
        const btn = bar.find('.picker-attach-selected');
        const cancelLink = bar.find('.picker-bottom-cancel');
        const count = this.selected.size;
        if (count > 0) {
            if (!cancelLink.length) {
                bar.prepend(`<a href="javascript:void(0)" class="picker-bottom-cancel">${tr('cancel')}</a>`);
            }
            if (!btn.length) bar.append(`<input type="button" class="button picker-attach-selected" value="${tr('attach')} (${count})">`);
            else btn.attr('value', `${tr('attach')} (${count})`);
        } else {
            btn.remove();
            cancelLink.remove();
        }
    }

    setupSelectionHandlers(node) {
        node.on('click', '.picker-item-select', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const row = u(e.target).closest('[data-picker-id]');
            const id = row.attr('data-picker-id');
            this.handleItemSelect(row, id, e);
        });

        node.on('click', '.picker-item-attach', (e) => {
            if (u(e.target).closest('.picker-item-select').length) return;
            e.preventDefault();
            e.stopPropagation();
            const row = u(e.target).closest('[data-picker-id]');
            const id = row.attr('data-picker-id');
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                this.handleItemSelect(row, id, e);
            } else if (this.type === 'video' && window.isMobile?.()) {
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
            this.clearSelection();
        });
    }

    _getItemData(row, id) {
        return this.adapter?.getItemData?.(row, id) || { type: this.type, id };
    }

    _syncRowSelection(row, id) {
        const selected = this.isSelected(id);
        row.nodes[0].classList.toggle('selected', selected);
        row.find('.picker-item-select span, .attachAudio span, .attachDocument span').text(tr(selected ? 'detach' : 'attach'));
    }

    _setRowSelected(row, id, select) {
        if (!row?.length || !id) return false;
        if (!select) {
            this.selected.delete(id);
            this.selectedData.delete(id);
            this._syncRowSelection(row, id);
            return true;
        }
        if (this.isSelected(id)) return true;
        const currentAttached = getAttachedCount(this.form, this.playlistMode);
        const pendingNew = [...this.selected].filter(sid => !isAttached(this.form, this.type, sid, this.playlistMode)).length;
        if (!this.playlistMode && currentAttached + pendingNew + 1 > MAX_ATTACHMENTS) {
            NewNotification(tr('error'), tr('too_many_attachments'), null, () => {}, 5000, false);
            return false;
        }
        this.selected.add(id);
        this.selectedData.set(id, this._getItemData(row, id));
        this._syncRowSelection(row, id);
        return true;
    }

    handleItemSelect(row, id, event = null) {
        const targetEl = row?.nodes?.[0] || null;
        const targetSelect = !this.isSelected(id);

        if (event?.shiftKey && this._lastSelectedEl && targetEl && this._lastSelectedEl !== targetEl && this._lastSelectedEl.parentElement === targetEl.parentElement) {
            const siblings = Array.from(targetEl.parentElement.querySelectorAll('[data-picker-id]'));
            const aIdx = siblings.indexOf(this._lastSelectedEl);
            const bIdx = siblings.indexOf(targetEl);
            if (aIdx !== -1 && bIdx !== -1) {
                const [from, to] = aIdx < bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
                for (let i = from; i <= to; i++) {
                    const sib = u(siblings[i]);
                    const sibId = sib.attr('data-picker-id');
                    if (!this._setRowSelected(sib, sibId, targetSelect) && targetSelect) break;
                }
                this._lastSelectedEl = targetEl;
                this.updateAttachButton();
                return;
            }
        }

        this._setRowSelected(row, id, targetSelect);
        this._lastSelectedEl = targetEl;
        this.updateAttachButton();
    }

    handleItemAttach(row, id) {
        if (isAttached(this.form, this.type, id, this.playlistMode)) return;
        if (!canAttach(this.form, 1, this.playlistMode)) return;
        if (this.attachItem(this._getItemData(row, id))) this.complete();
    }

    attachItem(data) {
        return attachToComposer(this.form, data, this.playlistMode);
    }

    attachSelected() {
        const toAttach = [...this.selected].filter(id => !isAttached(this.form, this.type, id, this.playlistMode));
        if (!canAttach(this.form, toAttach.length, this.playlistMode)) return false;
        let attached = 0;
        toAttach.forEach(id => {
            const row = this.msgbox?.getNode().find(`[data-picker-id="${id}"]`);
            const data = row?.length ? this._getItemData(row, id) : this.selectedData.get(id);
            if (data && this.attachItem(data)) attached++;
        });
        return !toAttach.length || attached === toAttach.length;
    }
}

export class AttachmentPicker extends AttachmentPickerBase {
    constructor(options) {
        super(options);
        this.adapter = options.adapter;
        this.loading = false;
        this._switchingOwner = false;
        this._ownerViews = { user: null, group: null };

        this.page = 0;
        this.query = '';
    }

    _getContainer() {
        return this.msgbox?.getNode().find('.picker-items');
    }

    ensureSelected(id) {
        return this.isSelected(id);
    }

    async prefetch(signal = null) {
        this._initialData = await this.adapter.fetch(this, signal);
    }

    show() {
        this._unbindMore?.();

        this.msgbox = new CMessageBox({
            title: this.adapter.title,
            body: this.adapter.buildBody(),
            close_on_buttons: false,
            warn_on_exit: true,
            buttons: []
        });
        this.msgbox.getNode().addClass('ovk-msg-sheet');
        this.phase = 'open';

        this._installCloseGuard();

        this.applyWidth();
        this.setupCommonHandlers();
        this.adapter.setupHandlers?.(this);

        if (this.club !== 0 && this.adapter.supportsClubToggle) {
            this.addClubToggleLink();
        }

        if (this._initialData) this._renderResult(this._initialData);
        this._initialData = null;
        this.updateAttachButton();
        const content = this._getContainer().first();
        this._unbindMore = bindPickerMore(content, () => this.load(true),
            () => this.phase === 'open' && !this.loading && !this._switchingOwner);
    }

    applyWidth() {
        if (!this.adapter.width) return;
        const node = this.msgbox.getNode()?.nodes?.[0];
        if (node?.style) node.style.width = this.adapter.width;
    }

    updateToggleLink() {
        const linkEl = this.msgbox.getNode().find('.picker-toggle-link');
        if (!linkEl.length) return;
        const key = this.viewingUser ? `back_to_club_${this.type}s` : `choose_from_my_${this.type}s`;
        linkEl.html(`<vkifyloc name="${key}"></vkifyloc>`);
        window.processVkifyLocTags?.();
    }

    async switchOwner() {
        if (this.phase !== 'open' || this._switchingOwner) return;
        this._switchingOwner = true;
        const request = this.requests.next();
        const wasLoading = this.loading;
        this.loading = false;

        const previousBox = this.msgbox;
        const previousNode = previousBox.getNode().nodes[0];
        const body = previousNode.querySelector('.ovk-diag-body');
        const previousPointerEvents = body?.style.pointerEvents;
        const previousOwner = this.viewingUser;
        const previousSelected = this.selected;
        const previousSelectedData = this.selectedData;
        const previousLastSelectedEl = this._lastSelectedEl;
        const previousPage = this.page;
        const previousQuery = this.query;
        const search = previousNode.querySelector('.picker-search');
        if (search?._searchTimeout) clearTimeout(search._searchTimeout);
        if (!wasLoading && !previousQuery) {
            const items = this._getContainer()?.nodes?.[0];
            if (items && !items.querySelector('.picker-loading, .information')) {
                this._ownerViews[previousOwner ? 'user' : 'group'] = {
                    html: items.innerHTML, page: previousPage
                };
            }
        }
        if (body) body.style.pointerEvents = 'none';

        this.selected = new Set();
        this.selectedData = new Map();
        this._lastSelectedEl = null;
        this.viewingUser = !previousOwner;
        this.query = '';
        const cached = this._ownerViews[this.viewingUser ? 'user' : 'group'];
        this.page = cached?.page ?? 0;
        let switched = false;

        const hideLoading = this.showOwnerLoading();
        try {
            const result = cached ? null : await this.adapter.fetch(this, request.signal);
            if (!request.isCurrent()) return;
            if (!cached && !result) throw new Error(tr('error'));
            if (!previousNode.isConnected) return;
            if (this.type === 'video' || this.type === 'audio') {
                this._initialData = cached ? null : result;
                this.show();
                if (cached) this._getContainer().html(cached.html);
                this._replacingBox = previousBox;
                try {
                    previousBox.close();
                } finally {
                    this._replacingBox = null;
                }
            } else {
                if (cached) this._getContainer().html(cached.html);
                else this._renderResult(result);
                this.updateToggleLink();
                const input = search?.querySelector('.ui_search_field');
                if (input) {
                    input.value = '';
                    search.classList.add('ui_search_field_empty');
                    window.uiSearch?.updateResetButton?.(search, '');
                }
            }
            if (cached) {
                for (const item of this._getContainer().find('[data-picker-id]').nodes) {
                    this._syncRowSelection(u(item), item.dataset.pickerId);
                }
            }
            switched = true;
            this.updateAttachButton();
        } catch (err) {
            if (request.isCurrent() && previousNode.isConnected) {
                NewNotification(tr('error'), err?.message || tr('error'), null, () => {}, 5000, false);
            }
        } finally {
            if (!switched) {
                this.viewingUser = previousOwner;
                this.selected = previousSelected;
                this.selectedData = previousSelectedData;
                this._lastSelectedEl = previousLastSelectedEl;
                this.page = previousPage;
                this.query = previousQuery;
            }
            if (body) body.style.pointerEvents = previousPointerEvents;
            this._switchingOwner = false;
            hideLoading();
        }
    }

    setupCommonHandlers() {
        const node = this.msgbox.getNode();

        node.on('click', '.picker-toggle-link', async (e) => {
            e.preventDefault();
            await this.switchOwner();
        });

        this.setupSelectionHandlers(node);

        const searchEl = node.find('.picker-search').nodes[0];
        if (searchEl && window.uiSearch) {
            window.uiSearch.init(searchEl, {
                onInput: async (q) => {
                    if (q === this.query) return;
                    this._ownerViews[this.viewingUser ? 'user' : 'group'] = null;
                    this.query = q; this.page = 0;
                    await this.load();
                },
                onReset: async () => {
                    clearTimeout(searchEl._searchTimeout);
                    if (!this.query) return;
                    this.query = ''; this.page = 0;
                    await this.load();
                },
                skipInputOnReset: true,
                timeout: 400
            });
        }
    }

    _renderResult(result, append = false) {
        const container = this._getContainer();
        if (!append) container.html('');

        if (!result.items?.length && !append) {
            container.html(renderPickerZero(
                this.query ? tr('no_results') : (this.adapter.emptyMessage || tr('no_results')), this.type));
        } else if (result.items?.length) {
            const rowsClass = this.adapter.rowsClass;
            let rowsContainer = rowsClass ? container.find(`.${rowsClass}`) : container;
            if (rowsClass && !rowsContainer.length) {
                container.prepend(`<div class="${rowsClass}"></div>`);
                rowsContainer = container.find(`.${rowsClass}`);
            }
            const html = result.items.map(item => this.adapter.renderItem(this, item)).join('');
            const footer = container.first().querySelector(':scope > .ui_load_more_btn_wrap');
            if (rowsClass || !footer) rowsContainer.append(html);
            else footer.insertAdjacentHTML('beforebegin', html);
        }

        updatePickerMore(container.first(), Boolean(result.items?.length && result.hasMore));
        this.updateAttachButton();
    }

    async load(append = false, signal = null) {
        const request = this.requests.next(signal);
        if (request.signal.aborted) return;
        this.loading = true;
        const page = this.page + (append ? 1 : 0);

        const container = this._getContainer();

        if (!append) {
            const itemNode = container.nodes[0];
            if (itemNode) {
                itemNode.style.minHeight = `${Math.min(420, Math.max(140, itemNode.getBoundingClientRect().height))}px`;
            }
            container.html('<div class="picker-loading"></div>');
            window.LoaderUtils?.show(container.find('.picker-loading'), { size: 'medium', theme: 'baw' });
        }

        try {
            const result = await this.adapter.fetch(this, request.signal, page);
            if (!request.isCurrent()) return;
            if (!result) throw new Error(tr('error'));
            this._renderResult(result, append);
            this.page = page;
            return result;
        } catch (err) {
            if (!request.isCurrent() || err.name === 'AbortError') return;
            console.error(`[AttachmentPicker] Load error:`, err);
            if (!append) {
                container.html(`<div class="information">${tr('error')}</div>`);
            }
            if (append) throw err;
        } finally {
            if (request.isLatest()) {
                this.loading = false;
                const itemNode = container.nodes[0];
                if (itemNode) itemNode.style.minHeight = '';
            }
        }
    }

    close(outcome = 'destroy') {
        this._unbindMore?.();
        super.close(outcome);
    }
}
