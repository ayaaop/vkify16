(function () {
    if (window.vkify) {
        return;
    }

    window.ge = function (el) { return document.getElementById(el); };
    window.geByClass = function (el) { return document.querySelector('.' + el); };
    window.geByClass1 = function (el) { return document.querySelectorAll('.' + el); };

    const loadedStyles = {};
    const pendingStyles = {};
    const pendingScripts = {};
    const hookedFunctions = {};
    const onceRegistry = {};
    let resourceBase = null;
    let themeBase = null;

    function genHash(str) {
        let hash = 0;
        for (const char of str) {
            hash = (hash << 5) - hash + char.charCodeAt(0);
            hash |= 0;
        }
        return hash;
    }

    function hookFunc(target, funcName, callback, mode) {
        mode = mode || 'after';
        const original = target[funcName];
        if (typeof original !== 'function') {
            console.warn('[vkify] Cannot hook non-function:', funcName);
            return null;
        }

        const hookId = 'hook_' + genHash(original.toString() + funcName + Date.now());

        hookedFunctions[hookId] = {
            mode: mode,
            original: original,
            target: target,
            name: funcName
        };

        target[funcName] = function (...args) {
            if (mode === 'before') {
                callback.apply(this, args);
                return original.apply(this, args);
            }

            if (mode === 'replace') {
                return callback.apply(this, args);
            }

            if (mode === 'then') {
                const result = original.apply(this, args);
                callback.apply(this, args);
                return result;
            }

            const result = original.apply(this, args);
            if (result instanceof Promise) {
                return result.then(async (resolved) => {
                    await callback.apply(this, args);
                    return resolved;
                });
            }
            callback.apply(this, args);
            return result;
        };

        return hookId;
    }

    function unhookFunc(hookId) {
        const hooked = hookedFunctions[hookId];
        if (!hooked) {
            console.warn('[vkify] hook not found:', hookId);
            return false;
        }
        try {
            hooked.target[hooked.name] = hooked.original;
            delete hookedFunctions[hookId];
            return true;
        } catch (e) {
            console.error('[vkify] failed to unhook:', hookId, e);
            return false;
        }
    }

    function insertHeadNodeBeforeOverrides(node) {
        if (node.id === 'dark-mode-css' || node.id === '2018-mode-css') {
            document.head.appendChild(node);
            return;
        }
        const anchor = ge('dark-mode-css') || ge('2018-mode-css') || document.querySelector('link[href*="/resource/css/mobile.css"]');
        if (anchor && anchor.parentNode === document.head) {
            document.head.insertBefore(node, anchor);
        } else {
            document.head.appendChild(node);
        }
    }

    function loadStyle(style, id, remoteUrl) {
        if (!id) {
            id = 'vkify_stl_' + genHash(style || remoteUrl || '');
        }
        if (!ge(id)) {
            if (!style && remoteUrl) {
                const link = document.createElement('link');
                link.rel = 'stylesheet';
                link.className = 'vkify_style';
                link.id = id;
                link.href = remoteUrl;
                insertHeadNodeBeforeOverrides(link);
            } else if (style) {
                const styleEl = document.createElement('style');
                styleEl.className = 'vkify_style';
                styleEl.id = id;
                styleEl.textContent = style;
                insertHeadNodeBeforeOverrides(styleEl);
            }
        }
        loadedStyles[id] = style || remoteUrl;
        return id;
    }

    function unloadStyle(id) {
        const el = ge(id);
        if (el) el.remove();
        if (!loadedStyles[id]) return false;

        delete loadedStyles[id];
        delete pendingStyles[id];
        return true;
    }

    function ensureStyle(nameOrUrl, id) {
        const isPath = /[/.]/.test(nameOrUrl);
        const rel = isPath ? nameOrUrl : ('css/' + nameOrUrl + '.css');
        const key = String(nameOrUrl).replace(/^.*\/|\.css(?:\?.*)?$/g, '');
        const styleId = id || ('vkify-style-' + key);

        if (pendingStyles[styleId]) {
            return pendingStyles[styleId];
        }
        const existingRoute = document.querySelector('link[rel="stylesheet"][data-vkify-route-style="' + key + '"]');
        if (existingRoute || ge(styleId)) {
            return Promise.resolve(existingRoute || ge(styleId));
        }

        const href = /^https?:\/\/|^\//.test(rel) && rel.includes('/themepack/')
            ? rel
            : getResourceUrl(rel);
        const slot = ge('vkify-css-slot-' + key);
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        // Slotted interaction styles stay available across route changes.
        if (!slot) link.className = 'vkify_style';
        link.id = styleId;
        link.href = href;
        loadedStyles[styleId] = href;

        const promise = new Promise((resolve, reject) => {
            const done = () => {
                delete pendingStyles[styleId];
                resolve(link);
            };
            link.addEventListener('load', done, { once: true });
            link.addEventListener('error', () => {
                if (!slot) {
                    done();
                    return;
                }
                unloadStyle(styleId);
                reject(new Error('Failed to load stylesheet: ' + href));
            }, { once: true });
            if (slot) slot.before(link);
            else insertHeadNodeBeforeOverrides(link);
        });
        pendingStyles[styleId] = promise;
        return promise;
    }

    function ensureScript(pathOrUrl, opts) {
        opts = opts || {};
        const href = /^https?:\/\/|^\//.test(pathOrUrl) && (pathOrUrl.includes('/themepack/') || pathOrUrl.includes('/assets/'))
            ? pathOrUrl
            : getResourceUrl(pathOrUrl.startsWith('js/') || pathOrUrl.startsWith('/js/') ? pathOrUrl : ('js/' + pathOrUrl));

        if (window.router && typeof window.router.loadScriptOnce === 'function') {
            return window.router.loadScriptOnce(href, opts);
        }
        if (pendingScripts[href]) {
            return pendingScripts[href];
        }
        const promise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            if (opts.id) s.id = opts.id;
            s.src = href;
            s.async = true;
            s.onload = () => resolve(s);
            s.onerror = reject;
            document.head.appendChild(s);
        });
        pendingScripts[href] = promise;
        return promise;
    }

    const settingsCookieDays = 365;
    let settings = {};
    const defaults = {};
    const cookieNames = {};

    function getCookie(name) {
        const m = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([.$?*|{}()[\]\\\/+^])/g, '\\$1') + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : null;
    }

    function setCookie(name, value, days) {
        let expires = '';
        if (days) {
            const d = new Date();
            d.setTime(d.getTime() + (days * 24 * 60 * 60 * 1000));
            expires = '; expires=' + d.toUTCString();
        }
        document.cookie = name + '=' + encodeURIComponent(value) + expires + '; path=/; SameSite=Lax';
    }

    function registerSetting(key, defaultValue, cookieName) {
        defaults[key] = defaultValue;
        cookieNames[key] = cookieName || ('vkify_' + key);
        const stored = getCookie(cookieNames[key]);
        if (stored !== null) {
            settings[key] = stored === '1' || stored === 'true';
        } else {
            settings[key] = defaultValue;
        }
    }

    function loadSettings() {
        for (const key in cookieNames) {
            const stored = getCookie(cookieNames[key]);
            if (stored !== null) {
                settings[key] = stored === '1' || stored === 'true';
            } else if (!settings.hasOwnProperty(key)) {
                settings[key] = defaults[key];
            }
        }
    }

    function saveSettings() {
        for (const key in cookieNames) {
            setCookie(cookieNames[key], settings[key] ? '1' : '0', settingsCookieDays);
        }
    }

    function setSetting(key, value) {
        settings[key] = value;
        if (cookieNames[key]) {
            setCookie(cookieNames[key], value ? '1' : '0', settingsCookieDays);
        }
    }

    function getSetting(key) {
        return settings.hasOwnProperty(key) ? settings[key] : defaults[key];
    }

    function restoreDefaults() {
        settings = Object.assign({}, defaults);
        saveSettings();
    }

    function detectBasePaths() {
        if (resourceBase) return;
        const cs = document.currentScript;
        if (cs && cs.src) {
            resourceBase = cs.src.replace(/\/js\/core\/vkify\.js(?:\?.*)?$/, '');
            themeBase = resourceBase.replace(/\/resource$/, '');
        }
    }
    detectBasePaths();

    function getResourceUrl(path) {
        if (!resourceBase) detectBasePaths();
        if (!path) return resourceBase || '';
        const sep = path.startsWith('/') ? '' : '/';
        return (resourceBase || '') + sep + path;
    }

    function getThemeUrl(path) {
        if (!themeBase) detectBasePaths();
        if (!path) return themeBase || '';
        const sep = path.startsWith('/') ? '' : '/';
        return (themeBase || '') + sep + path;
    }

    function once(key, fn) {
        if (onceRegistry[key]) return onceRegistry[key].result;
        onceRegistry[key] = { executed: true, result: undefined };
        if (typeof fn === 'function') {
            onceRegistry[key].result = fn();
        }
        return onceRegistry[key].result;
    }

    function hasRun(key) {
        return !!onceRegistry[key];
    }

    function bindOnce(key, setupFn) {
        if (onceRegistry['bind_' + key]) return false;
        onceRegistry['bind_' + key] = { executed: true };
        if (typeof setupFn === 'function') {
            setupFn();
        }
        return true;
    }

    function navigate(url, options = null) {
        if (window.router && typeof window.router.route === 'function') {
            window.router.route(options ? { url, ...options } : url);
        } else {
            window.location.href = url;
        }
    }

    function getCsrf() {
        return window.router?.csrf ?? document.querySelector('meta[name="csrf"]')?.getAttribute('value') ?? '';
    }

    function debounce(fn, ms) {
        let timer;
        return function (...args) {
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), ms);
        };
    }

    // Shared by tooltip/menu systems picking a trigger side with viewport room
    // (tooltips.js, tooltips-simple.js, action-menu.js).
    function getOptimalPlacement(element) {
        const rect = element.getBoundingClientRect();
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

        const space = {
            top: rect.top,
            bottom: viewportHeight - rect.bottom,
            left: rect.left,
            right: viewportWidth - rect.right,
        };

        const minSpace = 100;
        let placement = 'top';

        if (space.bottom > space.top && space.bottom > minSpace) {
            placement = 'bottom';
        } else if (space.top > minSpace) {
            placement = 'top';
        } else if (space.right > space.left && space.right > minSpace) {
            placement = 'right';
        } else if (space.left > minSpace) {
            placement = 'left';
        }

        if (rect.top < 50 && placement === 'top') {
            placement = 'bottom';
        }

        return placement;
    }

    const PUBLIC_API_METHODS = new Set([
        'execute',
        'auth.validateAccount',
        'auth.getTokenSecure',
        'ovk.version',
        'ovk.test',
        'ovk.chickenWings',
        'ovk.nuggets',
        'ovk.getMirrors',
        'ovk.aboutInstance',
        'users.get',
        'users.search',
        'groups.getById',
        'groups.search',
        'wall.getById',
        'video.get',
        'video.getUserVideos',
        'audio.getRecommendations',
        'audio.getPlaylistById',
        'utils.getServerTime',
        'utils.resolveScreenName',
        'utils.resolveGuid',
        'stickers.getProducts',
        'stickers.getStockItems',
        'stickers.getStickersKeywords',
    ]);

    function isLoggedIn() {
        return Number(window.openvk?.current_id || 0) > 0;
    }

    function getAuthRequiredMessage() {
        return window.vkifylang?.auth_required_action
            || 'Please <a href="/">log in</a> or <a href="/register">register</a> to do that.';
    }

    let authRequiredNoticeAt = 0;
    let lastUserActionAt = 0;
    for (const eventName of ['pointerdown', 'keydown', 'submit']) {
        document.addEventListener(eventName, event => {
            if (event.isTrusted) lastUserActionAt = Date.now();
        }, { capture: true, passive: true });
    }

    function showAuthRequiredNotification() {
        const now = Date.now();
        if (now - authRequiredNoticeAt < 4000) return;
        if (document.readyState !== 'complete' || window.router?.isNavigationInProgress?.()) return;
        if (now - lastUserActionAt > 5000) return;
        if (navigator.userActivation && !navigator.userActivation.isActive) return;
        authRequiredNoticeAt = now;

        const title = typeof tr === 'function' ? tr('login_required_error') : 'Not enough permissions';
        if (typeof NewNotification === 'function') {
            NewNotification(title, getAuthRequiredMessage(), null, () => {}, 5000, false);
        }
    }

    function requireAuth() {
        if (isLoggedIn()) return true;
        showAuthRequiredNotification();
        return false;
    }

    function waitForOpenvkConfig() {
        if (window.openvk || document.readyState === 'complete') return Promise.resolve();
        return new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
    }

    function apiMethodNeedsAuth(method, params) {
        const methodName = String(method);
        if (methodName === 'execute') {
            const code = String(params?.code || '');
            const apiCallPattern = /\bAPI\.([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)/gi;
            let match;
            while ((match = apiCallPattern.exec(code)) !== null) {
                if (!PUBLIC_API_METHODS.has(`${match[1]}.${match[2]}`)) return true;
            }
            return false;
        }

        return !PUBLIC_API_METHODS.has(methodName);
    }

    function installApiAuthGate() {
        if (!window.OVKAPI?.call || window.OVKAPI.call.__vkifyAuthGate) return;

        const originalCall = window.OVKAPI.call.bind(window.OVKAPI);
        window.OVKAPI.call = async function (method, params = {}, return_exception = false, version = null) {
            if (!method) return originalCall(method, params, return_exception, version);

            await waitForOpenvkConfig();
            const hasAccessToken = params && typeof params === 'object' && !!params.access_token;
            if (isLoggedIn() || hasAccessToken || !apiMethodNeedsAuth(method, params)) {
                return originalCall(method, params, return_exception, version);
            }

            const apiMessage = getAuthRequiredMessage().replace(/<[^>]+>/g, '');
            showAuthRequiredNotification();
            if (return_exception == true) {
                return { error: { error_code: 5, error_msg: apiMessage } };
            }

            const error = new Error(apiMessage);
            error.error_code = 5;
            error.error = { error_code: 5, error_msg: apiMessage };
            throw error;
        };
        window.OVKAPI.call.__vkifyAuthGate = true;
    }
    installApiAuthGate();

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn, { once: true });
        } else {
            fn();
        }
    }

    function onPageReady() {}

    function createRequestScope() {
        let active = null;
        let generation = 0;
        let closed = false;

        return {
            get isClosed() { return closed; },
            next(parentSignal = null) {
                active?.abort();
                const controller = new AbortController();
                active = controller;
                const current = ++generation;
                if (parentSignal?.aborted) controller.abort();
                else if (parentSignal) {
                    parentSignal.addEventListener('abort', () => controller.abort(), {
                        once: true,
                        signal: controller.signal
                    });
                }
                if (closed) controller.abort();
                return {
                    signal: controller.signal,
                    isLatest: () => !closed && current === generation,
                    isCurrent: () => !closed && !controller.signal.aborted && current === generation
                };
            },
            close() {
                closed = true;
                generation++;
                active?.abort();
            }
        };
    }

    const pageLifecycleCallbacks = {
        beforePageLeave: { before: [], after: [] },
        afterPageSwap: { before: [], after: [] },
        afterPageReady: { before: [], after: [] },
    };

    function onPageLifecycle(phase, callback, priority = 'after') {
        const bucket = pageLifecycleCallbacks[phase];
        if (!bucket || typeof callback !== 'function') return () => {};
        const group = priority === 'before' ? bucket.before : bucket.after;
        const entry = { callback };
        group.push(entry);
        return () => {
            const idx = group.indexOf(entry);
            if (idx !== -1) group.splice(idx, 1);
        };
    }

    async function runPageLifecycle(phase, context = {}) {
        const bucket = pageLifecycleCallbacks[phase];
        if (!bucket) return;
        for (const { callback } of bucket.before) {
            await callback(context);
        }
        for (const { callback } of bucket.after) {
            await callback(context);
        }
    }

    function onPage(fn) {
        ready(fn);
        return onPageLifecycle('afterPageReady', fn);
    }

    const domObserverCallbacks = [];
    let sharedDomObserver = null;

    function observeDOM(callback, options = {}) {
        if (typeof callback !== 'function') return null;
        const id = 'obs_' + genHash(callback.toString() + Date.now());
        domObserverCallbacks.push({ id, callback, filter: options.filter || null });

        if (!sharedDomObserver) {
            sharedDomObserver = new MutationObserver((mutations) => {
                for (const { callback, filter } of domObserverCallbacks) {
                    try {
                        if (filter) {
                            const filtered = mutations.filter(m => filter(m));
                            if (filtered.length) callback(filtered);
                        } else {
                            callback(mutations);
                        }
                    } catch (e) {
                        console.warn('[vkify] DOM observer callback error:', e);
                    }
                }
            });
            ready(() => {
                sharedDomObserver.observe(document.body, { childList: true, subtree: true });
            });
        }
        return id;
    }

    function unobserveDOM(id) {
        const idx = domObserverCallbacks.findIndex(c => c.id === id);
        if (idx !== -1) {
            domObserverCallbacks.splice(idx, 1);
            return true;
        }
        return false;
    }

    window.vkify = {
        onPageReady: onPageReady,
        onPage: onPage,
        onPageLifecycle: onPageLifecycle,
        runPageLifecycle: runPageLifecycle,

        hook: hookFunc,
        unhook: unhookFunc,

        loadStyle: loadStyle,
        unloadStyle: unloadStyle,
        ensureStyle: ensureStyle,
        ensureScript: ensureScript,
        get loadedStyles() { return Object.assign({}, loadedStyles); },

        get settings() { return settings; },
        set settings(val) { settings = val; },
        registerSetting: registerSetting,
        getSetting: getSetting,
        setSetting: setSetting,
        loadSettings: loadSettings,
        saveSettings: saveSettings,
        restoreDefaults: restoreDefaults,
        get defaults() { return Object.assign({}, defaults); },

        hash: genHash,

        getCookie: getCookie,
        setCookie: setCookie,

        navigate: navigate,
        getCsrf: getCsrf,
        debounce: debounce,
        getOptimalPlacement: getOptimalPlacement,
        isLoggedIn: isLoggedIn,
        requireAuth: requireAuth,

        resourceUrl: getResourceUrl,
        themeUrl: getThemeUrl,
        get resourceBase() { return resourceBase; },
        get themeBase() { return themeBase; },

        once: once,
        hasRun: hasRun,
        bindOnce: bindOnce,
        ready: ready,
        createRequestScope: createRequestScope,

        observeDOM: observeDOM,
        unobserveDOM: unobserveDOM,

        log: function (...args) {
            console.log('[vkify]', ...args);
        },

        warn: function (...args) {
            console.warn('[vkify]', ...args);
        },

        error: function (...args) {
            console.error('[vkify]', ...args);
        }
    };

})();

vkify.ready(() => {
    const currentTheme = document.body.getAttribute('data-themepack');
    if (currentTheme !== 'vkify16') {
        if (typeof NewNotification === 'function') {
            NewNotification(
                window.vkifylang?.something_not_right || "Something isn't right.",
                window.vkifylang?.themepack_warn || "Please set \"VKify16\" in the styles settings again, or reload the page.",
                null,
                () => {},
                2147483647,
                false
            );
        }
    }



    const musicKeysDown = [32, 37, 39, 107, 109];
    const musicKeysUp = [87, 65, 83, 68, 82, 77];

    const handleKeyPropagation = (e) => {
        const target = e.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
            const keysToBlock = e.type === 'keydown' ? musicKeysDown : (e.type === 'keyup' ? musicKeysUp : []);
            if (keysToBlock.includes(e.keyCode || e.which)) {
                e.stopPropagation();
            }
        }
    };

    document.documentElement.addEventListener('keydown', handleKeyPropagation, false);
    document.documentElement.addEventListener('keyup', handleKeyPropagation, false);
});
