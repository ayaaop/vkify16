(function () {
    if (window.vkify) {
        return;
    }

    window.ge = function (el) { return (typeof el === 'string' || typeof el === 'number') ? document.getElementById(el) : el; };
    window.geByTag = function (tag, node) { return Array.from((ge(node) || document).getElementsByTagName(tag)); };
    window.geByTag1 = function (tag, node) { return (ge(node) || document).getElementsByTagName(tag)[0] || null; };
    window.geByClass = function (cls, node, tag) {
        const root = ge(node) || document;
        if (!tag) return Array.from(root.getElementsByClassName(cls));
        const re = new RegExp('(^|\\s)' + cls + '(\\s|$)');
        return Array.from(root.getElementsByTagName(tag)).filter(el => re.test(el.className));
    };
    window.geByClass1 = function (cls, node, tag) {
        const root = ge(node) || document;
        if (!tag) return root.getElementsByClassName(cls)[0] || null;
        return window.geByClass(cls, root, tag)[0] || null;
    };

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
                const anchor = ge('vkify-css-slot-' + (slot || url?.pathname.split('/').pop().slice(0, -4)))
                    || ge('vkify-css-slot-components');
                if (anchor) anchor.before(node);
                else document.head.appendChild(node);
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
            resourceBase = cs.src.replace(/\/js\/core\/common\.js(?:\?.*)?$/, '');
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

    function getAvatarUrl(src, { group = false, deactivated = false } = {}) {
        if (deactivated) return getResourceUrl('deactivated_200.png');
        if (typeof src === 'string' && src.trim()) {
            try {
                const url = new URL(src, location.href);
                if (/^https?:$/.test(url.protocol)) {
                    const stock = /^\/assets\/packages\/static\/openvk\/img\/(banned\.jpg|camera_(?:50|100|200)\.png)$/.exec(url.pathname);
                    if (stock?.[1] === 'banned.jpg') return getResourceUrl('deactivated_200.png');
                    if (!stock) return url.href;
                }
            } catch { /* Use the theme placeholder. */ }
        }
        return getResourceUrl(group ? 'community_200.png' : 'camera_200.png');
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

    const cancelStack = new Map();
    function cancelStackPush(key, close) {
        cancelStack.delete(key);
        cancelStack.set(key, close);
        return () => cancelStack.delete(key);
    }
    document.addEventListener('keyup', event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        while (cancelStack.size) {
            const [key, close] = Array.from(cancelStack).at(-1);
            cancelStack.delete(key);
            if (close() === false) continue;
            event.preventDefault();
            event.stopImmediatePropagation();
            break;
        }
    }, true);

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

    function isChecked(el) {
        el = ge(el);
        return (el?.control ? el.control.checked : hasClass(el, 'on')) ? 1 : '';
    }

    function checkbox(el, v) {
        el = ge(el);
        const input = el?.control;
        if (input ? input.matches(':disabled') : !el || hasClass(el, 'disabled')) return;
        if (v === undefined) v = !isChecked(el);

        if (input) {
            if (input.checked !== !!v) input.click();
        } else {
            toggleClass(el, 'on', v);
            el.setAttribute('aria-checked', v ? 'true' : 'false');
        }
        return false;
    }

    function radiobtn(el, v, group) {
        el = ge(el);
        if (el?.control) {
            if (!el.control.matches(':disabled')) el.control.click();
            return;
        }
        if (!group || hasClass(el, 'disabled')) return;
        each(group.els, function (_, radio) {
            const checked = radio === el;
            toggleClass(radio, 'on', checked);
            radio.setAttribute('aria-checked', checked ? 'true' : 'false');
            radio.tabIndex = checked ? 0 : -1;
        });
        return group.val = v;
    }

    window.vkify = {
        onPage: onPage,
        onPageLifecycle: onPageLifecycle,
        runPageLifecycle: runPageLifecycle,
        checkbox,
        radiobtn,

        hook: hookFunc,
        unhook: unhookFunc,

        hash: genHash,

        getCookie: getCookie,
        setCookie: setCookie,

        navigate: navigate,
        getCsrf: getCsrf,
        debounce: debounce,

        resourceUrl: getResourceUrl,
        getAvatarUrl,
        themeUrl: getThemeUrl,
        get resourceBase() { return resourceBase; },
        get themeBase() { return themeBase; },

        once: once,
        hasRun: hasRun,
        bindOnce: bindOnce,
        ready: ready,
        createRequestScope: createRequestScope,
        cancelStackPush,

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

    const defineGlobal = (name, value) => {
        if (window[name] === undefined) window[name] = value;
    };

    const isFn = v => typeof v === 'function';
    const isArr = Array.isArray;
    const isObj = v => Object.prototype.toString.call(v) === '[object Object]';
    const toArray = v => (v == null ? [] : (isArr(v) || (typeof v === 'object' && 'length' in v && typeof v !== 'string' && !v.nodeType && v !== window)) ? Array.from(v) : [v]);

    defineGlobal('isFunction', isFn);
    defineGlobal('isArray', isArr);
    defineGlobal('isObject', isObj);
    defineGlobal('isEmpty', o => {
        if (!o) return true;
        if (isArr(o)) return o.length === 0;
        if (typeof o === 'object') return Object.keys(o).length === 0;
        return false;
    });
    defineGlobal('each', (obj, cb) => {
        if (!obj || !isFn(cb)) return obj;
        if (typeof obj.length === 'number' && !isFn(obj) && obj !== window) {
            for (let i = 0; i < obj.length; i++) {
                if (cb.call(obj[i], i, obj[i]) === false) break;
            }
        } else {
            for (const k in obj) {
                if (Object.prototype.hasOwnProperty.call(obj, k)) {
                    if (cb.call(obj[k], k, obj[k]) === false) break;
                }
            }
        }
        return obj;
    });
    defineGlobal('extend', (target, ...sources) => Object.assign(target || {}, ...sources));
    defineGlobal('clone', (obj, req) => {
        if (!obj || typeof obj !== 'object') return obj;
        if (isArr(obj)) return obj.map(item => (req ? window.clone(item, true) : item));
        const copy = {};
        for (const k in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, k)) {
                copy[k] = req ? window.clone(obj[k], true) : obj[k];
            }
        }
        return copy;
    });
    defineGlobal('trim', s => String(s ?? '').trim());
    defineGlobal('stripHTML', s => String(s ?? '').replace(/<(?:.|\s)*?>/g, ''));
    defineGlobal('clean', s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
    defineGlobal('unclean', s => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));

    function isSameDate(first, second) {
        const a = new Date(first);
        const b = new Date(second);
        return a.getFullYear() === b.getFullYear() &&
            a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    }
    defineGlobal('isSameDate', isSameDate);

    vkify.getDateText = function (timestamp, { dateOnly = false } = {}) {
        const seconds = Number(timestamp);
        const date = new Date(seconds * 1000);
        if (!seconds || !Number.isFinite(date.getTime())) return '';
        const now = new Date();
        const diff = (now - date) / 1000;
        const candidate = window.openvk?.locale || document.documentElement.lang || undefined;
        let locale;
        try { locale = Intl.getCanonicalLocales(candidate)[0]; } catch { /* Use the browser locale. */ }
        const relative = (value, unit, numeric = 'always') =>
            new Intl.RelativeTimeFormat(locale, { numeric }).format(value, unit);
        if (diff >= 0 && diff < 60) return window.tr?.('time_just_now') || relative(0, 'second', 'auto');
        if (diff >= 60 && diff < 3600) return relative(-Math.floor(diff / 60), 'minute');
        if (diff >= 3600 && diff < 4 * 3600) return relative(-Math.floor(diff / 3600), 'hour');
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        if (isSameDate(date, now)) return relative(0, 'day', 'auto');
        if (isSameDate(date, yesterday)) return relative(-1, 'day', 'auto');
        return new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium', ...(dateOnly ? {} : { timeStyle: 'short' })
        }).format(date);
    };

    vkify.getSelectionText = function () {
        return window.getSelection()?.toString() || '';
    };

    defineGlobal('getCaretBoundingRect', node => {
        const empty = { left: 0, top: 0, bottom: 0 };
        const selection = node?.ownerDocument?.getSelection();
        if (!selection?.rangeCount || !node.contains(selection.focusNode)) return empty;
        const bounds = node.getBoundingClientRect();
        if (!bounds.height) return empty;

        const range = selection.getRangeAt(0).cloneRange();
        range.setStart(selection.focusNode, selection.focusOffset);
        range.collapse(true);
        const caret = range.getClientRects()[0];
        if (!caret) return empty;
        return {
            left: caret.left - bounds.left,
            top: caret.top - bounds.top,
            bottom: caret.bottom - bounds.top
        };
    });

    // Search variants: Cyrillic transliteration and Russian keyboard layout.
    const russian = Array.from({ length: 32 }, (_, index) => String.fromCharCode(0x430 + index));
    const latin = 'a b v g d e zh z i j k l m n o p r s t u f kh ts ch sh sch " y \' eh yu ya'.split(' ');
    const toLatin = new Map(russian.map((char, index) => [char, latin[index]]));
    toLatin.set('\u0451', 'yo');
    const toCyrillic = new Map(Array.from(toLatin, ([char, spelling]) => [spelling, char]));
    for (const [alias, spelling] of [['shch', 'sch'], ['h', 'kh'], ['c', 'ts']]) {
        toCyrillic.set(alias, toCyrillic.get(spelling));
    }
    const latinPattern = new RegExp(
        Array.from(toCyrillic.keys()).sort((a, b) => b.length - a.length).join('|'), 'gi'
    );
    const latKeys = "qwertyuiop[]asdfghjkl;'zxcvbnm,./`";
    const rusKeys = '\u0439\u0446\u0443\u043a\u0435\u043d\u0433\u0448\u0449\u0437\u0445\u044a' +
        '\u0444\u044b\u0432\u0430\u043f\u0440\u043e\u043b\u0434\u0436\u044d' +
        '\u044f\u0447\u0441\u043c\u0438\u0442\u044c\u0431\u044e.\u0451';
    const keyMap = new Map(Array.from(latKeys, (key, index) => [key, rusKeys[index]]));
    const reverseKeyMap = new Map(Array.from(keyMap, ([key, char]) => [char, key]));
    const russianLetters = /[\u0401\u0410-\u044f\u0451]/g;

    function mapSearchText(text, pattern, mapping) {
        const result = text.replace(pattern, token => {
            const value = mapping.get(token.toLowerCase());
            if (value === undefined) return token;
            return token === token.toUpperCase() && token !== token.toLowerCase() ? value.toUpperCase()
                : token[0] !== token[0].toLowerCase() ? value[0].toUpperCase() + value.slice(1) : value;
        });
        return result === text ? null : result;
    }

    defineGlobal('parseLatin', text => mapSearchText(text, latinPattern, toCyrillic));
    defineGlobal('parseCyr', text => mapSearchText(text, russianLetters, toLatin));
    defineGlobal('parseLatKeys', text => mapSearchText(text, /./g, keyMap));

    vkify.searchVariants = function (query) {
        const variants = [query];
        if (/[a-z]/i.test(query) && !/[\u0400-\u04ff]/.test(query)) {
            variants.push(window.parseLatKeys(query.toLowerCase()), window.parseLatin(query));
        } else if (/[\u0401\u0410-\u044f\u0451]/.test(query) && !/[a-z]/i.test(query)) {
            variants.push(mapSearchText(query, russianLetters, reverseKeyMap), window.parseCyr(query));
        }
        return [...new Set(variants.filter(Boolean))];
    };

    function clientAppUrl(value) {
        if (!value?.trim() || /^(null|undefined)$/i.test(value.trim())) return null;
        try {
            const url = new URL(value, location.href);
            return /^https?:$/.test(url.protocol) ? url.href : null;
        } catch {
            return null;
        }
    }

    vkify.mobileOnlineTip = function (el, immediate = false) {
        const { appName, appTag, appUrl, appImg } = el.dataset;
        const name = appName || appTag;
        if (!name || !window.showTooltip) return;
        const content = ce('div', { className: 'mott_content client_app_tip' });
        const icon = clientAppUrl(appImg);
        if (icon) content.append(ce('img', { src: icon, alt: '' }));
        const url = clientAppUrl(appUrl);
        const title = ce(url ? 'a' : 'strong', { textContent: name });
        if (url) title.href = url;
        const info = ce('div', { className: 'mott_text' });
        info.append(title, ce('div', { className: 'client_app_tip_label', textContent: window.tr('app') }));
        content.append(info);
        const tip = window.showTooltip(el, {
            content, className: 'mobile_tt', center: true, toup: false, shift: [0, 8],
            appendEl: document.body, showdt: immediate ? 0 : 200, hidedt: 200, hasover: true
        });
        content.addEventListener('focusout', event => {
            if (!content.contains(event.relatedTarget) && event.relatedTarget !== el) tip?.hide();
        });
    };

    const clientAppSelector = '.client_app[data-tippy-trigger="manual"]';
    const showClientAppTip = event => {
        const el = event.target.closest?.(clientAppSelector);
        if (el && !el.contains(event.relatedTarget)) vkify.mobileOnlineTip(el, event.type === 'focusin');
    };
    document.addEventListener('mouseover', showClientAppTip);
    document.addEventListener('focusin', showClientAppTip);
    document.addEventListener('focusout', event => {
        const el = event.target.closest?.(clientAppSelector);
        if (el?.tt && !el.tt.container.contains(event.relatedTarget)) el.tt.hide();
    });

    vkify.pageVerifiedTip = function (el, immediate = false) {
        if (!window.showTooltip) return;
        const title = window.tr('verified_page');
        if (el.matches('a[href]') && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', title);
        const content = ce('div', { className: 'verified_tt_content' });
        content.append(
            ce('strong', { className: 'verified_tt_header', textContent: title }),
            ce('div', { className: 'verified_tt_text', textContent: window.vkifylang?.verified_page_tip || 'This badge marks a verified profile or community.' })
        );
        return window.showTooltip(el, {
            content, className: 'verified_tt', center: true, shift: [0, 7],
            appendEl: document.body, showdt: immediate ? 0 : 200, hidedt: 200
        });
    };

    const showVerifiedTip = event => {
        const el = event.target.closest?.('.page_verified');
        if (el && !el.contains(event.relatedTarget)) vkify.pageVerifiedTip(el, event.type === 'focusin');
    };
    document.addEventListener('mouseover', showVerifiedTip);
    document.addEventListener('focusin', showVerifiedTip);
    document.addEventListener('focusout', event => {
        const el = event.target.closest?.('.page_verified');
        if (el && !el.contains(event.relatedTarget)) el.tt?.hide();
    });

    defineGlobal('intval', v => parseInt(v, 10) || 0);
    defineGlobal('floatval', v => parseFloat(v) || 0);
    defineGlobal('positive', v => Math.max(0, window.intval(v)));
    defineGlobal('rand', (mi, ma) => Math.floor(Math.random() * (ma - mi + 1)) + mi);
    defineGlobal('vkNow', () => Date.now());
    defineGlobal('vkTimer', (fn, ms) => setTimeout(fn, ms));
    defineGlobal('throttle', (fn, ms) => {
        let timer = null;
        let last = 0;
        return function (...args) {
            const now = Date.now();
            const remaining = ms - (now - last);
            if (remaining <= 0) {
                clearTimeout(timer);
                timer = null;
                last = now;
                fn.apply(this, args);
            } else if (!timer) {
                timer = setTimeout(() => {
                    last = Date.now();
                    timer = null;
                    fn.apply(this, args);
                }, remaining);
            }
        };
    });
    defineGlobal('rs', (tpl, reps) => String(tpl ?? '').replace(/%([a-zA-Z0-9_]+)%/g, (m, k) => (reps && k in reps ? reps[k] : m)));
    if (!Function.prototype.pbind) {
        Function.prototype.pbind = function (...bound) {
            const fn = this;
            return function (...args) { return fn.apply(this, [...bound, ...args]); };
        };
    }

    defineGlobal('gpeByClass', (cls, elem, stopEl) => {
        let el = ge(elem);
        const stop = stopEl ? ge(stopEl) : null;
        while (el && el !== stop && el !== document) {
            if (el.classList?.contains(cls)) return el;
            el = el.parentNode;
        }
        return null;
    });
    defineGlobal('domQuery', (sel, ctx) => Array.from((ge(ctx) || document).querySelectorAll(sel)));
    defineGlobal('domClosest', (el, sel) => ge(el)?.closest?.(sel) || null);
    defineGlobal('domByClass', (el, cls) => ge(el)?.getElementsByClassName?.(cls)[0] || null);
    defineGlobal('domFC', el => ge(el)?.firstElementChild || null);
    defineGlobal('domLC', el => ge(el)?.lastElementChild || null);
    defineGlobal('domPN', el => ge(el)?.parentElement || null);
    defineGlobal('domNS', el => ge(el)?.nextElementSibling || null);
    defineGlobal('domPS', el => ge(el)?.previousElementSibling || null);
    defineGlobal('domChildren', el => Array.from(ge(el)?.children || []));
    defineGlobal('domInsertBefore', (el, ref) => (ref = ge(ref))?.parentNode ? ref.parentNode.insertBefore(ge(el), ref) : null);
    defineGlobal('domInsertAfter', (el, ref) => (ref = ge(ref))?.parentNode ? ref.parentNode.insertBefore(ge(el), ref.nextSibling) : null);
    defineGlobal('domReplaceEl', (oldEl, newEl) => {
        const target = ge(oldEl);
        const replacement = typeof newEl === 'string' ? window.se(newEl) : ge(newEl);
        if (target?.parentNode && replacement) target.parentNode.replaceChild(replacement, target);
        return replacement;
    });
    defineGlobal('ce', (tag, attrs, style) => {
        const el = document.createElement(tag);
        if (attrs) {
            for (const [k, v] of Object.entries(attrs)) {
                if (k === 'className' || k === 'innerHTML' || k === 'textContent' || k === 'id') el[k] = v;
                else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
                else if (k in el && typeof v !== 'string') el[k] = v;
                else el.setAttribute(k, v);
            }
        }
        if (style) window.setStyle(el, style);
        return el;
    });
    defineGlobal('re', el => {
        const node = ge(el);
        node?.parentNode?.removeChild(node);
        return node;
    });
    defineGlobal('se', html => {
        const wrap = document.createElement('div');
        wrap.innerHTML = String(html ?? '').trim();
        return wrap.firstElementChild;
    });
    defineGlobal('sech', html => {
        const wrap = document.createElement('div');
        wrap.innerHTML = String(html ?? '');
        return Array.from(wrap.children);
    });

    defineGlobal('setStyle', (elem, name, value) => {
        const el = ge(elem);
        if (!el) return;
        if (typeof name === 'object') {
            for (const [k, v] of Object.entries(name)) window.setStyle(el, k, v);
            return;
        }
        if (value === undefined) return;
        const unitless = /^(?:opacity|zIndex|fontWeight|lineHeight|zoom|flexGrow|flexShrink)$/i;
        el.style[name] = typeof value === 'number' && !unitless.test(name) ? value + 'px' : value;
    });
    defineGlobal('getStyle', (elem, name) => {
        const el = ge(elem);
        if (!el) return '';
        return getComputedStyle(el)[name] ?? '';
    });
    defineGlobal('isVisible', elem => {
        const el = ge(elem);
        return !!(el && el.style.display !== 'none' && getComputedStyle(el).display !== 'none');
    });
    defineGlobal('show', (...els) => {
        for (const item of els) {
            for (const el of toArray(ge(item))) {
                if (el?.style) el.style.display = el.dataset.vkOldDisplay || '';
                if (el && getComputedStyle(el).display === 'none') el.style.display = 'block';
            }
        }
    });
    defineGlobal('hide', (...els) => {
        for (const item of els) {
            for (const el of toArray(ge(item))) {
                if (!el?.style) continue;
                const d = el.style.display;
                if (d && d !== 'none') el.dataset.vkOldDisplay = d;
                el.style.display = 'none';
            }
        }
    });
    defineGlobal('toggle', (elem, state) => {
        const el = ge(elem);
        if (!el) return false;
        const next = state === undefined ? !window.isVisible(el) : !!state;
        (next ? window.show : window.hide)(el);
        return next;
    });
    defineGlobal('hasClass', (obj, name) => !!ge(obj)?.classList?.contains(name));
    defineGlobal('addClass', (obj, name) => {
        const el = ge(obj);
        if (el && name) el.classList.add(...String(name).trim().split(/\s+/));
    });
    defineGlobal('removeClass', (obj, name) => {
        const el = ge(obj);
        if (el && name) el.classList.remove(...String(name).trim().split(/\s+/));
    });
    defineGlobal('toggleClass', (obj, name, state) => {
        const el = ge(obj);
        if (!el || !name) return false;
        return state === undefined ? el.classList.toggle(name) : el.classList.toggle(name, !!state);
    });
    defineGlobal('replaceClass', (obj, oldName, newName) => {
        const el = ge(obj);
        if (!el) return;
        if (oldName) window.removeClass(el, oldName);
        if (newName) window.addClass(el, newName);
    });
    defineGlobal('getSize', (elem, withoutBounds) => {
        const el = ge(elem);
        if (!el) return [0, 0];
        if (withoutBounds) return [el.clientWidth, el.clientHeight];
        const rect = el.getBoundingClientRect();
        return [Math.round(rect.width), Math.round(rect.height)];
    });
    defineGlobal('getXY', (elem, forFixed) => {
        const el = ge(elem);
        if (!el) return [0, 0];
        const rect = el.getBoundingClientRect();
        return forFixed ? [rect.left, rect.top] : [rect.left + window.scrollX, rect.top + window.scrollY];
    });
    defineGlobal('attr', (el, name, value) => {
        const node = ge(el);
        if (!node) return undefined;
        if (value === undefined) return node.getAttribute(name);
        if (value === null) node.removeAttribute(name);
        else node.setAttribute(name, value);
        return node;
    });
    defineGlobal('data', (elem, name, value) => {
        const node = ge(elem);
        if (!node) return undefined;
        if (value === undefined) return node.dataset?.[name];
        node.dataset[name] = value;
        return value;
    });
    defineGlobal('val', (input, value, nofire) => {
        const el = ge(input);
        if (!el) return '';
        const isField = 'value' in el && el.tagName !== 'DIV' && el.tagName !== 'SPAN';
        if (value === undefined) return isField ? el.value : el.innerHTML;
        if (isField) {
            el.value = value;
            if (!nofire) el.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            el.innerHTML = value;
        }
        return value;
    });

    defineGlobal('KEY', {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40,
        DEL: 46, TAB: 9, RETURN: 13, ENTER: 13,
        ESC: 27, PAGEUP: 33, PAGEDOWN: 34, SPACE: 32,
        BACKSPACE: 8, HOME: 36, END: 35,
    });
    const eventMap = new WeakMap();
    defineGlobal('addEvent', (elem, types, handler, _custom, context, useCapture) => {
        const el = elem === window || elem === document ? elem : ge(elem);
        if (!el || !isFn(handler)) return;
        const list = String(types).trim().split(/\s+/);
        let map = eventMap.get(el);
        if (!map) eventMap.set(el, (map = []));
        for (const type of list) {
            const wrapped = context ? handler.bind(context) : handler;
            el.addEventListener(type, wrapped, !!useCapture);
            map.push({ type, handler, wrapped, useCapture: !!useCapture });
        }
    });
    defineGlobal('removeEvent', (elem, types, handler, useCapture) => {
        const el = elem === window || elem === document ? elem : ge(elem);
        const map = el && eventMap.get(el);
        if (!map) return;
        const list = types ? String(types).trim().split(/\s+/) : null;
        for (let i = map.length - 1; i >= 0; i--) {
            const rec = map[i];
            if ((!list || list.includes(rec.type)) && (!handler || rec.handler === handler) && (useCapture === undefined || rec.useCapture === !!useCapture)) {
                el.removeEventListener(rec.type, rec.wrapped, rec.useCapture);
                map.splice(i, 1);
            }
        }
    });
    defineGlobal('triggerEvent', (el, type, ev) => {
        const node = el === window || el === document ? el : ge(el);
        if (!node) return false;
        return node.dispatchEvent(new CustomEvent(type, { bubbles: true, cancelable: true, detail: ev }));
    });
    defineGlobal('cancelEvent', e => {
        if (!e) return false;
        e.preventDefault?.();
        e.stopPropagation?.();
        return false;
    });
    defineGlobal('stopEvent', e => {
        e?.stopPropagation?.();
        return false;
    });
    defineGlobal('checkEvent', e => !!(e && (e.which > 1 || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)));

    defineGlobal('isButtonLocked', el => {
        const btn = ge(el);
        return !!(btn && (btn.classList.contains('flat_btn_lock') || btn.disabled && btn.dataset.vkLocked === '1'));
    });
    defineGlobal('buttonLocked', window.isButtonLocked);
    defineGlobal('lockButton', el => {
        const btn = ge(el);
        if (!btn || window.isButtonLocked(btn)) return;
        btn.dataset.vkLocked = '1';
        btn.classList.add('flat_btn_lock');
        if ('disabled' in btn) btn.disabled = true;
    });
    defineGlobal('unlockButton', el => {
        const btn = ge(el);
        if (!btn) return;
        delete btn.dataset.vkLocked;
        btn.classList.remove('flat_btn_lock');
        if ('disabled' in btn) btn.disabled = false;
    });

    defineGlobal('ls', {
        checkVersion: () => true,
        get(k) {
            try {
                const raw = localStorage.getItem(k);
                return raw === null ? null : JSON.parse(raw);
            } catch {
                return null;
            }
        },
        set(k, v) {
            try {
                localStorage.setItem(k, JSON.stringify(v));
                return true;
            } catch {
                return false;
            }
        },
        remove(k) {
            try { localStorage.removeItem(k); } catch {}
        },
    });
    const ua = navigator.userAgent;
    defineGlobal('browser', {
        chrome: /Chrome\//.test(ua) && !/Edg\//.test(ua),
        safari: /Safari\//.test(ua) && !/Chrome\//.test(ua),
        mozilla: /Firefox\//.test(ua),
        edge: /Edg\//.test(ua),
        mobile: /Mobi|Android|iPhone|iPad|iPod/i.test(ua),
        iphone: /iPhone/i.test(ua),
        ipad: /iPad/i.test(ua),
        android: /Android/i.test(ua),
        mac: /Mac/i.test(navigator.platform || ua),
    });

    const counterAnimState = new WeakMap();
    const sameCounterValue = (a, b) =>
        (a === '' || a === 0 ? '' : String(a)) === (b === '' || b === 0 ? '' : String(b));

    defineGlobal('animateCount', function animateCount(el, newCount, opts) {
        el = ge(el);
        opts = opts || {};

        let isStr = opts.str;
        if (isStr) {
            newCount = trim(newCount != null ? newCount.toString() : '') || '';
        } else {
            newCount = positive(newCount);
        }
        if (!el) return;

        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reducedMotion || (window.browser.mobile && !window.browser.iphone && !window.browser.ipad && !window.browser.android)) {
            el.textContent = newCount ? String(newCount) : '';
            opts.onDone?.();
            return;
        }

        const state = counterAnimState.get(el) || {};
        const curState = state.curCount;
        const nextState = state.nextCount;

        if (typeof nextState === 'number' || (isStr && typeof nextState === 'string')) {
            if (!sameCounterValue(newCount, nextState)) {
                state.nextCount = newCount;
                counterAnimState.set(el, state);
            }
            return;
        }
        if (typeof curState === 'number' || (isStr && typeof curState === 'string')) {
            if (!sameCounterValue(newCount, curState)) {
                state.nextCount = newCount;
                counterAnimState.set(el, state);
            }
            return;
        }

        let curCount = isStr ? (trim(el.textContent) || '') : positive(el.textContent);
        if (isStr === 'auto') {
            isStr = !/^\d+$/.test(curCount) || !/^\d+$/.test(newCount);
            if (!isStr) {
                curCount = positive(curCount);
                newCount = positive(newCount);
            }
        }
        if (sameCounterValue(curCount, newCount)) {
            opts.onDone?.();
            return;
        }

        state.curCount = newCount;
        counterAnimState.set(el, state);

        const incr = isStr
            ? (curCount.length === newCount.length ? curCount < newCount : curCount.length < newCount.length)
            : curCount < newCount;
        const big = (incr ? newCount : curCount).toString();
        let small = (incr ? curCount : newCount).toString();
        const constPart = [];
        const constEndPart = [];
        let i, l, j;

        if (!isStr) {
            small = '0'.repeat(Math.max(0, big.length - small.length)) + small;
        }
        for (i = 0, l = big.length; i < l; i++) {
            if ((j = big.charAt(i)) !== small.charAt(i)) {
                break;
            }
            constPart.push(j);
        }
        let bigPart = big.slice(i);
        let smallPart = small.slice(i);

        if (isStr) {
            for (i = bigPart.length - 1; i >= 0; i--) {
                const smallIdx = smallPart.length - (bigPart.length - i);
                if (smallIdx < 0 || (j = bigPart.charAt(i)) !== smallPart.charAt(smallIdx)) {
                    break;
                }
                constEndPart.unshift(j);
            }
            if (constEndPart.length) {
                bigPart = bigPart.slice(0, bigPart.length - constEndPart.length);
                smallPart = smallPart.slice(0, smallPart.length - constEndPart.length);
            }
        }

        const constPrefix = constPart.join('').replace(/\s$/, '\u00A0');
        const constSuffix = constEndPart.join('').replace(/^\s/, '\u00A0');

        if (!trim(el.textContent)) {
            el.textContent = '\u00A0';
        }
        const h = Math.ceil(el.getBoundingClientRect().height) || el.clientHeight || el.offsetHeight;
        if (!h) {
            el.textContent = newCount ? String(newCount) : '';
            state.curCount = false;
            state.nextCount = false;
            opts.onDone?.();
            return;
        }

        const wrapEl = ce('div', { className: 'counter_wrap inl_bl' });
        el.replaceChildren(wrapEl);

        let constEl1, constEl2;
        let vert = true;

        if (constPrefix.length) {
            constEl1 = ce('div', { className: 'counter_const inl_bl', textContent: constPrefix });
            wrapEl.appendChild(constEl1);
        }
        if (!constPrefix.length) {
            smallPart = smallPart.replace(/^0+/, '');
        }
        if (!smallPart || (smallPart === '0' && !constPrefix.length)) {
            smallPart = '\u00A0';
            vert = Boolean(constPrefix.length);
        }

        const animwrapEl = ce('div', { className: 'counter_anim_wrap inl_bl' }, {
            height: h,
            lineHeight: h + 'px',
        });
        wrapEl.appendChild(animwrapEl);

        const animEl = ce('div', {
            className: 'counter_anim ' + (incr ? 'counter_anim_inc' : 'counter_anim_dec'),
        }, vert ? { marginTop: incr ? -h : 0 } : { right: 0 });
        const bigSpan = ce('span', { className: 'counter_anim_big_c', textContent: bigPart });
        animEl.appendChild(ce('div', { className: 'counter_anim_big' })).appendChild(bigSpan);
        let smallSpan = null;
        if (vert) {
            smallSpan = ce('span', { className: 'counter_anim_small_c', textContent: smallPart });
            animEl.appendChild(ce('div', { className: 'counter_anim_small' })).appendChild(smallSpan);
        }
        if (isStr) {
            setStyle(animEl, { textAlign: 'right', right: 0 });
        }
        animwrapEl.appendChild(animEl);

        const measureW = node => node ? Math.ceil(node.getBoundingClientRect().width) : 0;
        const bigW = measureW(bigSpan);
        const smallW = vert ? (smallPart === '\u00A0' ? bigW : measureW(smallSpan)) : 0;

        if (constSuffix.length) {
            constEl2 = ce('div', { className: 'counter_const inl_bl', textContent: constSuffix });
            wrapEl.appendChild(constEl2);
        }

        if (!opts.noWrapWidth) {
            setStyle(wrapEl, {
                width: measureW(constEl1) + measureW(constEl2) + bigW,
            });
        }

        setStyle(animwrapEl, { width: incr ? smallW : bigW });

        const onDone = () => {
            el.textContent = newCount ? String(newCount) : '';
            const next = state.nextCount;
            state.curCount = false;
            state.nextCount = false;
            if (typeof next === 'number' || (opts.str && typeof next === 'string')) {
                setTimeout(() => animateCount(el, next, opts), 0);
            }
            opts.onDone?.();
        };

        void animwrapEl.offsetWidth;
        addClass(animwrapEl, 'counter_css_anim_wrap');
        if (bigW !== smallW) {
            setStyle(animwrapEl, { width: incr ? bigW : smallW });
        }
        if (vert) {
            setStyle(animEl, { marginTop: incr ? 0 : -h });
        }
        if (opts.fadeMode) {
            setStyle(geByClass1('counter_anim_big', el), 'opacity', 1);
            setStyle(geByClass1('counter_anim_small', el), 'opacity', 0);
        }
        setTimeout(onDone, vert ? 300 : 120);
    });

})();
