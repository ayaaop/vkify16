// ovk-equiv: Web/static/js/al_notifs.js (notification sounds and updates)
(function () {
'use strict';

let cachedNotificationsContent = null;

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
        cachedNotificationsContent = null;

        const btn = document.querySelector('#top_notify_btn');
        if (!btn) return;

        btn.querySelectorAll('object').forEach(el => el.remove());

        let countEl = btn.querySelector('.top_notify_count');
        const nextCount = (countEl ? parseNotifyCount(countEl.textContent) : 0) + 1;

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

    const pageHeader = document.querySelector('.page_header');
    if (pageHeader) {
        const notifyObserver = new MutationObserver(() => {
            cachedNotificationsContent = null;
        });
        notifyObserver.observe(pageHeader, { childList: true, subtree: true, characterData: true });
    }
}

vkify.ready(() => {
    initNotificationsRuntime();
    vkify.onPageLifecycle('afterPageReady', initNotificationsRuntime, 'after');
});

vkify.once("initNotificationsPopup", () => {
    async function fetchNotificationsContent() {
        const notificationsContainer = await window.ContentFetcher.fetchPageContent('/notifications', '.notifications', { ajaxQuery: false });

        if (notificationsContainer) {
            const paginator = notificationsContainer.querySelector('.vkify-paginator');
            if (paginator) {
                const wrap = paginator.closest('.clear_fix');
                if (wrap && wrap.children.length === 1) {
                    wrap.remove();
                } else {
                    paginator.remove();
                }
            }
            return notificationsContainer.innerHTML + `<a href="/notifications" onclick="window.router.route({ url: '/notifications', history: window.isMobile?.() ? 'replace' : 'push' }); return false;" class="top_notify_show_all">${tr('show_more')}</a>`;
        }

        return `<div class="no_notifications">${tr('no_data_description')}</div>`;
    }

    function isNotificationsCacheValid() {
        return cachedNotificationsContent !== null;
    }

    async function getNotificationsContent() {
        if (isNotificationsCacheValid()) {
            return cachedNotificationsContent;
        }

        try {
            cachedNotificationsContent = await fetchNotificationsContent();
            return cachedNotificationsContent;
        } catch (error) {
            console.error('Failed to fetch notifications:', error);
            return `<div class="notifications_error">${tr('error')}</div>`;
        }
    }

    vkify.uiOwnsInitNotificationsPopup = true;

    window.initNotificationsPopup = async function () {
        const targetElement = document.querySelector('#top_notify_btn_div');
        if (!targetElement || targetElement.dataset.vkifyNotifsInit === '1') {
            return;
        }
        targetElement.dataset.vkifyNotifsInit = '1';

        const loadingContent = '<div class="notifications_loading"><div class="pr"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>';

        targetElement.addEventListener('click', function (e) { e.preventDefault(); });

        tippy(targetElement, {
            content: loadingContent,
            allowHTML: true,
            trigger: 'click',
            interactive: true,
            animation: 'up_down',
            placement: 'bottom-start',
            theme: 'light vk notifications',
            maxWidth: 470,
            arrow: false,
            zIndex: 99,
            appendTo: 'parent',
            popperOptions: {
                modifiers: [{
                    name: 'offset',
                    options: {
                        offset: [0, 0]
                    }
                }]
            },
            onHidden() {
                document.querySelector('#top_notify_btn')?.classList.remove('top_nav_btn_active');
            },
            async onShow(instance) {
                document.querySelector('#top_notify_btn')?.classList.add('top_nav_btn_active');
                document.querySelector('#top_notify_btn')?.classList.remove('has_notify');
                document.querySelector('a.my_feedback.mobileonly object')?.remove();

                if (!isNotificationsCacheValid()) {
                    instance.setContent(loadingContent);
                }

                instance.setContent(await getNotificationsContent());
            }
        });
    };

    vkify.onPageLifecycle('afterPageReady', () => window.initNotificationsPopup(), 'after');

    vkify.ready(() => window.initNotificationsPopup());
});

})();
