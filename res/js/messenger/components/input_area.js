// ovk-equiv: Web/static/js/messages/components/common.js (InputArea)
import { createInputChrome } from './input_chrome.js';

export function createInputArea({ html, tr, AttachmentMenu, getReplySnippet, getEmojiHex, MentionAutocomplete }) {
    const { ReplyBar, EditBar, ForwardBar, MountainPill, CantWriteBar, getCantWriteInfo, inputEndClass, positionMentionPopup } = createInputChrome({ html, tr, getReplySnippet });
    return function InputArea({ editMsg, replyTo, onRemoveReply, onSend, onKeyPress, currentDraft, onInput, togglePeerInfo, clickOnReply, convo, forwarded_msg, onRemoveForward, mentionActive, mentionMatches, mentionSelectedIndex, onApplyMention }) {
        const is_editing = editMsg != null;
        const cls = inputEndClass({ editMsg, replyTo, forwarded_msg, convo });
        const cantWriteInfo = getCantWriteInfo(convo);
        const canWrite = cantWriteInfo.allowed !== false;

        const hasContentEditable = typeof window !== 'undefined' && window.ContentEditable && typeof window.ContentEditable.isSupported === 'function' && window.ContentEditable.isSupported();

        const inputRef = (el) => {
            if (!el) return;
            if (!el._contentEditable && window.ContentEditable) {
                new window.ContentEditable(el, { submitOnEnter: true, placeholder: tr('enter_message') });
                el._lastConvoId = convo?.id;
                if (currentDraft) {
                    el.setText(currentDraft);
                }
            } else if (el._contentEditable && convo && convo.id !== el._lastConvoId) {
                el._lastConvoId = convo.id;
                el.setText(currentDraft || '');
            }
        };

        const inputEl = hasContentEditable ? html`
            <div
                class="small-textarea content-editable im_editable im-chat-input--text"
                contenteditable="true"
                role="textbox"
                aria-multiline="true"
                data-placeholder=${tr('enter_message')}
                onInput=${onInput}
                onKeyDown=${onKeyPress}
                ref=${inputRef}
            ></div>
        ` : html`
            <textarea
                class="small-textarea im_editable im-chat-input--text"
                name="text"
                placeholder=${tr('enter_message')}
                value=${currentDraft}
                onInput=${onInput}
                onKeyDown=${onKeyPress}
            ></textarea>
        `;

        return html`
        <div class="${cls}">
            ${canWrite ? html`
                <${ReplyBar} replyTo=${replyTo} onRemoveReply=${onRemoveReply} clickOnReply=${clickOnReply} />
                <${EditBar} editMsg=${editMsg} clickOnReply=${clickOnReply} />
                <${ForwardBar} forwarded_msg=${forwarded_msg} onRemoveForward=${onRemoveForward} />
            ` : ''}
            <${MountainPill} convo=${convo} />
            ${!canWrite ? html`
                <${CantWriteBar} info=${cantWriteInfo} />
            ` : html`
            <div class="im-chat-input clear_fix im-chat-input_classic ${is_editing ? 'is_msg_editing' : ''}" id="write">
                <div class="im-chat-input--textarea messenger-app--input---messagebox" ref=${el => positionMentionPopup(el, mentionActive)}>
                    ${MentionAutocomplete && mentionActive && mentionMatches && mentionMatches.length > 0 ? html`
                        <${MentionAutocomplete}
                            items=${mentionMatches}
                            selectedIndex=${mentionSelectedIndex}
                            onSelect=${onApplyMention}
                        />
                    ` : ''}
                    <div class="im-chat-input--txt-wrap textareas has_emoji_picker">
                        <div class="im-chat-input--attach">
                            <a class="im-chat-input--attach-label im-attach-photo" tabindex="0" role="button"
                               aria-label=${tr('photo')} title=${tr('photo')}></a>
                        </div>
                        <div class="emoji_smile_wrap im-chat-input--smile-wrap">
                            <div class="emoji_picker_entrypoint emoji_smile">
                                <div class="emoji_smile_icon_vector emoji_smile_icon"></div>
                                <svg class="mobileonly" width="28" height="28" viewBox="0 0 28 28"><use href="#smile-outline-28" /></svg>
                            </div>
                        </div>
                        <div class="im-chat-input--selector">
                            <${AttachmentMenu} />
                        </div>
                        ${inputEl}
                        <button type="button" class="im-send-btn im-chat-input--send"
                                onClick=${onSend}
                                aria-label=${!is_editing ? tr('send') : tr('edit_action_lr')}>
                            <svg class="mobileonly wb-send" width="28" height="28" viewBox="0 0 28 28"><use href="#send-28" /></svg>
                            <svg class="mobileonly wb-done" width="28" height="28" viewBox="0 0 28 28"><use href="#check-circle-outline-28" /></svg>
                        </button>
                    </div>
                    <div class="im-chat-input--scroll post-buttons">
                        <div class="im-chat-input--attaches">
                            <div class="multi_media_preview">
                                <div class="post-horizontal page_pics_preview media_preview clear_fix"></div>
                                <div class="post-vertical page_docs_preview media_preview clear_fix"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            `}
        </div>
      `;
    };
}
