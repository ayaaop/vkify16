window.vkify.bindPointerSort = function ({
    itemSelector, items, canStart, start, move, end, beforeInput, suppressMobileMenu = false,
}) {
    let drag = null;
    let suppressClickUntil = 0;

    const activate = s => {
        if (!s.item.isConnected) return;
        const siblings = items(s.container);
        if (siblings.length < 2 || !siblings.includes(s.item)) return;
        s.activated = true;
        s.startIndex = siblings.indexOf(s.item);
        s.previewIndex = s.startIndex;
        s.sibs = siblings.filter(item => item !== s.item);
        const rect = s.item.getBoundingClientRect();
        s.grabY = s.startY - rect.top;
        s.grabX = s.startX - s.item.offsetLeft;
        s.offsetY = s.startY - s.item.offsetTop;
        s.item.classList.add('currently_dragging');
        s.item.style.zIndex = '20';
        s.item.style.pointerEvents = 'none';
        try { s.item.setPointerCapture?.(s.pointerId); } catch {}
        start?.(s, siblings);
        if (s.pointerType === 'touch') navigator.vibrate?.(15);
    };

    const finish = (flush = false) => {
        if (!drag) return;
        const s = drag;
        drag = null;
        clearTimeout(s.timer);
        if (!s.activated) return;
        if (flush && s.item.isConnected) move(s);
        suppressClickUntil = Date.now() + 450;
        s.item.classList.remove('currently_dragging');
        s.item.style.transform = '';
        s.item.style.zIndex = '';
        s.item.style.pointerEvents = '';
        end?.(s);
    };

    document.addEventListener('pointerdown', e => {
        beforeInput?.();
        suppressClickUntil = 0;
        if (drag || (e.pointerType !== 'touch' && !(e.pointerType === 'mouse' && e.button === 0))) return;
        const item = e.target.closest?.(itemSelector);
        const container = item?.parentElement;
        if (!container || items(container).length < 2 || !canStart(e.target, item)) return;
        const s = drag = {
            item, container, pointerId: e.pointerId, pointerType: e.pointerType,
            startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY,
        };
        if (s.pointerType === 'touch') s.timer = setTimeout(() => activate(s), 350);
    }, true);

    document.addEventListener('pointermove', e => {
        const s = drag;
        if (!s || e.pointerId !== s.pointerId) return;
        s.lastX = e.clientX;
        s.lastY = e.clientY;
        if (!s.activated) {
            const distance = Math.hypot(s.lastX - s.startX, s.lastY - s.startY);
            if (s.pointerType === 'mouse' && distance > 5) activate(s);
            else if (s.pointerType === 'touch' && distance > 13) finish();
        }
        if (s.activated && !s.queued) {
            s.queued = true;
            requestAnimationFrame(() => {
                s.queued = false;
                if (drag === s && s.item.isConnected) move(s);
            });
        }
    }, true);

    for (const event of ['pointerup', 'pointercancel']) {
        document.addEventListener(event, e => {
            if (e.pointerId === drag?.pointerId) finish(event === 'pointerup' && drag.queued);
        }, true);
    }
    window.addEventListener('blur', () => finish());
    window.addEventListener('dragstart', e => {
        if (!e.target.closest?.(itemSelector)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
    }, true);
    document.addEventListener('touchmove', e => {
        if (drag?.activated) e.preventDefault();
    }, { capture: true, passive: false });
    document.addEventListener('contextmenu', e => {
        if ((drag || suppressMobileMenu && (window.isMobile?.() ?? matchMedia('(max-width: 768px)').matches)) &&
            e.target.closest?.(itemSelector)) e.preventDefault();
    });
    window.addEventListener('click', e => {
        beforeInput?.();
        if (Date.now() >= suppressClickUntil || !e.target.closest?.(itemSelector)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
    }, true);
    return finish;
};

window.vkify.movePointerSortRow = function (s) {
    const center = s.lastY - s.grabY + s.item.offsetHeight / 2;
    const desired = s.sibs.findIndex(item => {
        const rect = item.getBoundingClientRect();
        return center < rect.top + rect.height / 2;
    });
    const index = desired === -1 ? s.sibs.length : desired;
    if (index !== s.previewIndex) {
        const ref = s.sibs[index] || s.sibs.at(-1)?.nextSibling || null;
        if (ref !== s.item) s.container.insertBefore(s.item, ref);
        s.previewIndex = index;
    }
    // The item's transformed rect includes the last frame's displacement.
    s.item.style.transform = '';
    const top = s.item.getBoundingClientRect().top;
    s.item.style.transform = `translateY(${s.lastY - s.grabY - top}px)`;
};
