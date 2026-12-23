(function () {
    if (!window.vkify) return;

    const settingsCookieDays = 365;
    let settings = {};
    const defaults = {};
    const cookieNames = {};

    function registerSetting(key, defaultValue, cookieName) {
        defaults[key] = defaultValue;
        cookieNames[key] = cookieName || ('vkify_' + key);
        const stored = vkify.getCookie(cookieNames[key]);
        if (stored !== null) {
            settings[key] = stored === '1' || stored === 'true';
        } else {
            settings[key] = defaultValue;
        }
    }

    function loadSettings() {
        for (const key in cookieNames) {
            const stored = vkify.getCookie(cookieNames[key]);
            if (stored !== null) {
                settings[key] = stored === '1' || stored === 'true';
            } else if (!settings.hasOwnProperty(key)) {
                settings[key] = defaults[key];
            }
        }
    }

    function saveSettings() {
        for (const key in cookieNames) {
            vkify.setCookie(cookieNames[key], settings[key] ? '1' : '0', settingsCookieDays);
        }
    }

    function setSetting(key, value) {
        settings[key] = value;
        if (cookieNames[key]) {
            vkify.setCookie(cookieNames[key], value ? '1' : '0', settingsCookieDays);
        }
    }

    function getSetting(key) {
        return settings.hasOwnProperty(key) ? settings[key] : defaults[key];
    }

    function restoreDefaults() {
        settings = Object.assign({}, defaults);
        saveSettings();
    }

    Object.assign(vkify, { registerSetting, loadSettings, saveSettings, setSetting, getSetting, restoreDefaults });
    Object.defineProperties(vkify, {
        settings: { get: () => settings, set: value => { settings = value; } },
        defaults: { get: () => ({ ...defaults }) },
    });

    const body = document.body;

    function setThemeSwitching() {
        body.classList.add('theme-switching');
        setTimeout(() => body.classList.remove('theme-switching'), 500);
    }

    function toggleTheme(enabled, bodyClass, styleId, styleName) {
        setThemeSwitching();
        body.classList.toggle(bodyClass, enabled);
        const existing = document.getElementById(styleId);
        const ready = existing && stManager.adopt(existing, { owner: styleId });
        if (enabled) (ready || stManager.add({ url: 'css/' + styleName, id: styleId, owner: styleId })).catch(vkify.warn);
        else {
            ready?.catch(() => {});
            stManager.release(styleId);
        }
    }

    function syncOvkHat(enabled) {
        const homeButton = document.querySelector('.home_button');
        if (!homeButton) return;

        u(body).toggleClass('ovkhat', enabled);

        const touchIcon = document.querySelector('link[rel="apple-touch-icon"]');
        if (touchIcon) {
            touchIcon.href = vkify.resourceUrl('icons/' + (enabled ? 'ovk_touch.png' : 'default_touch.png'));
        }

        if (window.Favicon && typeof window.Favicon.update === 'function') {
            window.Favicon.update();
        } else {
            const favicon = document.querySelector('link[rel="shortcut icon"]');
            if (favicon) {
                const icoName = enabled ? 'ovk.ico' : 'default.ico';
                favicon.href = vkify.resourceUrl('icons') + '/' + icoName;
            }
        }

        if (enabled) {
            const instanceName = homeButton.querySelector('.instance_name');
            if (instanceName) instanceName.remove();
            return;
        }

        const title = homeButton.getAttribute('title');
        if (title && title !== 'OpenVK' && !homeButton.querySelector('.instance_name')) {
            const span = document.createElement('span');
            span.className = 'instance_name';
            span.textContent = title;
            homeButton.appendChild(span);
        }
    }

    vkify.registerSetting('darkMode', false, 'vkify16_darkmode');
    vkify.registerSetting('mode2018', false, 'vkify16_2018mode');
    vkify.registerSetting('audioArtwork', false, 'vkify16_itunes_artwork');
    vkify.registerSetting('vkGraffiti', false, 'vkify16_graffiti');
    vkify.registerSetting('ovkHat', true, 'ovkhat');
    vkify.registerSetting('postViews', true, 'vkify16_postviews');
    vkify.registerSetting('replyTree', true, 'vkify16_reply_tree');

    window.toggleDarkMode = function (enabled) {
        toggleTheme(enabled, 'dark-mode', 'dark-mode-css', 'core/dark_mode.css');
    };

    function refreshLiveMessengerChrome() {
        const im = window.im;
        const page = im?.getTab?.('messenger')?.render_class;
        if (!page?.container?.isConnected || typeof im?.messenger?.update !== 'function') return;
        try {
            Promise.resolve(im.messenger.update()).catch((e) => vkify.warn('Messenger refresh failed:', e));
        } catch (e) {
            vkify.warn('Messenger refresh failed:', e);
        }
    }

    window.toggle2018Mode = function (enabled) {
        toggleTheme(enabled, 'mode-2018', '2018-mode-css', 'core/2018.css');
        syncArtworkSetting();
        refreshLiveMessengerChrome();
    };

    function updateArtworkCacheButton() {
        const btn = document.getElementById('vkify_clear_audio_artwork_cache');
        if (!btn) return;
        const count = vkify.musicPopup?.getArtworkCacheCount?.() ?? 0;
        const countEl = btn.querySelector('.settings_cache_count');
        if (countEl) countEl.textContent = count > 0 ? ` (${count})` : '';
        btn.disabled = count === 0;
    }

    function syncArtworkSetting() {
        const option = document.getElementById('vkify_audio_artwork_setting');
        if (option) option.hidden = !vkify.getSetting('mode2018');
        updateArtworkCacheButton();
        vkify.musicPopup?.refreshArtwork?.();
    }

    if (vkify.getSetting('darkMode')) {
        window.toggleDarkMode(true);
    }
    if (vkify.getSetting('mode2018')) {
        window.toggle2018Mode(true);
    }
    window.toggleOvkHat = (enabled) => {
        syncOvkHat(enabled);
    };
    if (vkify.getSetting('ovkHat')) window.toggleOvkHat(true);
    else window.toggleOvkHat(false);

    window.togglePostViews = function (enabled) {
        body.classList.toggle('no-post-views', !enabled);
    };
    window.togglePostViews(vkify.getSetting('postViews'));

    function bindSettingsToggles() {
        const bindToggle = (name, settingKey, applyFn) => {
            const cb = document.querySelector(`#vkifySettings input[name="${name}"]`);
            if (!cb || cb.dataset.vkifyBound) return;
            cb.dataset.vkifyBound = '1';
            cb.checked = !!vkify.getSetting(settingKey);
            cb.onchange = function() {
                vkify.setSetting(settingKey, this.checked);
                if (applyFn) applyFn(this.checked);
                window.vkifyShowSavedLabel?.(this);
            };
        };
        bindToggle('theme_mode', 'darkMode', window.toggleDarkMode);
        bindToggle('mode_2018', 'mode2018', window.toggle2018Mode);
        bindToggle('audio_artwork', 'audioArtwork', syncArtworkSetting);
        const clearCacheBtn = document.getElementById('vkify_clear_audio_artwork_cache');
        if (clearCacheBtn && !clearCacheBtn.dataset.vkifyBound) {
            clearCacheBtn.dataset.vkifyBound = '1';
            clearCacheBtn.onclick = function () {
                if (typeof vkify.musicPopup?.clearArtworkCache === 'function') {
                    vkify.musicPopup.clearArtworkCache();
                } else {
                    ls.remove('vkify.audio.artworkCache');
                }
                updateArtworkCacheButton();
                window.vkifyShowSavedLabel?.(this, window.vkifylang?.audio_artwork_cache_cleared);
            };
        }
        syncArtworkSetting();
        bindToggle('vkgraffiti', 'vkGraffiti', null);
        bindToggle('ovkhat', 'ovkHat', window.toggleOvkHat);
        bindToggle('post_views', 'postViews', window.togglePostViews);
        bindToggle('reply_tree', 'replyTree');
    }

    vkify.onPageLifecycle('afterPageReady', bindSettingsToggles, 'after');
})();
