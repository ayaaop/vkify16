// ovk-equiv: Web/static/js/messages/components/common.js (AttachmentMenu)
import { isCompactMode } from '../shared.js';

const ATTACHMENTS = {
    photo:    { id: '__photoAttachment',    cls: 'attach_photo',    icon: ['menu-my-photos', 16, 13] },
    video:    { id: '__videoAttachment',    cls: 'attach_video',    icon: ['menu-my-videos', 14, 14] },
    audio:    { id: '__audioAttachment',    cls: 'attach_audio',    icon: ['menu-my-audios', 13, 16] },
    document: { id: '__documentAttachment', cls: 'attach_document', icon: ['menu-my-docs', 12, 14] },
    note:     { id: '__notesAttachment',    cls: 'attach_note',     icon: ['menu-my-notes', 12, 14] },
    graffiti: { cls: 'attach_graffiti', icon: ['graffiti-32', 18, 18, '0 0 32 32'] },
};

const onGraffitiClick = (e) => typeof initGraffiti !== 'undefined' && initGraffiti(e);

const handleMenuShow = (...showArgs) => (e) => {
    if (typeof uiActionsMenu !== 'undefined') {
        uiActionsMenu.show(e.currentTarget, ...showArgs);
    }
};

const handleMenuHide = (e) => {
    if (typeof uiActionsMenu !== 'undefined') {
        uiActionsMenu.hide(e.currentTarget);
    }
};

function attachIcon(html, key) {
    const icon = ATTACHMENTS[key].icon;
    if (!icon) return html`<div class="post-attach-menu__icon"></div>`;
    const [sym, w, h, vb = `0 0 ${w} ${h}`] = icon;
    return html`<div class="post-attach-menu__icon"><svg width=${w} height=${h} viewBox=${vb}><use href="#${sym}"/></svg></div>`;
}

function menuEntry(html, tr, key) {
    const { id, cls } = ATTACHMENTS[key];
    if (key === 'graffiti') {
        return html`
            <a class=${cls} onClick=${onGraffitiClick}>
                ${attachIcon(html, key)}
                ${tr(key)}
            </a>
        `;
    }
    return html`
        <a id=${id} class=${cls}>
            ${attachIcon(html, key)}
            ${tr(key)}
        </a>
    `;
}

function inlineEntry(html, tr, key) {
    const { id, cls } = ATTACHMENTS[key];
    return html`
        <a id=${id} class=${cls} onmouseover=${(e) => window.showTitle(e.currentTarget)} data-title="${tr(key)}">
            ${attachIcon(html, key)}
        </a>
    `;
}

const toMenuEntries = (html, tr, keys) => keys.map((key) => menuEntry(html, tr, key));

export function createAttachmentMenu({ html, tr }) {
    const keys = ['photo', 'video', 'audio', 'document', 'graffiti'];
    return function AttachmentMenu() {
        return html`
        <div id="wallAttachmentMenu" class="page_add_media post-attach-menu">
            <div class="ui_actions_menu_wrap ui_actions_menu_top"
                 onMouseOver=${handleMenuShow(null, {align: 'left'})}
                 onMouseOut=${handleMenuHide}>
                <span class="post-attach-menu__trigger" id="moreAttachTriggerIm" tabindex="0" role="button"><svg class="mobileonly" width="28" height="28" viewBox="0 0 28 28"><use href="#attach-outline-28" /></svg></span>
                <div class="ui_actions_menu" id="moreAttachTooltipIm">
                    ${toMenuEntries(html, tr, keys)}
                </div>
            </div>
        </div>
      `;
    };
}

export function createStockAttachmentMenu({ html, tr }) {
    return function StockAttachmentMenu({ im } = {}) {
        const compact = isCompactMode(im ?? (typeof window !== 'undefined' ? window.im : undefined));
        const inlineKeys = compact ? ['video', 'audio'] : [];
        const dropdownKeys = compact
            ? ['document', 'graffiti']
            : ['video', 'audio', 'document', 'graffiti'];
        return html`
        <div id="wallAttachmentMenu" class="page_add_media post-attach-menu post-attach-menu--inline">
            ${inlineEntry(html, tr, 'photo')}
            ${inlineKeys.map((key) => inlineEntry(html, tr, key))}
            <div class="ui_actions_menu_wrap ui_actions_menu_top"
                 onMouseOver=${handleMenuShow(null, {align: 'left'})}
                 onMouseOut=${handleMenuHide}>
                <a class="post-attach-menu__trigger" id="moreAttachTriggerIm" aria-haspopup="menu" aria-expanded="false">
                    <vkifyloc name="more" />
                </a>
                <div class="ui_actions_menu" id="moreAttachTooltipIm" style="display: none;" role="menu" aria-hidden="true">
                    ${toMenuEntries(html, tr, dropdownKeys)}
                </div>
            </div>
        </div>
        `;
    };
}
