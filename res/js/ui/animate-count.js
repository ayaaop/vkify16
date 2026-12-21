/**
 * VKify20: анимированные счётчики (лайки, комментарии, репосты).
 * Порт animateCount из VKify16, без зависимостей от его хелперов.
 *
 * window.animateCount(el, value, { str, noWrapWidth, onDone })
 *   str: true — значение строковое (например «1.2K»);
 *        'auto' — строка, если значение не чисто цифровое.
 * window.vkifyCountTo(el, n) — удобная обёртка: число → компактный вид → анимация.
 *
 * Уважает prefers-reduced-motion и мобильные браузеры (без анимации).
 */
(function () {
    'use strict';

    if (window.animateCount) return;

    const state = new WeakMap();
    const ANIM_MS_VERT = 300;
    const ANIM_MS_HORZ = 120;

    const reducedMotion = () =>
        !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    const sameValue = (a, b) =>
        (a === '' || a === 0 ? '' : String(a)) === (b === '' || b === 0 ? '' : String(b));

    const compact = n => {
        n = Number(n) || 0;
        if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 < 1e5 ? 0 : 1).replace(/\.0$/, '') + 'M';
        if (n >= 1e4) return (n / 1e3).toFixed(0) + 'K';
        if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
        return String(n);
    };

    const measure = node => (node ? Math.ceil(node.getBoundingClientRect().width) : 0);

    function setPlain(el, value) {
        el.textContent = value ? String(value) : '';
    }

    function animateCount(el, newCount, opts) {
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return;
        opts = opts || {};

        let isStr = opts.str;
        newCount = isStr
            ? String(newCount == null ? '' : newCount).trim()
            : Math.max(0, parseInt(newCount, 10) || 0);

        if (reducedMotion() || (window.browser && window.browser.mobile
            && !window.browser.iphone && !window.browser.ipad && !window.browser.android)) {
            setPlain(el, newCount);
            opts.onDone && opts.onDone();
            return;
        }

        const st = state.get(el) || {};
        if (st.busy) {
            // Анимация уже идёт — запоминаем последнее значение и доиграем его потом.
            st.pending = { value: newCount, opts };
            state.set(el, st);
            return;
        }

        let curCount = isStr
            ? el.textContent.trim()
            : (parseInt(el.textContent.replace(/\s+/g, ''), 10) || 0);

        if (isStr === 'auto') {
            isStr = !/^\d+$/.test(curCount) || !/^\d+$/.test(newCount);
            if (!isStr) {
                curCount = parseInt(curCount, 10) || 0;
                newCount = parseInt(newCount, 10) || 0;
            }
        }
        if (sameValue(curCount, newCount)) {
            opts.onDone && opts.onDone();
            return;
        }

        const incr = isStr
            ? (String(curCount).length === newCount.length
                ? String(curCount) < newCount
                : String(curCount).length < newCount.length)
            : curCount < newCount;

        const big = String(incr ? newCount : curCount);
        let small = String(incr ? curCount : newCount);
        if (!isStr) small = '0'.repeat(Math.max(0, big.length - small.length)) + small;

        // Общий префикс и суффикс не анимируем.
        let i = 0;
        const constPart = [];
        for (; i < big.length; i++) {
            if (big.charAt(i) !== small.charAt(i)) break;
            constPart.push(big.charAt(i));
        }
        let bigPart = big.slice(i);
        let smallPart = small.slice(i);

        const constEndPart = [];
        if (isStr) {
            for (let k = bigPart.length - 1; k >= 0; k--) {
                const smallIdx = smallPart.length - (bigPart.length - k);
                if (smallIdx < 0 || bigPart.charAt(k) !== smallPart.charAt(smallIdx)) break;
                constEndPart.unshift(bigPart.charAt(k));
            }
            if (constEndPart.length) {
                bigPart = bigPart.slice(0, bigPart.length - constEndPart.length);
                smallPart = smallPart.slice(0, smallPart.length - constEndPart.length);
            }
        }

        const constPrefix = constPart.join('').replace(/\s$/, '\u00A0');
        const constSuffix = constEndPart.join('').replace(/^\s/, '\u00A0');

        if (!el.textContent.trim()) el.textContent = '\u00A0';
        const h = Math.ceil(el.getBoundingClientRect().height) || el.clientHeight || el.offsetHeight;
        if (!h) {
            setPlain(el, newCount);
            opts.onDone && opts.onDone();
            return;
        }

        if (!constPrefix.length) smallPart = smallPart.replace(/^0+/, '');
        let vert = true;
        if (!smallPart || (smallPart === '0' && !constPrefix.length)) {
            smallPart = '\u00A0';
            vert = Boolean(constPrefix.length);
        }

        st.busy = true;
        state.set(el, st);

        const wrapEl = document.createElement('div');
        wrapEl.className = 'counter_wrap inl_bl';
        el.replaceChildren(wrapEl);

        const mk = (tag, cls, text) => {
            const n = document.createElement(tag);
            n.className = cls;
            n.textContent = text;
            return n;
        };

        let constEl1 = null;
        if (constPrefix.length) {
            constEl1 = mk('div', 'counter_const inl_bl', constPrefix);
            wrapEl.appendChild(constEl1);
        }

        const animwrapEl = document.createElement('div');
        animwrapEl.className = 'counter_anim_wrap inl_bl';
        animwrapEl.style.height = h + 'px';
        animwrapEl.style.lineHeight = h + 'px';
        wrapEl.appendChild(animwrapEl);

        const animEl = document.createElement('div');
        animEl.className = 'counter_anim ' + (incr ? 'counter_anim_inc' : 'counter_anim_dec');
        if (vert) animEl.style.marginTop = (incr ? -h : 0) + 'px';
        else animEl.style.right = '0';

        const bigSpan = mk('span', 'counter_anim_big_c', bigPart);
        const bigBox = document.createElement('div');
        bigBox.className = 'counter_anim_big';
        bigBox.appendChild(bigSpan);
        animEl.appendChild(bigBox);

        let smallSpan = null;
        if (vert) {
            smallSpan = mk('span', 'counter_anim_small_c', smallPart);
            const smallBox = document.createElement('div');
            smallBox.className = 'counter_anim_small';
            smallBox.appendChild(smallSpan);
            animEl.appendChild(smallBox);
        }
        if (isStr) {
            animEl.style.textAlign = 'right';
            animEl.style.right = '0';
        }
        animwrapEl.appendChild(animEl);

        const bigW = measure(bigSpan);
        const smallW = vert ? (smallPart === '\u00A0' ? bigW : measure(smallSpan)) : 0;

        let constEl2 = null;
        if (constSuffix.length) {
            constEl2 = mk('div', 'counter_const inl_bl', constSuffix);
            wrapEl.appendChild(constEl2);
        }

        if (!opts.noWrapWidth) {
            wrapEl.style.width = (measure(constEl1) + measure(constEl2) + bigW) + 'px';
        }
        animwrapEl.style.width = (incr ? smallW : bigW) + 'px';

        // Запускаем CSS-переход на следующем кадре после раскладки.
        void animwrapEl.offsetWidth;
        animwrapEl.classList.add('counter_css_anim_wrap');
        if (bigW !== smallW) animwrapEl.style.width = (incr ? bigW : smallW) + 'px';
        if (vert) animEl.style.marginTop = (incr ? 0 : -h) + 'px';

        setTimeout(() => {
            setPlain(el, newCount);
            st.busy = false;
            const pending = st.pending;
            st.pending = null;
            state.set(el, st);
            opts.onDone && opts.onDone();
            if (pending && !sameValue(pending.value, newCount)) {
                setTimeout(() => animateCount(el, pending.value, pending.opts), 0);
            }
        }, vert ? ANIM_MS_VERT : ANIM_MS_HORZ);
    }

    window.animateCount = animateCount;

    /** Число → компактная запись → анимированная смена значения. */
    window.vkifyCountTo = function (el, n, opts) {
        const value = Math.max(0, Number(n) || 0);
        animateCount(el, value ? compact(value) : '', Object.assign({ str: 'auto', noWrapWidth: true }, opts || {}));
    };
})();
