(function () {
    if (window.vkify) {
        return;
    }

    window.ge = function (el) { return document.getElementById(el); };
    window.geByClass = function (el) { return document.querySelector('.' + el); };
    window.geByClass1 = function (el) { return document.querySelectorAll('.' + el); };

    const hookedFunctions = {};
    const onceRegistry = {};
    const StaticFiles = new Map();
    const staticEvents = new WeakMap();
    for (const event of ['load', 'error']) {
        document.addEventListener(event, ({ target }) => {
            if (target?.matches?.('script[src], link[rel="stylesheet"]')) staticEvents.set(target, event);
        }, true);
    }
    let resourceBase = null;
    let themeBase = null;
    function debugEnabled() {
        if (new URLSearchParams(location.search).has('vkify_debug')) return true;
        try {
            return localStorage.getItem('vkify_debug') === '1';
        } catch {
            return false;
        }
    }
    function debug(...args) {
        if (debugEnabled()) console.log('[stManager]', ...args);
    }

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

    function staticAsset(file) {
        const asset = typeof file === 'string' ? { url: file } : file;
        const source = asset.node;
        const inline = source?.tagName === 'STYLE';
        const path = asset.url || source?.getAttribute('src') || source?.getAttribute('href');
        const url = inline ? null : new URL(path?.startsWith('/') || /^https?:/i.test(path)
            ? path : getResourceUrl(path), location.href);
        if (!inline && (!path || url.origin !== location.origin
            || ![resourceBase && new URL(resourceBase, location.href).pathname + '/', '/assets/packages/static/']
                .some(base => base && url.pathname.startsWith(base))
            && !/^\/language\/[\w.-]+\.js$/.test(url.pathname))) {
            throw new Error('Unknown static asset: ' + path);
        }
        const type = inline || url.pathname.endsWith('.css') ? 'style'
            : (asset.module || source?.type === 'module' ? 'module' : 'script');
        const attributes = ['crossorigin', 'integrity', 'referrerpolicy', 'media', 'nonce'];
        const key = inline ? JSON.stringify(['inline', asset.slot, source.textContent])
            : JSON.stringify([type, url.href, ...attributes.map(name => source?.getAttribute(name) ?? null)]);
        return { ...asset, url, type, inline, key };
    }

    function waitForStatic(node, label, insert, signal) {
        return new Promise((resolve, reject) => {
            const finish = error => {
                clearTimeout(timer);
                node.removeEventListener('load', loaded);
                node.removeEventListener('error', failed);
                signal?.removeEventListener('abort', aborted);
                window.removeEventListener('error', evaluationFailed);
                if (error) reject(error);
                else resolve(node);
            };
            const loaded = () => finish();
            const failed = () => finish(new Error('Failed to load ' + label));
            const aborted = () => finish(signal.reason);
            const evaluationFailed = event => {
                if (node.tagName !== 'SCRIPT' || event.filename !== node.src) return;
                const error = new Error('Script evaluation failed: ' + label);
                error.evaluationFailed = true;
                finish(error);
            };
            const timer = setTimeout(failed, 15000);
            node.addEventListener('load', loaded);
            node.addEventListener('error', failed);
            signal?.addEventListener('abort', aborted, { once: true });
            if (node.tagName === 'SCRIPT') window.addEventListener('error', evaluationFailed);
            if (signal?.aborted) aborted();
            else insert?.();
        });
    }

    function ensureStatic(asset, adopted) {
        const { key, type, url, inline, slot } = asset;
        const owner = asset.owner ?? 'shared';
        let entry = StaticFiles.get(key);
        if (entry) {
            if (owner) entry.owners.add(owner);
            debug('cache hit', asset.url?.href ?? key, 'owners:', entry.owners);
            return entry;
        }
        debug('register', asset.url?.href ?? key, 'type:', type ?? asset.type ?? '?', 'owner:', owner);
        const node = adopted || document.createElement(inline ? 'style' : type === 'style' ? 'link' : 'script');
        if (!adopted && asset.node) {
            for (const { name, value } of asset.node.attributes) {
                if (!['src', 'href', 'async', 'defer'].includes(name) && !name.startsWith('on')) {
                    node.setAttribute(name, value);
                }
            }
            if (inline) node.textContent = asset.node.textContent;
        }
        entry = { node, owners: new Set(owner ? [owner] : []), ready: false, controller: new AbortController() };
        StaticFiles.set(key, entry);
        if (asset.id) node.id = asset.id;
        if (!adopted && !inline) {
            if (type === 'style') {
                node.rel = 'stylesheet';
                node.href = url.href;
            } else {
                if (type === 'module') node.type = 'module';
                node.src = url.href;
                node.async = false;
            }
        }
        const insert = () => {
            if (type !== 'style') {
                document.body.appendChild(node);
            } else if (asset.after && ge(asset.after)) {
                ge(asset.after).after(node);
            } else {
                const anchor = ge('vkify-css-slot-' + (slot || url?.pathname.split('/').pop().slice(0, -4)));
                if (anchor) anchor.before(node);
                else insertHeadNodeBeforeOverrides(node);
            }
        };
        if (inline || (adopted && (asset.ready || adopted.sheet || staticEvents.get(adopted) === 'load'))) {
            if (!adopted) insert();
            entry.ready = true;
            entry.promise = Promise.resolve(node);
        } else if (adopted && staticEvents.get(adopted) === 'error') {
            StaticFiles.delete(key);
            entry.promise = Promise.reject(new Error('Failed to load ' + url.href));
        } else {
            entry.promise = waitForStatic(node, url.href, adopted ? null : insert, entry.controller.signal).then(() => {
                entry.ready = true;
                debug('ready', url.href);
                return node;
            }, error => {
                debug('failed', url.href, error?.message ?? error);
                if (!error.evaluationFailed && StaticFiles.get(key) === entry) StaticFiles.delete(key);
                node.remove();
                throw error;
            });
        }
        return entry;
    }

    window.stManager = {
        add(files, callback, async) {
            try {
                if (!Array.isArray(files) && !callback) {
                    debug('add', files?.url ?? files?.node?.src ?? files?.node?.href ?? files);
                    return ensureStatic(staticAsset(files)).promise;
                }
                const assets = (Array.isArray(files) ? files : [files]).map(staticAsset);
                debug('add', assets.map(a => a.url?.href ?? 'inline'), 'callback:', !!callback, 'async:', async === true);
                const cached = assets.map(asset => StaticFiles.get(asset.key));
                if (callback && cached.every(entry => entry?.ready) && async !== true) {
                    assets.forEach(asset => ensureStatic(asset));
                    return Promise.resolve(callback());
                }
                const loaded = [];
                let sequence = Promise.resolve();
                for (const asset of assets) {
                    const request = asset.type === 'style' ? ensureStatic(asset).promise
                        : sequence.then(() => ensureStatic(asset).promise);
                    loaded.push(request);
                    if (asset.type !== 'style') sequence = request;
                }
                return Promise.all(loaded).then(nodes => {
                    if (!callback) return Array.isArray(files) ? nodes : nodes[0];
                    if (async === true && cached.every(entry => entry?.ready)) {
                        return new Promise(resolve => setTimeout(resolve, 0)).then(callback);
                    }
                    return callback();
                });
            } catch (error) {
                return Promise.reject(error);
            }
        },
        done(file) {
            const entry = StaticFiles.get(staticAsset(file).key);
            if (entry && !entry.ready) {
                entry.ready = true;
                entry.node.dispatchEvent(new Event('load'));
            }
        },
        async adopt(node, options = {}) {
            debug('adopt', node?.src || node?.href || node?.tagName, 'owner:', options.owner);
            return ensureStatic(staticAsset({ node, ...options }), node).promise;
        },
        has(file) {
            try {
                return Boolean(StaticFiles.get(staticAsset(file).key)?.ready);
            } catch {
                return false;
            }
        },
        release(owner) {
            debug('release', owner);
            for (const [key, entry] of StaticFiles) {
                if (entry.owners.delete(owner) && !entry.owners.size && (!entry.ready || entry.node.tagName !== 'SCRIPT')) {
                    StaticFiles.delete(key);
                    debug('unload', entry.node.src || entry.node.href || 'inline', 'owner:', owner);
                    if (!entry.ready) entry.controller.abort();
                    entry.node.remove();
                }
            }
        },
        async preload(file, signal) {
            const asset = staticAsset(file);
            if (asset.inline || StaticFiles.has(asset.key)) return;
            const link = document.createElement('link');
            link.rel = asset.type === 'module' ? 'modulepreload' : 'preload';
            link.as = asset.type === 'style' ? 'style' : 'script';
            link.href = asset.url.href;
            for (const attr of ['crossorigin', 'integrity', 'referrerpolicy']) {
                if (asset.node?.hasAttribute(attr)) link.setAttribute(attr, asset.node.getAttribute(attr));
            }
            try {
                await waitForStatic(link, link.href, () => document.head.appendChild(link), signal);
            } finally {
                link.remove();
            }
        },
    };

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

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn, { once: true });
        } else {
            fn();
        }
    }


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
        onPage: onPage,
        onPageLifecycle: onPageLifecycle,
        runPageLifecycle: runPageLifecycle,

        hook: hookFunc,
        unhook: unhookFunc,

        hash: genHash,

        getCookie: getCookie,
        setCookie: setCookie,

        navigate: navigate,
        getCsrf: getCsrf,
        debounce: debounce,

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
