// ovk-equiv: Web/static/js/openvk.cls.js (comment textarea); Web/static/js/utils.js (expandText)
(function () {
'use strict';

window.toggle_comment_textarea = window.toggle_comment_textarea || function (id) {
    const el = ge('commentTextArea' + id);
    const wi = ge('wall-post-input' + id);
    if (!el) {
        return;
    }
    if (!el.classList.contains('hidden')) {
        el.classList.add('hidden');
        if (wi) {
            (wi._contentEditable?.el || wi).blur();
        }
    } else {
        el.classList.remove('hidden');
        if (wi) {
            wi.focus();
        }
    }
};

window.setTip = window.setTip || function (obj, text, interactive = false) {
    const zIndex = obj?.closest('.ovk-msg-all') ? 9999 : 99;
    tippy(obj, {
        content: `<text style="font-size: 11px;">${text}</text>`,
        allowHTML: true,
        placement: 'top',
        theme: 'light vk',
        animation: 'up_down',
        interactive: interactive,
        zIndex: zIndex
    });
};

window.expandText = function (item) {
    const element = item.parentElement;
    if (!element) return;
    
    const parentContainer = element.parentElement;
    if (!parentContainer) return;
    
    const truncated = parentContainer.querySelector('.truncated_text');
    const full = parentContainer.querySelector('.full_text');
    if (!truncated || !full) return;
    
    if (element.classList.contains('truncated_text')) {
        truncated.classList.add('hidden');
        full.classList.remove('hidden');
    } else {
        full.classList.add('hidden');
        truncated.classList.remove('hidden');
    }
};

window.showBlueWarning = window.showBlueWarning || function (content) {
    NewNotification(tr('warning'), content, null, () => { }, 10000, false);
};
window.allLangsPopup = window.allLangsPopup || async function () {
    const CF = window.ContentFetcher;

    try {
        const [content] = await Promise.all([
            CF.fetchPageContent('/language', '#all_languages_list', { showLoader: true }),
            stManager.add('css/translation.css'),
        ]);
        const returnTo = encodeURI(window.location.pathname + window.location.search);
        content.querySelectorAll('a[href^="/language?lg="]').forEach(link => {
            const url = new URL(link.href);
            url.searchParams.set('jReturnTo', returnTo);
            link.href = url.pathname + url.search;
        });

        window.langPopup = new CMessageBox({
            title: tr('select_language'),
            body: content.outerHTML,
            buttons: [tr('close')],
            callbacks: [() => { langPopup.close(); }]
        });

        setTimeout(() => {
            $('.ovk-msg-all[data-id]').css('width', '700px');
            $('.ovk-diag-body')[0].style.setProperty('padding', '20px 0 20px 30px', 'important');
            $('.ovk-diag-action').prepend('<a class="button button_light" style="float: left; margin: 0;" href="https://hosted.weblate.org/projects/openvk/" target="_blank">' + tr('language_add_strings') + '</a>');
        }, 0);
    } catch (e) {
        console.error('Failed to load languages:', e);
    }
};

window.changeLangPopup = window.changeLangPopup || async function () {
    await stManager.add('css/translation.css').catch(vkify.warn);
    const currentLang = window.openvk.current_language;
    const langs = [
        { code: 'ru', name: 'Русский', flag: 'ru.png' },
        { code: 'uk', name: 'Україньска', flag: 'uk.png' },
        { code: 'en', name: 'English', flag: 'en.png' },
        { code: 'ru_sov', name: 'Советский', flag: 'sov.png' },
        { code: 'ru_old', name: 'Дореволюціонный', flag: 'imp.png' }
    ];

    let body = langs.map(lang => `
    <a href="/language?lg=${lang.code}&hash=${encodeURIComponent(window.router.csrf)}&jReturnTo=${encodeURI(window.location.pathname + window.location.search)}">
       <div class="langSelect${currentLang === lang.code ? ' selected' : ''}"><img src="${vkify.resourceUrl('lang_flags/' + lang.flag)}" style="margin-right: 14px;"><b>${lang.name}</b></div>
    </a>`).join('');

    body += `
    <a href="/language" onclick="langPopup.close(); allLangsPopup(); return false;">
       <div class="langSelect"><b style="padding: 2px 2px 2px 48px;">All languages »</b></div>
    </a>`;

    window.langPopup = new CMessageBox({
        title: tr('select_language'),
        body: body,
        buttons: [tr('close')],
        callbacks: [() => { langPopup.close(); }]
    });

    langPopup.getNode().nodes[0]?.style.setProperty('width', '320px');
    langPopup.getNode().find('.ovk-diag-body').nodes[0]?.style.setProperty('padding', '15px 20px', 'important');
};

window.reportNote = window.reportNote || function (noteId) {
    let uReportMsgTxt = '<vkifyloc name="going_to_report_note"></vkifyloc>';
    uReportMsgTxt += '<br/>' + tr('report_question_text');
    uReportMsgTxt += '<br/><br/><b>' + tr('report_reason') + '</b>: <input type=\'text\' id=\'uReportMsgInput\' placeholder=\'' + tr('reason') + '\' />';

    MessageBox(tr('report_question'), uReportMsgTxt, [tr('confirm_m'), tr('cancel')], [
        (function () {
            const res = document.querySelector('#uReportMsgInput')?.value || '';
            const xhr = new XMLHttpRequest();
            xhr.open('GET', '/report/' + noteId + '?reason=' + encodeURIComponent(res) + '&type=note', true);
            xhr.onload = (function () {
                if (xhr.responseText.indexOf('reason') === -1) {
                    MessageBox(tr('error'), tr('error_sending_report'), ['OK'], [Function.noop]);
                } else {
                    MessageBox(tr('action_successfully'), tr('will_be_watched'), ['OK'], [Function.noop]);
                }
            });
            xhr.send(null);
        }),
        Function.noop
    ]);
};

window.switchProfileInfo = window.switchProfileInfo || function () {
    const infoblock = document.querySelector('.profileinfoblock');
    const infobtn = document.querySelector('#showFullInfoButton');
    if (!infoblock || !infobtn) return;

    if (infoblock.style.display === 'none') {
        infoblock.style.display = 'block';
        infobtn.text = tr('close_comments');
    } else {
        infoblock.style.display = 'none';
        infobtn.text = tr('additional_information');
    }
};

function initLocalStorageCheckboxes() {
    document.querySelectorAll('input[data-act="localstorage_item"]').forEach((input) => {
        const stored = localStorage.getItem(input.name);
        if (stored === null) return;
        const val = Number(stored);
        input.checked = input.dataset.inverse ? !val : !!val;
    });
}

vkify.onPage(initLocalStorageCheckboxes);

vkify.onPageLifecycle('beforePageLeave', () => {
    const smallBlock = document.querySelector('div[class$="_small_block"]');
    if (smallBlock && typeof smallBlockObserver !== 'undefined') {
        smallBlockObserver.unobserve(smallBlock);
    }
});

vkify.onPageLifecycle('afterPageSwap', async () => {
    const smallBlock = document.querySelector('div[class$="_small_block"]');
    if (smallBlock && typeof smallBlockObserver !== 'undefined') {
        smallBlockObserver.observe(smallBlock);
    }

    if (window.player && window.openvk?.current_id) {
        if (!window.player.audioPlayer) {
            await window.player.init(window.__current_page_audio_context);
        }
        window.player.dump();
        await window.player._handlePageTransition();
    }
});

// Orchestrator: trigger per-page initializers provided by extracted modules.
vkify.onPageLifecycle('afterPageReady', () => {
    window.initializeSearchFastTips?.();
    window.hideSearchFastTips?.();
    window.initTabSlider?.();

    if (ge('photos-section') && !ge('photos-section').dataset?.initialized && window.initAlbumPhotosLoader) {
        setTimeout(window.initAlbumPhotosLoader, 100);
    }

    if (ge('editor') && typeof window.initNotesMonacoEditor === 'function') {
        setTimeout(window.initNotesMonacoEditor, 100);
    }

    window.initAlbumMasonry?.();
}, 'before');

let activeHeaderLayer;

vkify.bindHeaderLayer = function ({ host, selector, pressSelector, id, label, className, width, align, arrow, open, close, destroy }) {
    let panel;
    let trigger;
    const position = () => {
        if (!trigger) return;
        if (!trigger.getClientRects().length) {
            const visible = [...host.querySelectorAll(selector)].find(node => node.getClientRects().length);
            if (!visible) return hideLayer();
            trigger.setAttribute('aria-expanded', 'false');
            trigger = visible;
            trigger.setAttribute('aria-expanded', 'true');
        }
        const rect = trigger.getBoundingClientRect();
        const tip = arrow?.(trigger)?.getBoundingClientRect() ?? rect;
        const top = host.closest('.page_header')?.getBoundingClientRect().bottom ?? rect.bottom;
        const size = Math.min(width(), window.innerWidth - 16);
        const left = Math.max(8, Math.min(align?.(rect, size) ?? rect.left,
            window.innerWidth - size - 8));
        setStyle(panel, {
            width: `${size}px`, left: `${left}px`, top: `${top}px`,
            maxHeight: `${Math.max(0, window.innerHeight - top - 8)}px`
        });
        panel.style.setProperty('--header-layer-arrow', `${Math.max(10, Math.min(size - 10, tip.left + tip.width / 2 - left))}px`);
    };
    const outside = event => {
        if (!host.contains(event.target)) hideLayer();
    };
    const escape = event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        hideLayer(true);
    };
    function hideLayer(restoreFocus = false) {
        if (!trigger) return;
        const oldTrigger = trigger;
        trigger = null;
        activeHeaderLayer = null;
        close?.(panel);
        panel.remove();
        host.classList.remove('header_layer_open');
        oldTrigger.setAttribute('aria-expanded', 'false');
        removeEvent(document, 'pointerdown', outside);
        removeEvent(document, 'keydown', escape);
        removeEvent(window, 'resize', position);
        if (restoreFocus) {
            (oldTrigger.getClientRects().length ? oldTrigger : [...host.querySelectorAll(selector)]
                .find(node => node.getClientRects().length))?.focus();
        }
    }
    for (const control of host.querySelectorAll(selector)) {
        control.setAttribute('aria-expanded', 'false');
        control.setAttribute('aria-controls', id);
    }
    function toggleLayer(control) {
        if (trigger) return hideLayer();
        activeHeaderLayer?.();
        activeHeaderLayer = hideLayer;
        trigger = control;
        if (!panel) {
            panel = ce('section', { id, className: `header_layer ${className}` });
            panel.setAttribute('aria-label', label);
        }
        host.appendChild(panel);
        trigger.setAttribute('aria-expanded', 'true');
        host.classList.add('header_layer_open');
        addEvent(document, 'pointerdown', outside);
        addEvent(document, 'keydown', escape);
        addEvent(window, 'resize', position);
        position();
        if (trigger) open(panel, hideLayer);
    }
    if (pressSelector) {
        addEvent(host, 'pointerdown', event => {
            const surface = event.target.closest(pressSelector);
            if (event.pointerType !== 'mouse' || !surface || event.target.closest('.top_audio_player_btn') || checkEvent(event)) return;
            const control = surface.querySelector(selector);
            if (!control) return;
            event.preventDefault();
            toggleLayer(control);
        });
    }
    addEvent(host, 'click', event => {
        const control = event.target.closest(selector);
        if (!control || !host.contains(control) || checkEvent(event) || event.defaultPrevented) return;
        event.preventDefault();
        if (pressSelector && control.closest(pressSelector) && event.detail > 0 && event.pointerType === 'mouse') return;
        toggleLayer(control);
    });
    return {
        position,
        destroy() {
            if (!panel) return;
            hideLayer();
            destroy?.(panel);
            panel.remove();
            panel = null;
        }
    };
};

})();
