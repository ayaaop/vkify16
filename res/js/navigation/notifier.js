// ovk-equiv: Web/static/js/al_notifs.js (notification sounds and updates)
(function () {
'use strict';

let revision = 0;
const hideNotificationPanel = new WeakMap();

vkify.once('notificationViewers', () => {
    document.addEventListener('click', async event => {
        if (event.defaultPrevented || checkEvent(event)) return;
        const link = event.target.closest?.('[data-header-notification-content] a[href], .top_notify_cont a[href]');
        if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
        const url = new URL(link.href, location.href);
        if (url.origin !== location.origin || url.search) return;
        const match = /^\/(wall|photo|video)(-?\d+_\d+)$/.exec(url.pathname);
        const comment = /^#(_comment\d+)$/.exec(url.hash)?.[1];
        if (!match || (url.hash && !comment)) return;

        const [, type, id] = match;
        const previous = new Set(window.messagebox_stack);
        const from = location.href;
        let open;
        if (type === 'wall' && typeof PostViewer !== 'undefined' && PostViewer.openById) {
            open = () => PostViewer.openById(event, id);
        } else if (type === 'photo' && typeof PhotoViewer !== 'undefined' && PhotoViewer.openById) {
            open = () => PhotoViewer.openById(id);
        } else if (type === 'video' && typeof VideoViewer !== 'undefined' && VideoViewer.openById) {
            open = () => VideoViewer.openById(id, {}, null, !!comment);
        }
        if (!open) return;
        event.preventDefault();
        const panel = link.closest('.top_notify_wrap');
        try {
            await open();
        } catch (error) {
            console.error(error);
        }
        if (panel?.isConnected) hideNotificationPanel.get(panel)?.();
        const viewer = window.messagebox_stack?.find(msg => !previous.has(msg) && msg._viewer);
        if (!viewer) {
            if (location.href === from) location.assign(url);
            return;
        }
        if (!comment) return;

        const node = viewer.getNode().first();
        if (!node) return;
        const focusComment = () => {
            let scope = node;
            if (type === 'photo' && node.querySelector('.mobile-photo-modal')) {
                if (window.messagebox_stack?.at(-1) !== viewer) return false;
                const trigger = node.querySelector('.mobile-photo-actions :is(.reply_link_wrap, .post_reply)');
                if (!trigger) return false;
                trigger.click();
                scope = window.messagebox_stack?.at(-1)?.getNode().first() || node;
                if (scope === node) return false;
            }
            const row = scope.querySelector(`#${comment}`);
            row?.scrollIntoView({ block: 'nearest' });
            return scope !== node || !!row;
        };
        if (focusComment()) return;
        const observer = new MutationObserver(() => {
            if (!node.isConnected || focusComment()) observer.disconnect();
        });
        observer.observe(node, { childList: true, subtree: true });
        setTimeout(() => observer.disconnect(), 5000);
    }, true);
});

function formatNotifyCount(count) {
    return count > 99 ? '99+' : String(count);
}

function parseNotifyCount(text) {
    const t = (text || '').trim();
    if (t === '99+') return 99;
    return parseInt(t, 10) || 0;
}

let notificationsRuntimeInitialized = false;

function initNotificationsRuntime() {
    if (notificationsRuntimeInitialized || !vkify.isLoggedIn()) return;
    if (typeof window.incrementNotificationsCounter !== 'function') return;

    notificationsRuntimeInitialized = true;

    /* upstream al_notifs.js calls __actualPlayNotifSound(type) with
       "newmsg" for incoming messages and "notification" for everything else */
    const soundFiles = {
        newmsg: "bb2.mp3",
        notification: "bb1.mp3",
    };
    const soundIds = {};
    const soundUrls = {};

    if (window.createjs && createjs.Sound && typeof createjs.Sound.registerSound === 'function') {
        for (const [type, file] of Object.entries(soundFiles)) {
            soundIds[type] = "vkify_" + type;
            createjs.Sound.registerSound(vkify.resourceUrl(file), soundIds[type]);
        }
    }

    function actualPlayNotifSound(type = 'notification') {
        const file = soundFiles[type] || soundFiles.notification;
        const url = soundUrls[file] || (soundUrls[file] = vkify.resourceUrl(file));
        try {
            const id = soundIds[type] || soundIds.notification;
            if (id && window.createjs && createjs.Sound && createjs.Sound.activePlugin) {
                /* A WebAudio context created before the first user gesture stays
                   suspended (notably on Firefox) and SoundJS never resumes it. */
                const ctx = createjs.Sound.activePlugin.context;
                if (ctx && ctx.state === 'suspended') {
                    ctx.resume().catch(() => {});
                }
                createjs.Sound.play(id);
                return;
            }
        } catch (e) { /* fall back to a plain <audio> element */ }
        new Audio(url).play().catch(() => {});
    }

    vkify.actualPlayNotifSound = actualPlayNotifSound;

    if (typeof window.__actualPlayNotifSound === 'function') {
        window.__actualPlayNotifSound = actualPlayNotifSound;
    }


    vkify.hook(window, 'incrementNotificationsCounter', function () {
        revision++;

        const btn = document.querySelector('#top_notify_btn');
        if (!btn) return;

        btn.querySelectorAll('object').forEach(el => el.remove());

        let countEl = btn.querySelector('.top_notify_count');
        const nextCount = (btn.classList.contains('has_notify') ? parseNotifyCount(countEl?.textContent) : 0) + 1;

        if (!countEl) {
            countEl = document.createElement('div');
            countEl.className = 'top_notify_count';
            btn.appendChild(countEl);
        }

        countEl.textContent = formatNotifyCount(nextCount);
        btn.classList.add('has_notify');

        const mobileLink = document.querySelector('a.my_feedback.mobileonly');
        if (mobileLink) {
            let obj = mobileLink.querySelector('object');
            const mobileCount = (obj ? parseNotifyCount(obj.querySelector('b')?.textContent) : 0) + 1;
            if (!obj) {
                obj = document.createElement('object');
                obj.type = 'internal/link';
                const b = document.createElement('b');
                obj.appendChild(b);
                mobileLink.appendChild(obj);
            }
            mobileLink.querySelector('object b').textContent = formatNotifyCount(mobileCount);
        }
    }, 'replace');

}

vkify.ready(() => {
    initNotificationsRuntime();
    vkify.onPageLifecycle('afterPageReady', initNotificationsRuntime, 'after');
});

vkify.once("initNotificationsPopup", () => {
    const layers = new WeakMap();
    const loading = '<div class="notifications_loading" role="status"><div class="pr"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>';

    window.initNotificationsPopup = function () {
        const host = ge('top_notify_btn_div');
        const bell = ge('top_notify_btn');
        if (!host || !bell || layers.has(host) || !vkify.isLoggedIn() ||
            !window.ContentFetcher || !vkify.bindHeaderLayer) return;

        const account = window.openvk.current_id;
        let request;
        let scrollTop = 0;
        const layer = vkify.bindHeaderLayer({
            host, selector: '#top_notify_btn', id: 'top_notify_wrap',
            className: 'top_notify_wrap', label: tr('feedback'), width: () => 470,
            close(panel) { scrollTop = panel.querySelector('.top_notify_cont')?.scrollTop ?? 0; },
            destroy() { request = null; scrollTop = 0; },
            open(panel, hide) {
                if (panel.firstChild && (request?.pending || request?.revision === revision)) {
                    panel.querySelector('.top_notify_cont').scrollTop = scrollTop;
                    return;
                }
                const href = bell.getAttribute('href');
                const heading = ce('a', { className: 'top_notify_header', href, textContent: tr('feedback') });
                const body = ce('div', { className: 'top_notify_cont' });
                const footer = ce('a', { className: 'top_notify_show_all', href, textContent: tr('show_more') });
                panel.replaceChildren(heading, body, footer);
                hideNotificationPanel.set(panel, hide);
                panel.onclick = event => {
                    if (!checkEvent(event) && event.target.closest('a[href]')) {
                        setTimeout(() => { if (panel.isConnected) hide(); }, 0);
                    }
                };

                const load = async () => {
                    body.innerHTML = loading;
                    if (!request || (!request.pending && request.revision !== revision)) {
                        const current = { revision, pending: true };
                        request = current;
                        current.promise = ContentFetcher.fetchPageContent('/notifications',
                            '.notifications [data-header-notification-content]',
                            { ajaxQuery: false, skipRedirectError: true, validate: response => !response.redirected })
                            .finally(() => { current.pending = false; });
                    }
                    const current = request;
                    const isCurrent = () => request === current && host.isConnected && window.openvk?.current_id === account;
                    try {
                        const content = await current.promise;
                        if (!isCurrent()) return;
                        if (!content) throw new Error('Missing notification content');
                        body.replaceChildren(content.cloneNode(true));
                        if (current.revision === revision) {
                            bell.classList.remove('has_notify');
                            bell.querySelector('.top_notify_count')?.remove();
                            document.querySelector('a.my_feedback.mobileonly object')?.remove();
                        }
                    } catch (error) {
                        if (!isCurrent()) return;
                        request = null;
                        const retry = ce('button', { type: 'button', className: 'button button_gray', textContent: window.vkifylang?.retry || 'Try again' });
                        retry.addEventListener('click', load);
                        body.replaceChildren(ce('div', { className: 'notifications_error', textContent: tr('error') }), retry);
                    }
                };
                load();
            },
        });
        layers.set(host, layer);
    };

    vkify.onPageLifecycle('beforePageLeave', () => layers.get(ge('top_notify_btn_div'))?.destroy());
    vkify.onPage(window.initNotificationsPopup);
});

})();
