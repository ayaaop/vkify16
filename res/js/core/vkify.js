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

})();
