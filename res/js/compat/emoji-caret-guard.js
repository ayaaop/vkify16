// VKify20 port of VKify16 emoji_caret_guard.js. ovk-equiv: Web/static/js/content-editable.js (ContentEditable.prototype.insertHTML); Web/static/js/stickers.js (emojiTippy)
(function () {
    'use strict';

    const NO_FOCUS_STEAL = '.emoji_picker_entrypoint, .fc_emoji_btn, .emoji-picker-item, .emoji-cat-btn, .emoji-main-tab, .s-tab, .emoji-scroll-arrow';

    // Upstream bug workaround (cannot edit Web/static/js):
    // 1. Clicking .emoji_picker_entrypoint or emoji picker controls blurs .content-editable
    //    and moves the selection outside it.
    // 2. ContentEditable.prototype.insertHTML calls this.el.focus() before restoreRange(),
    //    which places the browser selection at offset 0 inside this.el, causing restoreRange()
    //    to ignore savedRange and prepend emojis to the start of the text.
    // 3. Passing contenteditable="false" on inline emoji <img> tags to execCommand('insertHTML')
    //    triggers a Chromium insertion/duplication bug.
    function install() {
        document.addEventListener('mousedown', (event) => {
            if (event.button !== 0) return;
            const active = document.activeElement;
            if (active?._contentEditable && event.target.closest?.('.emoji_picker_entrypoint, .fc_emoji_btn, .emoji-picker-wrap')) {
                active._contentEditable.saveRange();
            }
            if (event.target.closest?.(NO_FOCUS_STEAL)) {
                event.preventDefault();
            }
        }, true);

        const CE = window.ContentEditable;
        if (!CE?.prototype || typeof CE.prototype.insertHTML !== 'function' || CE.prototype.insertHTML._vkifyCaretGuarded) {
            return;
        }

        const origInsertHTML = CE.prototype.insertHTML;
        const guardedInsertHTML = function (html) {
            const sel = window.getSelection();
            const hasLiveSelection = Boolean(
                document.activeElement === this.el
                && sel && sel.rangeCount > 0
                && this.el.contains(sel.getRangeAt(0).commonAncestorContainer)
            );
            if (!hasLiveSelection) {
                let targetRange = null;
                if (sel && sel.rangeCount > 0 && this.el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
                    targetRange = sel.getRangeAt(0).cloneRange();
                } else if (this.savedRange && this.savedRange.commonAncestorContainer && this.el.contains(this.savedRange.commonAncestorContainer)) {
                    targetRange = this.savedRange.cloneRange();
                } else {
                    targetRange = document.createRange();
                    targetRange.selectNodeContents(this.el);
                    targetRange.collapse(false);
                }
                this.el.focus();
                if (sel && targetRange) {
                    try {
                        sel.removeAllRanges();
                        sel.addRange(targetRange);
                    } catch (e) { }
                }
            }
            const cleaned = typeof html === 'string'
                ? html.replace(/(<img\b[^>]*\bclass="emoji\b[^>]*?)\s+contenteditable="false"/g, '$1')
                : html;
            return origInsertHTML.call(this, cleaned);
        };
        guardedInsertHTML._vkifyCaretGuarded = true;
        CE.prototype.insertHTML = guardedInsertHTML;
    }

    if (window.vkify?.once) {
        window.vkify.once('emojiCaretGuard', install);
    } else {
        install();
    }
})();
