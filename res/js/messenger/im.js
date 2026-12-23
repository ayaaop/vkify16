import { installMessengerRenderer } from './messenger_page.js';
import { forceClassicModeOnMobile, watchImVisualViewport } from './mobile_mode.js';
import { installAudioNormalizer } from './audio_normalizer.js';
import { installSettingsChoices } from './components/settings_page.js';
import { patchMonthDayString, syncBodyPeerWindow, syncCompactModeLayout } from './shared.js';

installAudioNormalizer();
patchMonthDayString();
watchImVisualViewport();

forceClassicModeOnMobile();
installSettingsChoices();

async function refreshMountedCompactMode() {
    const root = syncCompactModeLayout();
    const im = window.im;
    if (!root || !im) return;

    try {
        const selectedTab = typeof im.getSelectedTabId === 'function' ? im.getSelectedTabId() : null;
        if (selectedTab && typeof im.selectTab === 'function') {
            await im.selectTab(selectedTab);
        }
        if (typeof im.updateTabs === 'function') {
            im.updateTabs();
        }

        const updates = [];
        ['conversations', 'messenger'].forEach((pageId) => {
            const page = im.getTab?.(pageId)?.render_class;
            if (!page?.container?.isConnected || typeof page.update !== 'function') return;
            updates.push(Promise.resolve(page.update()).catch((e) => {
                console.error(`vkify16 | compact refresh failed for ${pageId}:`, e);
            }));
        });
        await Promise.all(updates);
    } catch (e) {
        console.error('vkify16 | compact mode refresh failed:', e);
    }
}

window.addEventListener('vkify:im-compact-mode-changed', () => {
    refreshMountedCompactMode().catch((e) => console.error('vkify16 | compact mode refresh failed:', e));
});

let wasImPage = typeof document !== 'undefined' && (Boolean(document.querySelector('#im_container')) || /^\/im(?:\/|$)/.test(window.location.pathname));

window.vkify?.onPageLifecycle?.('beforePageLeave', () => {
    wasImPage = Boolean(document.querySelector('#im_container')) || /^\/im(?:\/|$)/.test(window.location.pathname);
});

function resetScrollIfEnteredIm() {
    const isImPage = Boolean(document.querySelector('#im_container')) || /^\/im(?:\/|$)/.test(window.location.pathname);
    if (!wasImPage && isImPage) {
        window.scrollTo(0, 0);
        if (document.documentElement) {
            document.documentElement.scrollTop = 0;
        }
        if (document.body) {
            document.body.scrollTop = 0;
        }
    }
    wasImPage = isImPage;
}

function syncFastChatsVisibility() {
    const isImPage = Boolean(document.querySelector('#im_container')) || /^\/im(?:\/|$)/.test(window.location.pathname);
    const fc = window.im?.fastChats;
    if (!fc) return;
    if (isImPage) {
        if (typeof fc.hide === 'function') fc.hide();
    } else if (typeof fc.show === 'function') {
        fc.show();
    }
}

window.vkify?.onPageLifecycle?.('afterPageReady', resetScrollIfEnteredIm);
window.vkify?.onPageLifecycle?.('afterPageReady', () => syncBodyPeerWindow());
window.vkify?.onPageLifecycle?.('afterPageReady', syncFastChatsVisibility);
window.vkify?.onPageLifecycle?.('beforePageLeave', () => {
    document.body?.classList.remove('peer-window-open');
});

vkify.once('imHeader', async function () {
    try {
        await installMessengerRenderer();
    } finally {
        window.vkifyImReady = true;
        window.dispatchEvent(new Event('vkify:im-ready'));
    }

    let attempts = 0;
    const reRenderIfNeeded = () => {
        const im = window.im;
        if (im && im.isReady && Array.isArray(im.tabs)) {
            const tab = im.tabs.find(t => t.getPageId && t.getPageId() === 'messenger');
            if (tab && tab.render_class && tab.render_class.container) {
                const container = tab.render_class.container;
                if (container.querySelector('#chat-page') && !container.querySelector('.messenger-app--header')) {
                    tab.render().catch(e => console.error('vkify16 | re-render failed:', e));
                }
            }
            return;
        }
        if (++attempts < 50) {
            setTimeout(reRenderIfNeeded, 100);
        }
    };
    reRenderIfNeeded();
});
