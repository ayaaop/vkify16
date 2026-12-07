// ovk-equiv: Web/static/js/messagebox.js (CMessageBox)
(function () {
'use strict';

let enableSheetGestures = null;

function wrapDialogTitle(head) {
    const existing = head.querySelector(':scope > :is(.ovk-diag-head-title, .picker-title-text):not(.picker-header-back-title)');
    if (existing) return existing;
    const text = [...head.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (!text) return null;
    const title = ce('span', { className: 'ovk-diag-head-title' });
    head.insertBefore(title, text);
    title.append(text);
    return title;
}

vkify.bindOnce('messageBoxOverrides', () => {
    const applyOverrides = () => {
        const U = window.u;
        const CMB = window.CMessageBox || (typeof CMessageBox !== 'undefined' ? CMessageBox : null);

        if (!U || !CMB || !CMB.prototype) {
            return false;
        }

        const proto = CMB.prototype;
        if (!proto) {
            return false;
        }

        const closeMessageBox = async (msg) => {
            if (msg.close_on_buttons) {
                msg.close();
                return;
            }
            if (msg.warn_on_exit && typeof msg.__showCloseConfirmationDialog === 'function') {
                const res = await msg.__showCloseConfirmationDialog();
                if (res === true && msg.getNode().length) {
                    msg.close();
                }
            } else {
                msg.close();
            }
        };

        // Handle the shared dimmer before stock, which ties dismissal to close_on_buttons.
        if (!window.__vkifyBackdropCloseBound) {
            window.__vkifyBackdropCloseBound = true;
            document.addEventListener('click', (e) => {
                const t = e.target;
                if (!(t instanceof Element)) return;
                const sharedDimmer = t.closest('body.dimmed > .dimmer');
                const ownBackdrop = t.matches('.ovk-photo-view-dimmer, .ovk-modern-msg');
                if (!sharedDimmer && !ownBackdrop) return;

                const msg = window.messagebox_stack?.at(-1);
                const dialog = msg?.getNode().first();
                if (!dialog || msg.hidden || dialog.classList.contains('ovk-msg-minimized')) return;
                if (ownBackdrop && t !== dialog) return;
                if (sharedDimmer) {
                    if (document.body.classList.contains('menu-expanded')) return;
                    e.stopImmediatePropagation();
                }
                if (msg._viewer && typeof msg._viewer.close === 'function') {
                    msg._viewer.close();
                } else {
                    closeMessageBox(msg);
                }
            }, true);
        }

        // appbar elevation for fullscreen viewers: .ovk-appbar-scrolled stays
        // on while the viewer's scroll body is away from the top.
        if (!window.__vkifyViewerScrollBound) {
            window.__vkifyViewerScrollBound = true;
            document.addEventListener('scroll', (e) => {
                const scroller = e.target;
                if (!(scroller instanceof Element)) return;
                if (!scroller.matches('.post_viewer_page, .ovk-video-player-body, .ovk-doc-viewer-body')) return;
                scroller.closest('.ovk-modal-video-window')
                    ?.classList.toggle('ovk-appbar-scrolled', scroller.scrollTop > 0);
            }, true);
        }

        if (!proto.addClass) {
            proto.addClass = function (className) {
                this.getNode?.()?.addClass(className);
                return this;
            };
        }

        if (!Object.getOwnPropertyDescriptor(proto, 'bodyNode')) {
            Object.defineProperty(proto, 'bodyNode', {
                get: function () {
                    return this.getNode?.()?.find('.ovk-diag-body').first() ?? null;
                },
                configurable: true,
            });
        }

        if (!proto.setBackTitle) {
            proto.setBackTitle = function (onclick, mobileTitle, desktopLabel) {
                const head = this.getNode()?.find('.ovk-diag-head').first();
                if (!head) return null;
                const title = wrapDialogTitle(head);
                let back = head.querySelector(':scope > .picker-header-back');
                let subtitle = head.querySelector(':scope > .picker-header-back-title');

                if (!onclick) {
                    if (back && title) title.hidden = false;
                    back?.remove();
                    subtitle?.remove();
                    return null;
                }

                const label = tr('paginator_back');
                if (title) title.hidden = true;
                if (!back) {
                    back = ce('button', { type: 'button', className: 'back picker-header-back', 'aria-label': label });
                    back.innerHTML = '<svg class="mobileonly" viewBox="0 0 28 28" width="28" height="28" fill="currentColor" aria-hidden="true"><use href="#arrow-left-outline-28"></use></svg>';
                    back.append(ce('span', { className: 'picker-header-back-label' }));
                    head.prepend(back);
                }
                back.querySelector('.picker-header-back-label').textContent = desktopLabel || label;
                back.onclick = onclick;
                if (!subtitle) {
                    subtitle = ce('span', { className: 'ovk-diag-head-title picker-header-back-title mobileonly' });
                    back.after(subtitle);
                }
                subtitle.textContent = mobileTitle ?? title?.textContent ?? '';
                return back;
            };
        }

        if (!proto.__vkifyStackingHooked) {
            proto.__vkifyStackingHooked = true;

            let touchY;
            document.addEventListener('touchstart', event => {
                touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
            }, { passive: true });
            document.addEventListener('touchmove', event => {
                if (!document.documentElement.classList.contains('platform-ios')
                    || touchY == null || event.touches.length !== 1 || !event.cancelable || event.defaultPrevented) return;
                const top = window.messagebox_stack?.at(-1);
                const dialog = !top?.hidden && top?.getNode?.().nodes[0];
                if (!dialog || dialog.classList.contains('ovk-msg-minimized')) return;
                const y = event.touches[0].clientY;
                const delta = touchY - y;
                touchY = y;
                if (!delta) return;
                const scrollScope = dialog.contains(event.target) ? dialog : event.target.closest?.('.ui_actions_menu');
                for (let el = event.target; el instanceof Element && scrollScope?.contains(el); el = el.parentElement) {
                    if (el === dialog) break;
                    const limit = el.scrollHeight - el.clientHeight;
                    if (limit > 1 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowY)
                        && (delta > 0 ? el.scrollTop < limit - 1 : el.scrollTop > 1)) return;
                }
                event.preventDefault();
            }, { passive: false });

            let scrollLock = null;
            const syncBodyScrollLock = () => {
                const body = document.body;
                const visible = window.messagebox_stack?.some(msg => !msg.hidden);
                if (visible && !scrollLock) {
                    const ios = document.documentElement.classList.contains('platform-ios');
                    scrollLock = {
                        ios,
                        y: window.scrollY,
                        position: body.style.position,
                        top: body.style.top,
                        left: body.style.left,
                        right: body.style.right,
                        width: body.style.width,
                        overflow: body.style.overflow,
                    };
                    body.style.overflow = 'hidden';
                    if (ios) {
                        body.style.position = 'fixed';
                        body.style.top = `-${scrollLock.y}px`;
                        body.style.left = '0';
                        body.style.right = '0';
                        body.style.width = '100%';
                    }
                } else if (!visible && scrollLock) {
                    if (scrollLock.ios) {
                        body.style.position = scrollLock.position;
                        body.style.top = scrollLock.top;
                        body.style.left = scrollLock.left;
                        body.style.right = scrollLock.right;
                        body.style.width = scrollLock.width;
                    }
                    body.style.overflow = scrollLock.overflow;
                    if (scrollLock.ios) window.scrollTo(0, scrollLock.y);
                    scrollLock = null;
                }
            };
            const origCheckCount = proto._checkCount;
            proto._checkCount = function () {
                origCheckCount.call(this);
                syncBodyScrollLock();
                window.uiActionsMenu?.syncTopLayer();
            };

            const origExitDialog = proto.__exitDialog;
            proto.__exitDialog = function () {
                const stack = window.messagebox_stack;
                const myIndex = stack?.findIndex(m => m.id === this.id) ?? -1;
                if (myIndex > 0) {
                    const prev = stack[myIndex - 1];
                    const prevNode = prev?.getNode?.();
                    if (prevNode?.length) {
                        prevNode.removeClass('msgbox-hidden');
                        if (prevNode.nodes[0]) {
                            prevNode.nodes[0].style.display = '';
                        }
                    }
                }
                origExitDialog.call(this);
                syncBodyScrollLock();
                window.uiActionsMenu?.syncTopLayer();
                // Stock clears ?w only via viewer.close(); Escape, __closeMsgs
                // and direct msg.close() bypass it and leave the param behind.
                if (this._viewer && typeof this._viewer._removeW === 'function') {
                    this._viewer._removeW();
                }
            };

            const decorateDialog = (el) => {
                const head = el.querySelector('.ovk-diag-head');
                if (!head) return;
                head.querySelectorAll('#_close, .stickers_modal_close_cross, .ovk-diag-head-close').forEach((btn) => {
                    const parent = btn.parentElement;
                    btn.remove();
                    if (parent && parent !== head && !parent.childNodes.length) {
                        parent.remove();
                    }
                });
                if (head.querySelector('.ovk-diag-head-close')) return;
                const close = document.createElement('div');
                close.className = 'ovk-diag-head-close';
                close.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" class="ovk-diag-head-close-icon"><use href="#cancel-24"></use></svg>';
                close.addEventListener('click', () => {
                    const msgId = el.dataset?.id;
                    const msg = window.messagebox_stack?.find(m => String(m.id) === msgId);
                    if (msg) closeMessageBox(msg);
                });
                head.appendChild(close);
                if (!head.textContent.trim()) {
                    el.classList.add('ovk-diag-no-title');
                }
                // anonymous flex items can't be truncated — wrap the title text
                wrapDialogTitle(head);
            };

            // the hidden action bar still fires via .click()
            const installHeadApply = (el) => {
                const head = el.querySelector('.ovk-diag-head');
                const confirmBtn = el.querySelector('.ovk-diag-action > .button, .ovk-diag-action > button, .ovk-diag-action > input[type="button"], .ovk-diag-action > input[type="submit"]');
                if (!head || !confirmBtn || head.querySelector('.ovk-diag-head-apply')) return;

                const applyBtn = document.createElement('button');
                applyBtn.type = 'button';
                applyBtn.className = 'ovk-diag-head-apply';
                applyBtn.setAttribute('aria-label', confirmBtn.value || confirmBtn.textContent.trim() || tr('save'));
                applyBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><use href="#done-outline-24"></use></svg>';
                applyBtn.addEventListener('click', () => confirmBtn.click());
                head.appendChild(applyBtn);
            };

            // themepack dialogs opt in directly via addClass at creation
            const SHEET_BODY_MARKERS = '.stickers_pack_modal, .audiosInsert, [id^="poll_editor"], #osm-map, #upload_container, #repostMsgInput, .video_upload_box, .message-viewers-modal-loader, .message-viewers-list-wrap, .pinned-message-modal-content, #wk_likes_content, .settings_menu_box, .owner_photo_box, .apps_i_wrap, #audio_edit';
            const FULLSCREEN_BODY_MARKERS = '#_edit_post_modal, #_new_post_modal, .chat-permissions-desc, .stickers_gift_dialog_body, .app_edit_modal';
            const classifyDialog = (el) => {
                el.querySelectorAll('.ovk-diag-action > .button, .ovk-diag-action > button, .ovk-diag-action > input[type="button"], .ovk-diag-action > input[type="submit"]')
                    .forEach(btn => btn.classList.add('ovk-msg-btn'));
                if (el.querySelector(SHEET_BODY_MARKERS)) {
                    el.classList.add('ovk-msg-sheet');
                }
                if (el.querySelector(FULLSCREEN_BODY_MARKERS)) {
                    el.classList.add('ovk-msg-fullscreen');
                    installHeadApply(el);
                }
                if (!el.classList.contains('ovk-msg-sheet') && !el.classList.contains('ovk-msg-fullscreen')) {
                    el.classList.add('ovk-msg-dialog');
                }
            };

            const watchDialogBodyScroll = (el) => {
                const body = el.querySelector('.ovk-diag-body');
                if (!body) return;
                const action = el.querySelector('.ovk-diag-action');
                let ro, mo, scrollEndTimer = null;
                let scrollNode = body;
                const isScrollable = () => body.scrollHeight - body.clientHeight > 1;
                const clearScrolled = () => el.classList.remove('ovk-diag-scrolled');
                const update = () => {
                    if (!el.isConnected) {
                        ro?.disconnect();
                        mo?.disconnect();
                        return;
                    }
                    const panel = body.querySelector('[role="tabpanel"]:not([hidden])');
                    const node = panel && panel.scrollHeight - panel.clientHeight > 1 ? panel
                        : scrollNode.isConnected && !scrollNode.closest('[hidden]') ? scrollNode : body;
                    const remaining = node.scrollHeight - node.clientHeight - node.scrollTop;
                    el.classList.toggle('ovk-diag-can-scroll', remaining > 1);
                    el.classList.toggle('ovk-diag-top-shadow', node.scrollTop > 1);
                    el.classList.toggle('ovk-diag-bottom-shadow', remaining > 1);
                    if (!isScrollable() || body.scrollTop <= 1) {
                        clearScrolled();
                    }
                    if (action && !el.classList.contains('ovk-diag-stacked')) {
                        el.classList.toggle('ovk-diag-stacked', action.scrollWidth > action.clientWidth + 1);
                    }
                };
                // head divider shows only during an active scroll
                const onBodyScroll = (e) => {
                    if (e.target instanceof Element && body.contains(e.target)) scrollNode = e.target;
                    update();
                    if (!isScrollable() || body.scrollTop <= 1) {
                        clearScrolled();
                        return;
                    }
                    el.classList.add('ovk-diag-scrolled');
                    clearTimeout(scrollEndTimer);
                    scrollEndTimer = setTimeout(clearScrolled, 250);
                };
                ro = new ResizeObserver(update);
                mo = new MutationObserver(update);
                ro.observe(body);
                if (action) ro.observe(action);
                mo.observe(body, { childList: true, subtree: true, characterData: true });
                body.addEventListener('scroll', onBodyScroll, { capture: true, passive: true });
                update();
            };

            vkify.bindOnce('mobileOverlayViewport', () => {
                const vv = window.visualViewport;
                if (!vv) return;
                const mobile = window.matchMedia('(max-width: 768px)');
                const style = document.body.style;
                let frame = 0;
                const apply = () => {
                    frame = 0;
                    if (!mobile.matches || Math.abs(vv.scale - 1) > 0.01) {
                        style.removeProperty('--overlay-viewport-height');
                        style.removeProperty('--overlay-viewport-top');
                        return;
                    }
                    style.setProperty('--overlay-viewport-height', vv.height + 'px');
                    style.setProperty('--overlay-viewport-top', vv.offsetTop + 'px');
                };
                const schedule = () => {
                    if (!frame) frame = requestAnimationFrame(apply);
                };
                vv.addEventListener('resize', schedule);
                vv.addEventListener('scroll', schedule);
                mobile.addEventListener('change', schedule);
                apply();
            });

            enableSheetGestures = (el) => {
                const diag = el.querySelector('.ovk-diag');
                const body = el.querySelector('.ovk-diag-body');
                if (!diag || el.__vkifyGestures) return;
                el.__vkifyGestures = true;
                let drag = null;
                let lastH = null;
                let stopSizeAnimation = null;
                let closing = false;

                const dimmer = () => document.querySelector('body.dimmed > .dimmer');
                const PEEK = 0, EXPANDED = 1, FULLSCREEN = 2;
                const currentState = () => el.classList.contains('ovk-msg-sheet--fullscreen') ? FULLSCREEN
                    : el.classList.contains('ovk-msg-sheet--expanded') ? EXPANDED : PEEK;
                const setState = state => {
                    el.classList.toggle('ovk-msg-sheet--expanded', state === EXPANDED);
                    el.classList.toggle('ovk-msg-sheet--fullscreen', state === FULLSCREEN);
                };
                const setHeight = height => {
                    if (height == null) diag.style.removeProperty('--sheet-drag-height');
                    else diag.style.setProperty('--sheet-drag-height', `${height}px`);
                };
                const heightAtState = state => {
                    setState(state);
                    setHeight(null);
                    return diag.offsetHeight;
                };
                const stopCap = () => {
                    setHeight(window.innerHeight * 2);
                    const cap = diag.offsetHeight;
                    setHeight(null);
                    return cap;
                };
                const measureStops = () => {
                    const stops = [];
                    const previousState = currentState();
                    const scrollTop = body?.scrollTop;
                    for (const state of [PEEK, EXPANDED, FULLSCREEN]) {
                        setState(state);
                        const cap = stopCap();
                        // Measure the content without the height imposed by the current snap.
                        el.classList.add('ovk-msg-sheet--measuring');
                        const contentHeight = diag.offsetHeight + (body ? body.scrollHeight - body.clientHeight : 0);
                        el.classList.remove('ovk-msg-sheet--measuring');
                        const height = Math.min(cap, contentHeight);
                        if (state === PEEK || (height > stops.at(-1).height && contentHeight >= cap - 1)) {
                            stops.push({ state, height });
                        }
                    }
                    setState(previousState);
                    if (body) body.scrollTop = scrollTop;
                    return stops;
                };

                diag.addEventListener('touchstart', (e) => {
                    if (!window.isMobile?.() || closing || e.touches.length !== 1 || drag) return;
                    if (e.target.closest('input, textarea, select, label, [contenteditable], #osm-map')) return;
                    let scroller = e.target;
                    while (body?.contains(scroller) && scroller !== body && !scroller.scrollTop) scroller = scroller.parentElement;
                    drag = {
                        id: e.touches[0].identifier,
                        startY: e.touches[0].clientY,
                        startX: e.touches[0].clientX,
                        lastY: e.touches[0].clientY,
                        lastT: e.timeStamp,
                        vel: 0,
                        scroller: body?.contains(scroller) ? scroller : null,
                        snaps: null,
                    };
                }, { passive: true });

                diag.addEventListener('touchmove', (e) => {
                    if (!drag || e.touches.length !== 1 || e.touches[0].identifier !== drag.id) return;
                    const { clientY: y, clientX: x } = e.touches[0];
                    const dy = y - drag.startY;
                    const dt = e.timeStamp - drag.lastT;
                    if (dt > 0) drag.vel = drag.vel * 0.7 + ((y - drag.lastY) / dt) * 0.3;
                    drag.lastY = y;
                    drag.lastT = e.timeStamp;

                    if (!drag.snaps) {
                        const dx = Math.abs(x - drag.startX);
                        if (dx >= 6 && dx > Math.abs(dy)) {
                            drag = null;
                            return;
                        }
                        if (Math.abs(dy) < 6) return;
                        drag.state = currentState();
                        if (drag.scroller && (dy < 0 && drag.state === FULLSCREEN || dy > 0 && drag.scroller.scrollTop > 1)) {
                            drag = null;
                            return;
                        }
                        const transform = getComputedStyle(diag).transform;
                        const translateY = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
                        drag.startH = diag.offsetHeight - Math.max(0, translateY);
                        stopSizeAnimation?.();
                        diag.style.transition = 'none';
                        diag.style.transform = '';
                        el.classList.remove('ovk-msg-sheet--settling');
                        drag.snaps = measureStops();
                        setState(drag.state);
                        if (dy < 0 && drag.snaps.at(-1).height <= drag.startH + 1) {
                            drag = null;
                            onContentResize();
                            return;
                        }
                        el.classList.add('ovk-msg-sheet--dragging');
                    }
                    e.preventDefault();
                    const h = drag.startH - dy;
                    const { height: peek } = drag.snaps[0];
                    const { height: ceiling } = drag.snaps.at(-1);
                    const offset = Math.max(0, peek - h);
                    setHeight(Math.min(ceiling, Math.max(peek, h)));
                    diag.style.transform = offset ? `translateY(${offset}px)` : '';
                    const d = dimmer();
                    if (d) d.style.opacity = Math.max(0, 0.2 * (1 - offset / Math.max(1, peek)));
                }, { passive: false });

                const settle = (e) => {
                    if (!drag || (e.changedTouches?.length && !Array.from(e.changedTouches).some(t => t.identifier === drag.id))) return;
                    const d = dimmer();
                    if (d) d.style.opacity = '';
                    const g = drag;
                    drag = null;
                    if (!g.snaps) return;

                    const h = g.startH - (g.lastY - g.startY);
                    const v = e.timeStamp - g.lastT > 100 ? 0 : g.vel;
                    const cancelled = e.type === 'touchcancel';
                    const { height: peek } = g.snaps[0];
                    if (!cancelled && h <= peek && (peek - h > Math.min(120, peek / 3) || v > 0.8)) {
                        closing = true;
                        const msg = window.messagebox_stack?.find(m => String(m.id) === el.dataset.id);
                        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
                        diag.style.transition = reduced ? 'none' : 'transform .18s ease-in';
                        diag.style.transform = 'translateY(105%)';
                        setTimeout(async () => {
                            if (msg) await closeMessageBox(msg);
                            if (!el.isConnected) return;
                            closing = false;
                            const from = diag.offsetHeight;
                            el.classList.remove('ovk-msg-sheet--dragging');
                            diag.style.transition = 'none';
                            animateSize(from, heightAtState(g.state), true);
                        }, reduced ? 0 : 180);
                        return;
                    }

                    const startingIndex = Math.max(0, g.snaps.findIndex(snap => snap.state === g.state));
                    let target = startingIndex;
                    if (!cancelled) {
                        g.snaps.forEach(({ height }, index) => {
                            if (Math.abs(height - h) < Math.abs(g.snaps[target].height - h)) target = index;
                        });
                        if (target === startingIndex && Math.abs(v) > 0.4) {
                            target = Math.max(0, Math.min(g.snaps.length - 1, target - Math.sign(v)));
                        }
                    }
                    const visH = diag.offsetHeight;
                    el.classList.remove('ovk-msg-sheet--dragging');
                    const next = measureStops().filter(stop => stop.state <= g.snaps[target].state).at(-1);
                    animateSize(visH, heightAtState(next.state), true);
                };
                diag.addEventListener('touchend', settle);
                diag.addEventListener('touchcancel', settle);

                const animateSize = (from, to, settling = false) => {
                    stopSizeAnimation?.();
                    const animateHeight = Math.abs(from - to) >= 2;
                    const animateOffset = settling && Boolean(diag.style.transform);
                    const finish = () => {
                        stopSizeAnimation?.();
                        el.classList.remove('ovk-msg-sheet--settling');
                        diag.style.transition = '';
                        diag.style.transform = '';
                        setHeight(null);
                        lastH = to;
                        if (currentState() !== PEEK || diag.offsetHeight !== to) onContentResize();
                    };
                    if ((!animateHeight && !animateOffset) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
                        finish();
                        return;
                    }
                    el.classList.add('ovk-msg-sheet--settling');
                    setHeight(from);
                    void diag.offsetHeight;
                    diag.style.transition = settling
                        ? 'height .22s cubic-bezier(.4,0,.2,1), transform .22s cubic-bezier(.4,0,.2,1)'
                        : 'height .2s ease';
                    setHeight(to);
                    diag.style.transform = '';
                    const onEnd = (e) => {
                        if (e.target === diag && e.propertyName === (animateHeight ? 'height' : 'transform')) finish();
                    };
                    const timer = setTimeout(finish, 300);
                    diag.addEventListener('transitionend', onEnd);
                    stopSizeAnimation = () => {
                        clearTimeout(timer);
                        diag.removeEventListener('transitionend', onEnd);
                        stopSizeAnimation = null;
                    };
                };
                const onContentResize = () => {
                    if (!diag.isConnected) {
                        sizeRO.disconnect();
                        contentMO?.disconnect();
                        stopSizeAnimation?.();
                        return;
                    }
                    if (!window.isMobile?.()) {
                        lastH = null;
                        return;
                    }
                    if (el.classList.contains('ovk-msg-sheet--dragging')) return;
                    if (el.classList.contains('ovk-msg-sheet--resizing')) {
                        stopSizeAnimation?.();
                        el.classList.remove('ovk-msg-sheet--settling');
                        diag.style.transition = '';
                        setHeight(null);
                        lastH = diag.offsetHeight;
                        return;
                    }
                    if (stopSizeAnimation) return;
                    diag.style.transition = 'none';
                    setHeight(null);
                    const state = currentState();
                    const nextState = state === PEEK ? PEEK : measureStops().filter(stop => stop.state <= state).at(-1).state;
                    const newH = heightAtState(nextState);
                    if (lastH === null || Math.abs(newH - lastH) < 2) {
                        diag.style.transition = '';
                        lastH = newH;
                        return;
                    }
                    animateSize(lastH, newH);
                };
                const sizeRO = new ResizeObserver(onContentResize);
                sizeRO.observe(diag);
                if (body) sizeRO.observe(body);
                const observedChildren = new Set();
                const watchChildren = () => {
                    for (const child of observedChildren) {
                        if (child.parentNode !== body) {
                            sizeRO.unobserve(child);
                            observedChildren.delete(child);
                        }
                    }
                    for (const child of body.children) {
                        if (!observedChildren.has(child)) {
                            sizeRO.observe(child);
                            observedChildren.add(child);
                        }
                    }
                };
                const contentMO = body && new MutationObserver(() => {
                    watchChildren();
                    onContentResize();
                });
                if (body) watchChildren();
                contentMO?.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
            };

            vkify.bindOnce('msgboxStackObserver', () => {
                const observer = new MutationObserver((mutations) => {
                    for (const m of mutations) {
                        for (const node of m.removedNodes) {
                            if (node.nodeType === 1
                                && node.classList?.contains('ovk-msg-sheet')
                                && !document.querySelector('.ovk-msg-sheet')) {
                                document.body.classList.remove('ovk-sheet-dim');
                            }
                        }
                        for (const node of m.addedNodes) {
                            if (node.nodeType === 1 && node.classList?.contains('ovk-msg-all')) {
                                window.tippy?.hideAll?.();
                                window.tooltips?.destroyAll?.();
                                decorateDialog(node);
                                classifyDialog(node);
                                watchDialogBodyScroll(node);
                                if (node.classList.contains('ovk-msg-sheet')) {
                                    document.body.classList.add('ovk-sheet-dim');
                                    enableSheetGestures(node);
                                }
                                return;
                            }
                        }
                    }
                });
                observer.observe(document.body, { childList: true });
            });
        }

        return true;
    };

    applyOverrides();
    vkify.onPageLifecycle('afterPageReady', applyOverrides, 'after');
});

function replaceMbTabs(mbTabs) {
    if (mbTabs.__vkifyReplaced) return;
    mbTabs.__vkifyReplaced = true;

    // a wholesale re-render can replace .mb_tabs and orphan the previous header
    const stale = mbTabs.previousElementSibling;
    if (stale?.classList.contains('vkify-mb-tabs')) {
        stale.remove();
    }

    // the IM materials page renders .mb_tab without data-name — fall back to the index
    const readTabs = () => [...mbTabs.querySelectorAll('.mb_tab')].map((t, i) => ({
        el: t,
        name: t.dataset.name ?? `tab-${i}`,
        label: t.textContent.trim(),
        active: t.id === 'active',
    }));
    const tabs = readTabs();

    const header = u(`
        <h2 class="page_block_h2 tabs_header vkify-mb-tabs">
            <ul class="ui_tabs clear_fix ui_tabs_plain ui_tabs_sliding">
                ${tabs.map(t => `
                    <li><a class="ui_tab${t.active ? ' ui_tab_sel' : ''}" href="#" data-name="${t.name}">${t.label}</a></li>
                `).join('')}
                <div class="ui_tabs_slider"></div>
            </ul>
        </h2>
    `).first();
    const ul = header.querySelector('ul');
    const slider = ul.querySelector('.ui_tabs_slider');

    mbTabs.style.display = 'none';
    mbTabs.parentNode.insertBefore(header, mbTabs);

    let currentTab = tabs.find(t => t.active)?.name ?? tabs[0]?.name;

    function positionSlider(tabEl) {
        if (!tabEl) return;
        slider.style.transform = `translateX(${tabEl.offsetLeft}px)`;
        slider.style.width = `${tabEl.offsetWidth}px`;
    }

    function updateExtrasVisibility() {
        ul.querySelectorAll('.ui_tab_extra').forEach(el => {
            el.style.display = el.dataset.ownerTab === currentTab ? '' : 'none';
        });
    }

    function activate(name) {
        currentTab = name;
        const active = ul.querySelector(`.ui_tab[data-name='${name}']`);
        ul.querySelectorAll('.ui_tab').forEach(a => a.classList.toggle('ui_tab_sel', a === active));
        updateExtrasVisibility();
        positionSlider(active);
    }

    const repositionSlider = () => positionSlider(ul.querySelector('.ui_tab_sel'));

    positionSlider(ul.querySelector('.ui_tab_sel'));
    requestAnimationFrame(repositionSlider);
    document.fonts?.ready?.then(repositionSlider);
    new ResizeObserver(repositionSlider).observe(ul);

    u(ul).on('click', '.ui_tab', (e) => {
        e.preventDefault();
        const name = u(e.target).closest('.ui_tab').attr('data-name');
        activate(name);
        const tab = readTabs().find(t => t.name === name)?.el;
        (tab?.querySelector('a') ?? tab)?.click();
    });

    new MutationObserver(() => {
        // Preact re-renders move id="active" between tabs without touching our header
        const active = readTabs().find(t => t.active);
        if (active && active.name !== currentTab) {
            activate(active.name);
        }
        mbTabs.querySelectorAll('input[type=button]').forEach((btn) => {
            ul.querySelectorAll(`.ui_tab_extra[data-owner-tab='${currentTab}']`).forEach(el => el.remove());
            const classes = [...btn.classList].filter(c => c !== 'button').join(' ');
            const a = u(`<a class="ui_tab_extra ${classes}" href="#" id="${btn.id}" data-owner-tab="${currentTab}">${btn.value}</a>`).first();
            btn.remove();
            ul.appendChild(a);
        });
        updateExtrasVisibility();
        repositionSlider();
    }).observe(mbTabs, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
}

vkify.onPage(() => {
    vkify.bindOnce('mbTabsObserver', () => {
        vkify.observeDOM((mutations) => {
            for (const m of mutations) {
                for (const node of m.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.classList.contains('mb_tabs')) {
                        replaceMbTabs(node);
                    } else {
                        node.querySelectorAll?.('.mb_tabs').forEach(replaceMbTabs);
                    }
                }
            }
        });
    });

    vkify.bindOnce('hookFeedSettingsLink', () => {
        const styleFeedSettingsDialog = () => {
            const container = document.getElementById('_feed_settings_container');
            if (!container) return;

            const diag = container.closest('.ovk-diag-cont');
            let applyBtn = null;
            if (diag) {
                diag.setAttribute('style', 'width:500px');
                diag.classList.add('ovk-msg-sheet');
                document.body.classList.add('ovk-sheet-dim');
                enableSheetGestures?.(diag);

                const head = diag.querySelector('.ovk-diag-head');
                if (head && !head.querySelector('.ovk-diag-head-apply')) {
                    applyBtn = document.createElement('button');
                    applyBtn.type = 'button';
                    applyBtn.className = 'ovk-diag-head-apply';
                    applyBtn.setAttribute('aria-label', tr('apply'));
                    applyBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><use href="#done-outline-24"></use></svg>';
                    applyBtn.addEventListener('click', () => {
                        document.getElementById('__content')?.querySelector("input[type='button'].button")?.click();
                    });
                    head.appendChild(applyBtn);
                }
            }

            const body = container.closest('.ovk-diag')?.querySelector('.ovk-diag-body');
            if (body) {
                body.setAttribute('style', 'padding:0px !important; min-height: 290px; overflow: hidden;');
            }

            const content = document.getElementById('__content');
            if (!content) return;

            const readSettingsState = () => JSON.stringify({
                posts: content.querySelector('#pageSelect')?.value ?? '',
                page: content.querySelector('#pageNumber')?.value ?? '',
                ignored: !!content.querySelector('#showIgnored')?.checked,
                alien: !!content.querySelector('#alienPosts')?.checked,
            });
            let settingsTable = null;
            let settingsBaseline = null;
            const updateApplyVisibility = () => {
                if (!applyBtn) return;
                const dirty = settingsTable !== null && settingsBaseline !== readSettingsState();
                applyBtn.style.display = dirty ? '' : 'none';
            };
            content.addEventListener('input', updateApplyVisibility);
            content.addEventListener('change', updateApplyVisibility);

            const rebuildIgnoredItem = (item) => {
                if (item.__vkifyRebuilt) return;
                item.__vkifyRebuilt = true;

                const id = item.dataset.id;
                item.querySelector('.third_column')?.remove();

                const slot = u(`
                    <div class="third_column" style="display: grid; align-items: center;">
                        <button type="button" class="button">${tr('stop_ignore')}</button>
                    </div>
                `).first();
                item.appendChild(slot);

                const btn = slot.querySelector('button');
                btn.addEventListener('click', async (ev) => {
                    ev.preventDefault();
                    if (!vkify.requireAuth() || btn.disabled) return;
                    btn.disabled = true;
                    btn.classList.add('lagged');

                    const params = Number(id) > 0
                        ? `user_ids=${encodeURIComponent(id)}`
                        : `group_ids=${encodeURIComponent(Math.abs(id))}`;
                    const resp = await ky.get(`/method/newsfeed.deleteBan?auth_mechanism=roaming&${params}`).json().catch(() => null);
                    if (!resp || resp.error_code) {
                        console.error(resp?.error_msg);
                        btn.disabled = false;
                        btn.classList.remove('lagged');
                        return;
                    }

                    const cached = window.openvk?.ignored_list?.response?.items;
                    if (Array.isArray(cached)) {
                        window.openvk.ignored_list.response.items =
                            cached.filter(i => String(i.real_id) !== String(id));
                    }

                    const list = item.parentNode;
                    item.remove();
                    if (list && !list.querySelector('.entity_vertical_list_item')) {
                        content.innerHTML = `<div class="information">${tr('no_ignores_count')}</div>`;
                    }
                });
            };

            const stripRemoveIgnoresButton = () => {
                document.querySelectorAll(
                    '#_feed_settings_container #_remove_ignores, #_feed_settings_container .ui_tab_extra#_remove_ignores'
                ).forEach(el => el.remove());
            };

            const onContentChange = () => {
                const table = content.querySelector('table');
                if (table) {
                    if (table !== settingsTable) {
                        settingsTable = table;
                        settingsBaseline = readSettingsState();
                    }
                } else {
                    settingsTable = null;
                    settingsBaseline = null;
                }
                updateApplyVisibility();
                if (table) {
                    content.classList.remove('page_padding');
                    return;
                }

                content.classList.add('page_padding');
                content.querySelectorAll('.entity_vertical_list_item').forEach(rebuildIgnoredItem);
                stripRemoveIgnoresButton();
            };

            onContentChange();
            new MutationObserver(onContentChange).observe(content, { childList: true, subtree: true });
        };

        document.addEventListener('click', (e) => {
            const link = e.target.closest('#__feed_settings_link');
            if (!link) return;
            e.preventDefault();

            if (typeof window.onFeedSettingsClick === 'function') {
                window.onFeedSettingsClick({ preventDefault() {}, target: link });
            }
            styleFeedSettingsDialog();
        });
    });
});

})();
