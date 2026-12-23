// ovk-equiv: Web/static/js/al_wall.js (wall composer, repost dialog, and post interactions)
(() => {
const tr = window.tr;
const u = window.u;
const LoaderUtils = window.LoaderUtils;

u(document).off('input');

const ATTACH_ICONS = {
    photo:    ['menu-my-photos', 16, 13],
    video:    ['menu-my-videos', 14, 14],
    audio:    ['menu-my-audios', 13, 16],
    document: ['menu-my-docs', 12, 14],
    note:     ['menu-my-notes', 12, 14],
    source:   ['menu-stickers', 12, 15],
    graffiti: ['graffiti-32', 16, 16, '0 0 32 32'],
};

function attachIcon(key) {
    if (key === 'source') {
        return `<div class="post-attach-menu__icon"></div>`;
    }
    const [id, w, h, vb = `0 0 ${w} ${h}`] = ATTACH_ICONS[key];
    return `<div class="post-attach-menu__icon"><svg width="${w}" height="${h}" viewBox="${vb}"><use href="#${id}"/></svg></div>`;
}

function resolveWallFormContext(el) {
    if (el?.form) return el.form;
    return el?.closest?.('form') || document.querySelector('#write form') || null;
}

function findWallFormControl(form, name) {
    if (!form) return null;
    const control = form.elements.namedItem(name);
    return control instanceof RadioNodeList ? control[0] : control;
}

function renderEditMenuLayout(apiPost, type, postId) {
    const clubId = apiPost.owner_id < 0 ? Math.abs(apiPost.owner_id) : 0;
    const editFormId = `write-edit-form-${postId}`;

    const nsfwOpt = type === 'post'
        ? `<label class="checkbox"><input type="checkbox" name="nsfw" ${apiPost.is_explicit ? 'checked' : ''} />
            <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
            <span>${tr('contains_nsfw')}</span></label>`
        : '';

    const asGroupOpt = type === 'post' && apiPost.owner_id < 0
        ? `<label class="checkbox"><input type="checkbox" name="as_group" ${apiPost.from_id < 0 ? 'checked' : ''} />
            <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
            <span>${tr('post_as_group')}</span></label>`
        : '';

    const sourceOpt = type === 'post'
        ? `<div class="separator"></div><a id="__sourceAttacher" class="attach_source">${attachIcon('source')}${tr('set_source')}</a>`
        : '';

    const postOptsItems = `${nsfwOpt}${asGroupOpt}${sourceOpt}`;
    const postOptsTrigger = type === 'post' && postOptsItems
        ? `<div class="post-opts-trigger ui_actions_menu_wrap" onclick="if (event.target.closest('.ui_actions_menu')) return; uiActionsMenu.toggle(this, null, {autopos: true});" onmouseover="uiActionsMenu.show(this);" onmouseout="uiActionsMenu.hide(this);">
            <div class="post_settings" id="postOptsTrigger${postId}" role="button"></div>
            <div class="post-opts ui_actions_menu" id="postOptsTooltip${postId}">${postOptsItems}</div>
       </div>`
        : '';
    const postOptsTooltip = '';

    const inlineAttachButtons = type === 'post'
        ? `
            <a class="attach_photo" id="__photoAttachment" data-club="${clubId}" onmouseover="showTitle(this)" data-title="${tr('photo')}">
                ${attachIcon('photo')}
            </a>
            <a class="attach_video" id="__videoAttachment" data-club="${clubId}" onmouseover="showTitle(this)" data-title="${tr('video')}">
                ${attachIcon('video')}
            </a>
            <a class="attach_audio" id="__audioAttachment" data-club="${clubId}" onmouseover="showTitle(this)" data-title="${tr('audio')}">
                ${attachIcon('audio')}
            </a>
        `
        : '';

    const dropdownTrigger = type === 'post'
        ? `<a class="post-attach-menu__trigger" id="moreAttachTrigger${postId}">
                ${window.vkifylang?.more ?? tr('show_more')}
           </a>`
        : `<span class="post-attach-menu__trigger" id="moreAttachTrigger${postId}" tabindex="0" role="button"></span>`;

    const dropdownItems = type === 'post'
        ? `
            <a class="attach_document" id="__documentAttachment" data-club="${clubId}">
                ${attachIcon('document')}
                ${tr('document')}
            </a>
            <a class="attach_note" id="__notesAttachment">
                ${attachIcon('note')}
                ${tr('note')}
            </a>
        `
        : `
            <a class="attach_photo" id="__photoAttachment" data-club="${clubId}">
                ${attachIcon('photo')}
                ${tr('photo')}
            </a>
            <a class="attach_video" id="__videoAttachment" data-club="${clubId}">
                ${attachIcon('video')}
                ${tr('video')}
            </a>
            <a class="attach_audio" id="__audioAttachment" data-club="${clubId}">
                ${attachIcon('audio')}
                ${tr('audio')}
            </a>
            <a class="attach_document" id="__documentAttachment" data-club="${clubId}">
                ${attachIcon('document')}
                ${tr('document')}
            </a>
        `;

    const attachMenuHtml = `
        <div id="wallAttachmentMenu" class="page_add_media post-attach-menu ${type === 'post' ? 'post-attach-menu--inline' : ''}">
            ${inlineAttachButtons}
            <div class="ui_actions_menu_wrap" onmouseover="uiActionsMenu.show(this);" onmouseout="uiActionsMenu.hide(this);">
                ${dropdownTrigger}
                <div class="ui_actions_menu" id="moreAttachTooltip${postId}">
                    ${dropdownItems}
                </div>
            </div>
            ${postOptsTrigger}
        </div>
    `;

    return `
        <div class='edit_menu module_body'>
            <form id="${editFormId}">
                <div class="edit-menu-textarea">
                <textarea placeholder="${tr('edit')}" name="text" style="width: 100%;resize: none;" class="expanded-textarea small-textarea content-editable-fallback">${escapeHtml(unclean(apiPost.text))}</textarea>
                <div class="emoji_picker_entrypoint emoji_smile" role="button">
                    <div class="emoji_smile_icon_vector emoji_smile_icon"></div>
                </div>
            </div>
                <div class='post-buttons'>
                    <div class="post-horizontal${type === 'comment' ? ' post-horizontal--comment' : ''}"></div>
                    <div class="post-vertical"></div>
                    <div class="post-repost"></div>
                    <div class="post-source"></div>
                    <input type="hidden" id="source" name="source" value="none" />
                    <div class="post-bottom-acts">
                        ${attachMenuHtml}
                        <div class='edit_menu_buttons post-bottom-buttons'>
                            <input class='button button_light' type='button' id='__edit_cancel' value='${tr('cancel')}'>
                            <input class='button' type='button' id='__edit_save' value='${tr('save')}'>
                        </div>
                    </div>
                </div>
            </form>
        </div>`;
}

function renderChoiceRadio(name, value, label, checked = false) {
    return `
        <label class="radio">
            <input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}>
            <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-radio-14"/></svg>
            <span>${label}</span>
        </label>
    `;
}

async function loadWriteableClubs() {
    if (!window.openvk.writeableClubs) {
        try {
            window.openvk.writeableClubs = await window.OVKAPI.call('groups.get', { filter: 'admin', count: 100 });
        } catch {
            return { items: [] };
        }
    }
    const clubs = window.openvk.writeableClubs;
    return Array.isArray(clubs?.items) ? clubs : { items: [] };
}

function renderRepostTextarea() {
    return `
        <div class="edit-menu-textarea reply_form">
            <div class="content-editable-wrap" style="position: relative; width: 100%;">
                <textarea id="repostMsgInput" class="dark content-editable-fallback" placeholder="..." data-submit-on-enter="false" autocomplete="off" style="width: 100%; box-sizing: border-box; min-height: 60px; max-height: 200px; overflow-y: auto; resize: none;"></textarea>
            </div>
            <div class="emoji_picker_entrypoint emoji_smile" role="button" tabindex="0" data-stickers="0" aria-label="${escapeHtml(tr('smiles'))}">
                <div class="emoji_smile_icon_vector emoji_smile_icon"></div>
            </div>
        </div>
    `;
}

function renderRepostBottomLayout() {
    return `
            <div class="post-bottom-acts">
                <div class="post-attach-menu">
                    <div id="wallAttachmentMenu">
                        <a id="__photoAttachment" class="attach_photo" onmouseover="showTitle(this)" data-title="${tr('photo')}" data-club="0">
                            ${attachIcon('photo')}
                        </a>
                        <a id="__videoAttachment" class="attach_video" onmouseover="showTitle(this)" data-title="${tr('video')}" data-club="0">
                            ${attachIcon('video')}
                        </a>
                        <a id="__audioAttachment" class="attach_audio" onmouseover="showTitle(this)" data-title="${tr('audio')}" data-club="0">
                            ${attachIcon('audio')}
                        </a>
                        <a id="__documentAttachment" class="attach_document" onmouseover="showTitle(this)" data-title="${tr('document')}" data-club="0">
                            ${attachIcon('document')}
                        </a>
                    </div>
                </div>
                <div class="post-bottom-buttons">
                    <div class="ui_actions_menu_wrap" onmouseover="uiActionsMenu.show(this, null, {autopos: true, align: 'right'});" onmouseout="uiActionsMenu.hide(this);">
                        <div class="post_settings" id="__vkifyRepostOptsTrigger" role="button" style="display:none;"></div>
                        <div class="post-opts ui_actions_menu" id="__vkifyRepostOptsTooltip">
                            <label class="checkbox">
                                <input type="checkbox" name="asGroup" />
                                <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                                <span>${tr('post_as_group')}</span>
                            </label>
                            <label class="checkbox" id="__vkifyRepostSignedOpt" style="display:none">
                                <input type="checkbox" name="signed" />
                                <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                                <span>${tr('add_signature')}</span>
                            </label>
                        </div>
                    </div>
                    <input type="button" value="${tr('send')}" class="button" id="__vkifyRepostSend" />
                </div>
            </div>
        `;
}

function resetWallComposer(form) {
    if (!form) return;

    form.reset();

    const textarea = form.querySelector('textarea.small-textarea');
    if (textarea) {
        textarea._contentEditable?.clear();
        textarea._contentEditable?.el?.classList.remove('expanded-textarea');
        textarea._contentEditable?.el?.blur();
        textarea.classList.remove('expanded-textarea');
        textarea.blur();
    }

    const composer = form.closest('.model_content_textarea');
    if (composer) {
        composer.classList.remove('shown', 'expanded-textarea');
    }

    const horizontal = form.querySelector('.post-horizontal');
    const vertical = form.querySelector('.post-vertical');
    const source = form.querySelector('.post-source');
    const geo = form.querySelector('.post-has-geo');
    const replyto = form.querySelector('.post-replyto');
    const replyToInput = form.querySelector('input[name="reply_to_comment"]');

    if (horizontal) horizontal.innerHTML = '';
    if (vertical) vertical.innerHTML = '';
    if (source) source.innerHTML = '';
    if (geo) geo.innerHTML = '';
    if (replyto) replyto.innerHTML = '';
    if (replyToInput) replyToInput.value = '';
}

function switchAvatar(el, targetType) {
    const formContext = resolveWallFormContext(el);
    const userImg = formContext ? formContext.querySelector('.post_field_user_image') : document.querySelector('.post_field_user_image');
    const groupImg = formContext ? formContext.querySelector('.post_field_user_image_group') : document.querySelector('.post_field_user_image_group');
    const anonImg = formContext ? formContext.querySelector('.post_field_user_image_anon') : document.querySelector('.post_field_user_image_anon');
    const avatarLink = formContext ? formContext.querySelector('.post_field_user_link') : document.querySelector('.post_field_user_link');

    if (!userImg) return;

    const targetImg = targetType === 'group' ? groupImg : anonImg;
    if (!targetImg) return;

    if (formContext) {
        if (formContext._avatarTimeout) clearTimeout(formContext._avatarTimeout);
        if (formContext._avatarCleanupTimeout) clearTimeout(formContext._avatarCleanupTimeout);
    }

    if (el.checked) {
        if (targetType === 'group' && anonImg) anonImg.style.opacity = '0';
        if (targetType === 'anon' && groupImg) groupImg.style.opacity = '0';

        if (userImg.style.opacity !== '0' || userImg.classList.contains('avatar-showing')) {
            userImg.style.opacity = '';
            userImg.classList.remove('avatar-showing');
            userImg.classList.add('avatar-flipping');
        }

        const showTarget = () => {
            targetImg.style.opacity = '';
            targetImg.classList.remove('avatar-flipping');
            targetImg.classList.add('avatar-showing');

            const targetUrl = targetType === 'group' ? targetImg.dataset.groupUrl : targetImg.dataset.anonUrl;
            if (avatarLink && targetUrl) {
                avatarLink.href = targetUrl;
            }

            const cleanup = () => {
                userImg.style.opacity = '0';
                userImg.classList.remove('avatar-flipping');
                targetImg.style.opacity = '1';
                targetImg.classList.remove('avatar-showing');
            };
            if (formContext) formContext._avatarCleanupTimeout = setTimeout(cleanup, 150);
            else setTimeout(cleanup, 150);
        };

        if (formContext) formContext._avatarTimeout = setTimeout(showTarget, 150);
        else setTimeout(showTarget, 150);
    } else {
        if (targetImg.style.opacity !== '0' || targetImg.classList.contains('avatar-showing')) {
            targetImg.style.opacity = '';
            targetImg.classList.remove('avatar-showing');
            targetImg.classList.add('avatar-flipping');
        }

        const showUser = () => {
            userImg.style.opacity = '';
            userImg.classList.remove('avatar-flipping');
            userImg.classList.add('avatar-showing');

            if (avatarLink && userImg.dataset.userUrl) {
                avatarLink.href = userImg.dataset.userUrl;
            }

            const cleanup = () => {
                targetImg.style.opacity = '0';
                targetImg.classList.remove('avatar-flipping');
                userImg.style.opacity = '1';
                userImg.classList.remove('avatar-showing');
            };
            if (formContext) formContext._avatarCleanupTimeout = setTimeout(cleanup, 150);
            else setTimeout(cleanup, 150);
        };

        if (formContext) formContext._avatarTimeout = setTimeout(showUser, 150);
        else setTimeout(showUser, 150);
    }
}

window.handleWallAsGroupClick = window.handleWallAsGroupClick || ((el) => {
        const formContext = resolveWallFormContext(el);

        if (el.checked) {
            const anonCheckbox = findWallFormControl(formContext, 'anon');
            if (anonCheckbox) {
                anonCheckbox.checked = false;
            }
        } else {
            const forceSignCheckbox = findWallFormControl(formContext, 'force_sign');
            if (forceSignCheckbox) {
                forceSignCheckbox.checked = false;
            }
        }

        const wrap = el.closest('.ui_actions_menu_wrap');
        if (wrap) {
            const forceSignOpt = wrap.querySelector('#forceSignOpt');
            if (forceSignOpt) {
                forceSignOpt.style.setProperty('display', el.checked ? 'flex' : 'none', 'important');
            }
            const anonOpt = wrap.querySelector('#octoberAnonOpt');
            if (anonOpt) {
                anonOpt.style.setProperty('display', el.checked ? 'none' : 'flex', 'important');
            }
            window.uiActionsMenu?.syncPosition?.(wrap);
        }

        const form = resolveWallFormContext(el);
        if (form) {
            if (!form.dataset.originalAction) {
                form.dataset.originalAction = form.action;
            }

            const isCommentForm = form.dataset.originalAction?.includes('/al_comments/create/');

            if (!isCommentForm) {
                const currentUrl = window.location.pathname;
                const groupMatch = currentUrl.match(/^\/club(\d+)/);
                if (groupMatch && el.checked) {
                    form.action = `/wall-${groupMatch[1]}/makePost`;
                } else if (form.dataset.originalAction) {
                    form.action = form.dataset.originalAction;
                }
            }
        }

        switchAvatar(el, 'group');
    });

window.handleWallAnonClick = window.handleWallAnonClick || ((el) => {
        const formContext = resolveWallFormContext(el);
        let asGroupInput = findWallFormControl(formContext, 'as_group');

        if (el.checked && asGroupInput) {
            asGroupInput.checked = false;
        }

        const wrap = el.closest('.ui_actions_menu_wrap');
        if (wrap) {
            asGroupInput = wrap.querySelector('input[name="as_group"]') || asGroupInput;
            if (asGroupInput) {
                asGroupInput.disabled = el.checked;
            }
            const forceSignOpt = wrap.querySelector('#forceSignOpt');
            if (forceSignOpt) {
                forceSignOpt.style.display = asGroupInput?.checked ? 'flex' : 'none';
            }
            const anonOpt = wrap.querySelector('#octoberAnonOpt');
            if (anonOpt) {
                anonOpt.style.display = 'flex';
            }
            window.uiActionsMenu?.syncPosition?.(wrap);
        } else if (asGroupInput) {
            asGroupInput.disabled = el.checked;
        }

        const form = resolveWallFormContext(el);
        if (form) {
            if (!form.dataset.originalAction) {
                form.dataset.originalAction = form.action;
            }

            if (form.dataset.originalAction) {
                form.action = form.dataset.originalAction;
            }
        }

        switchAvatar(el, 'anon');
    });

function bumpSelectedTabCountOnNewPost(form) {
    const countEl = document.querySelector('.ui_tab_sel .ui_tab_count');
    if (!countEl) return;

    const initial = parseInt((countEl.textContent || '').trim(), 10);
    if (Number.isNaN(initial)) return;

    const existingIds = new Set(
        Array.from(document.querySelectorAll('.post:not(.reply)[data-id]'))
            .map(n => n.getAttribute('data-id'))
            .filter(Boolean)
    );

    let done = false;
    const finalize = () => {
        if (done) return;
        done = true;
        try { observer.disconnect(); } catch (_e) { }
        try { clearTimeout(timer); } catch (_e) { }
    };

    const tryIncrement = () => {
        if (done) return;
        const nodes = document.querySelectorAll('.post:not(.reply)[data-id]');
        for (const n of nodes) {
            const id = n.getAttribute('data-id');
            if (id && !existingIds.has(id)) {
                finalize();
                const current = parseInt((countEl.textContent || '').trim(), 10);
                if (!Number.isNaN(current)) {
                    countEl.textContent = String(current + 1);
                }
                if (form && typeof window.resetVkifyComposer === 'function') {
                    window.resetVkifyComposer(form);
                }
                return;
            }
        }
    };

    const observer = new MutationObserver(() => {
        tryIncrement();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const timer = setTimeout(() => {
        finalize();
    }, 5000);
}

window.bumpSelectedTabCountOnNewPost = bumpSelectedTabCountOnNewPost;

function bindCommentCancelOnce() {
    if (!vkify.bindOnce('commentCancel', bindCommentCancelOnce)) return;

    u(document).on('click', '.wall-comment-cancel', (e) => {
        e.preventDefault();
        const button = e.target.closest('.wall-comment-cancel');
        const form = button?.closest('form');
        resetWallComposer(form);
    });
}

vkify.once('initTextareaInteraction', () => {
    window.initTextareaInteraction = () => {
        if (!vkify.bindOnce('textareaInteraction', window.initTextareaInteraction)) return;

        const isMobileView = () => (typeof window.isMobile === 'function'
            ? window.isMobile()
            : window.matchMedia('(max-width: 768px)').matches);

        const showComposer = (target) => {
            const field = target.tagName === 'TEXTAREA' || target.classList?.contains('submit_post_field')
                ? target
                : target.closest?.('.content-editable');
            if (!field) return;
            const box = field.closest('.model_content_textarea');
            if (isMobileView() && isMobileTeaserComposerEl(box)) return;
            box?.classList.add('shown');
            if (field.classList?.contains('small-textarea')) {
                field.classList.add('expanded-textarea');
            }
        };

        ['focus', 'input', 'click'].forEach(event => {
            document.addEventListener(event, e => showComposer(e.target), event === 'focus');
        });

        const checkAttachments = () => {
            const mobile = isMobileView();
            document.querySelectorAll('.model_content_textarea').forEach(box => {
                const horizontal = box.querySelector('.post-horizontal');
                const vertical = box.querySelector('.post-vertical');
                if ((horizontal?.children.length || vertical?.children.length)
                    && !(mobile && isMobileTeaserComposerEl(box))) {
                    box.classList.add('shown');
                }
            });
        };

        checkAttachments();
        vkify.observeDOM(checkAttachments, {
            filter: m => m.type === 'childList'
        });
    };
});

function bindSourceButtonOrderFix() {
    if (!vkify.bindOnce('sourceButtonOrderFix', bindSourceButtonOrderFix)) return;
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#__sourceAttacher')) return;
        e.preventDefault();
        queueMicrotask(() => {
            const action = document.querySelector('.ovk-diag-action');
            const setBtn = action?.querySelector('#__setsrcbutton');
            const first = action?.firstElementChild;
            if (action && setBtn && first && first !== setBtn) {
                action.insertBefore(setBtn, first);
            }
        });
    });
}

function bindEditMenuSourceAttacher() {
    if (!vkify.bindOnce('editMenuSourceAttacher', bindEditMenuSourceAttacher)) return;
    document.addEventListener('click', (e) => {
        const attacher = e.target.closest?.('#__sourceAttacher');
        const composer = attacher?.closest?.('.edit_menu, #_new_post_modal #write');
        if (!composer) return;
        e.preventDefault();
        e.stopPropagation();

        const dialog = MessageBox(tr('add_source'), `
            <div id='source_flex_kunteynir'>
                <span>${tr('set_source_tip')}</span>
                <input type='text' maxlength='400' placeholder='...'>
            </div>
        `, [tr('cancel')], [Function.noop], true);
        const dialogNode = dialog.getNode();

        dialogNode.find('.ovk-diag-action').prepend(`<button class='button' id='__setsrcbutton'>${tr('set_source')}</button>`);

        dialogNode.find('#__setsrcbutton').on('click', async (ev) => {
            const sourceInput = dialogNode.find('#source_flex_kunteynir input[type="text"]');
            const sourceValue = sourceInput.nodes[0]?.value ?? '';
            if (sourceValue.length < 1) return;

            ev.target.classList.add('lagged');

            const res = await fetch(`/method/wall.checkCopyrightLink?auth_mechanism=roaming&link=${encodeURIComponent(sourceValue)}`);
            const check = await res.json();

            if (check.error_code) {
                dialog.close();
                const key = { 3103: 'error_adding_source_long', 3104: 'error_adding_source_sus' }[check.error_code] || 'error_adding_source_regex';
                fastError(tr(key));
                return;
            }

            dialog.close();

            const sourceOutput = composer.querySelector("input[name='source']");
            let previewUrl;
            try {
                const value = sourceValue.trim();
                previewUrl = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
            } catch {
                // The submitted value is still checked by OpenVK; an invalid preview stays plain text.
            }
            const previewText = escapeHtml(ovk_proc_strtr(sourceValue, 50));
            const postSource = composer.querySelector('.post-source');
            if (sourceOutput) {
                sourceOutput.setAttribute('value', sourceValue);
                sourceOutput.value = sourceValue;
            }
            if (postSource) {
                postSource.innerHTML = `
                    <span>${tr('source')}: ${['http:', 'https:'].includes(previewUrl?.protocol)
                        ? `<a target="_blank" rel="noopener noreferrer" href="${escapeHtml(previewUrl.href)}">${previewText}</a>`
                        : previewText}</span>
                    <div id='remove_source_button'></div>
                `;
                postSource.querySelector('#remove_source_button').onclick = () => {
                    postSource.innerHTML = '';
                    if (sourceOutput) sourceOutput.value = 'none';
                };
            }
        });
    }, true);
}

function resolveReplyCounter(node) {
    if (!node) return null;
    const post = node.closest('.post:not(.comment)');
    if (post) return post.querySelector(':scope > .post_full_like_wrap .post_reply .action_count');
    const pv = node.closest('.pv_wrapper');
    if (pv) return pv.querySelector('.post_full_like_wrap .post_reply .action_count');
    if (node.closest('.mobile-photo-comments')) {
        return document.querySelector('.mobile-photo-modal .post_reply .action_count');
    }
    if (node.closest('.playlist_comments')) {
        return document.querySelector('.AudioPlaylistSnippet__actions .post_reply .action_count');
    }
    return null;
}

function bumpReplyCounter(node, delta) {
    const counter = resolveReplyCounter(node);
    if (!counter || !delta) return;
    const current = counter.hasAttribute('data-count')
        ? (parseInt(counter.getAttribute('data-count'), 10) || 0)
        : (parseInt((counter.textContent || '').replace(/\s+/g, ''), 10) || 0);
    const next = Math.max(0, current + delta);
    counter.setAttribute('data-count', next);
    if (typeof window.vkifyAnimateActionCount === 'function') {
        window.vkifyAnimateActionCount(counter, next);
    } else {
        counter.textContent = next ? (window.formatCompactCount?.(next) ?? String(next)) : '';
    }
}
vkify.bumpReplyCounter = bumpReplyCounter;

function vkifyDeleteModalComment(link) {
    const msgbox = link.closest('.ovk-msg-all');
    const comment = link.closest('.post.comment');
    if (!msgbox || !comment) return;

    MessageBox(tr('warning'), tr('question_confirm'), [tr('yes'), tr('no')], [async () => {
        const f = new FormData();
        f.append('hash', window.router.csrf);
        f.append('ajax', '1');

        try {
            const res = await fetch(link.href, { method: 'POST', body: f });
            const result = await res.json();
            if (!res.ok || result.success !== true) {
                fastError(res.ok ? tr('error_occured') : res.status);
                return;
            }
            if (msgbox.classList.contains('mobile-photo-comments')) {
                comment.remove();
                bumpReplyCounter(msgbox, -1);
            } else {
                comment.outerHTML = `<div class="post post-divider"><div class="post-deleted">${tr('comment_from_page_is_deleted')}</div></div>`;
            }
            window.reset_msgbox_details?.(msgbox);
        } catch (err) {
            console.error(err);
            fastError(String(err));
        }
    }, Function.noop]);
}

function bindWallAjaxActions() {
    if (!vkify.bindOnce('wallAjaxActions', bindWallAjaxActions)) return;

    document.addEventListener('click', (e) => {
        // Inside viewer modals stock ajax_delete resolves the node via
        // msgbox.querySelector('.post'), which hits the parent post.
        const commentDelete = e.target.closest('.ovk-msg-all .comment :is(.reply_delete_action, .reply_mobile_actions .delete)');
        if (commentDelete) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            vkifyDeleteModalComment(commentDelete);
            return;
        }

        const deleteTarget = e.target.closest('#_wallDelete, .delete:not(#_ajaxDelete)');
        if (deleteTarget && typeof window.ajax_delete === 'function') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            window.ajax_delete(e);
            return;
        }

        const pinTarget = e.target.closest('.pin');
        if (pinTarget && typeof window.ajax_pin === 'function') {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            window.ajax_pin(e);
        }
    }, true);
}

const postedReplyRows = new WeakSet();

function bindAjaxPostCleanup() {
    if (!vkify.bindOnce('ajaxPostCleanup', bindAjaxPostCleanup)) return;
    if (typeof window.back_textarea_to_default !== 'function') return;

    // vkify16 posts/comments already carry scroll_node + data-uniqueid,
    // so the wrapper ajax_posting adds around them is redundant.
    vkify.hook(window, 'back_textarea_to_default', target => {
        const form = target?.nodes?.[0];
        if (form?.matches('.comment-composer form') || form?.getAttribute('action')?.includes('/al_comments/create/')) {
            bumpReplyCounter(form, 1);
        }
        if (form?.matches('.comment-composer form')) {
            form.querySelector('.post-replyto')?.replaceChildren();
            const group = form.elements.namedItem('as_group');
            if (group?.checked) group.checked = false;
            (group || form).dispatchEvent(new Event('change', { bubbles: true }));
            const chooser = form.querySelector('.comment-author-chooser');
            if (chooser?.classList.contains('shown')) window.uiActionsMenu?.toggle(chooser, false);
        }
        document.querySelectorAll('.scroll_node > .post.scroll_node').forEach(post => {
            const wrapper = post.parentElement;
            if (post.matches('.comment[data-reply-parent]')) postedReplyRows.add(post);
            if (wrapper.childElementCount === 1) wrapper.replaceWith(post);
        });

        // ajax_posting inserts comments before .commentsTextFieldWrap, but
        // vkify16 groups them inside .comments.
        document.querySelectorAll('.post-menu-s > .post.comment').forEach(comment => {
            if (comment.dataset.replyParent) postedReplyRows.add(comment);
            const menu = comment.parentElement;
            let list = menu.querySelector(':scope > .comments');
            if (!list) {
                list = document.createElement('div');
                list.className = 'comments';
                list.dataset.replyTree = menu.closest('.note_post') ? 'notes' : 'wall';
                menu.insertBefore(list, menu.querySelector(':scope > .commentsTextFieldWrap'));
            }
            list.appendChild(comment);
        });
    });
}

function isComposerFormDirty(form) {
    if (!form) return false;
    const ta = form.querySelector('textarea[name="text"]');
    if (ta && ta.value.trim().length > 0) return true;
    const horizontal = form.querySelector('.post-horizontal');
    if (horizontal && horizontal.querySelector('a.upload-item')) return true;
    const vertical = form.querySelector('.post-vertical');
    if (vertical && vertical.querySelector('.vertical-attachment')) return true;
    const pollInput = form.querySelector('input[name="poll"]');
    if (pollInput && pollInput.value && pollInput.value !== 'none') return true;
    if (form.querySelector('.medadd_c_poll:not(.medadd_poll_closing)')) return true;
    const geoInput = form.querySelector('input[name="geo"]');
    if (geoInput && geoInput.value.trim().length > 0) return true;
    const sourceInput = form.querySelector('input[name="source"]');
    if (sourceInput && sourceInput.value && sourceInput.value !== 'none') return true;
    return false;
}

function hasAnyUnsavedWallWork() {
    if (document.querySelector('.post.editing, #_edit_post_modal')) return true;
    const forms = document.querySelectorAll('#write form, .model_content_textarea form');
    for (const form of forms) {
        if (isComposerFormDirty(form)) return true;
    }
    return false;
}

function bindWallBeforeUnloadGuard() {
    if (!vkify.bindOnce('wallBeforeUnloadGuard', bindWallBeforeUnloadGuard)) return;
    window.addEventListener('beforeunload', (e) => {
        if (hasAnyUnsavedWallWork()) {
            e.preventDefault();
            e.returnValue = '';
            return '';
        }
    });
}

bindCommentCancelOnce();
bindSourceButtonOrderFix();
bindEditMenuSourceAttacher();
bindWallAjaxActions();
bindAjaxPostCleanup();
bindWallBeforeUnloadGuard();

let _groupInfoTabsInitialized = false;
function initGroupInfoTabs() {
    if (_groupInfoTabsInitialized) return;
    _groupInfoTabsInitialized = true;

    document.addEventListener('click', (e) => {
        const container = e.target.closest('#group_info_tabs');
        if (!container) return;

        const tabLink = e.target.closest('.ui_tab');
        if (!tabLink) return;
        
        e.preventDefault();
        
        const tabLi = tabLink.closest('li');
        if (!tabLi) return;
        const tabId = tabLi.id;
        
        container.querySelectorAll('li').forEach(li => {
            const tab = li.querySelector('.ui_tab');
            if (tab) tab.classList.toggle('ui_tab_sel', li.id === tabId);
        });
        vkify.moveTabSlider?.(container, tabLink, true);
        
        const infoContent = document.getElementById('group_tab_info_content');
        const pinnedContent = document.getElementById('group_tab_pinned_content');
        
        if (tabId === 'group_tab_info') {
            if (infoContent) infoContent.style.display = '';
            if (pinnedContent) pinnedContent.style.display = 'none';
        } else if (tabId === 'group_tab_pinned') {
            if (infoContent) infoContent.style.display = 'none';
            if (pinnedContent) pinnedContent.style.display = '';
        }
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        window.initTextareaInteraction();
        initGroupInfoTabs();
    });
} else {
    window.initTextareaInteraction();
    initGroupInfoTabs();
}

function getSuggestionPostNode(el) {
    return el?.closest('.post') || el?.closest('table') || null;
}

function getClubPageUrl() {
    const match = location.pathname.match(/^\/club(\d+)/);
    return match ? `/club${match[1]}` : location.pathname.replace(/\/suggested$/, '');
}

function setWallTabSelected(tabId, animate = true) {
    const container = document.getElementById('wall_top_tabs');
    const targetTab = document.getElementById(tabId)?.querySelector('.ui_tab');
    if (!container || !targetTab) return;

    document.querySelectorAll('#wall_top_tabs > li').forEach((li) => {
        const tab = li.querySelector('.ui_tab');
        if (!tab) return;
        tab.classList.toggle('ui_tab_sel', li.id === tabId);
    });

    vkify.moveTabSlider?.(container, targetTab, animate);
}

function isAjaxWallOpen() {
    const insertThere = document.querySelector('.wall_module .insertThere');
    return insertThere?.style.display === 'block';
}

function showAjaxWallContent(tabId, updateHistory = true) {
    const insertThere = document.querySelector('.wall_module .insertThere');
    const allPostsContainer = document.querySelector('.wall_module #underHeader > #all_posts') || document.getElementById('all_posts') || document.querySelector('.wall_module #underHeader') || document.getElementById('underHeader');
    const tabLink = document.querySelector(`#${tabId} a`);
    if (!insertThere || !allPostsContainer || !tabLink) return;

    allPostsContainer.style.display = 'none';
    insertThere.style.display = 'block';
    
    if (tabId === 'wall_tab_suggested') {
        insertThere.classList.add('infContainer');
    } else {
        insertThere.classList.remove('infContainer');
    }

    
    if (updateHistory) window.router?.updateHistory(tabLink.href, { kind: 'tab' });

    if (insertThere.dataset.loadedTab === tabId) return;
    
    insertThere.innerHTML = '';
    insertThere.dataset.loadedTab = tabId;

    if (typeof window.__resetPaginatorState === 'function') {
        const allPostsContainer = document.querySelector('.wall_module #underHeader > #all_posts') || document.getElementById('all_posts') || document.querySelector('.wall_module #underHeader') || document.getElementById('underHeader');
        window.__resetPaginatorState(allPostsContainer);
    }

    const fetchUrl = tabId === 'wall_tab_owners'
        ? tabLink.href + (tabLink.href.includes('?') ? '&' : '?') + '__vkify16_tab=1'
        : tabLink.href;

    ky.get(fetchUrl, {
        hooks: {
            beforeRequest: [() => {
                insertThere.insertAdjacentHTML('afterbegin', '<div class="page_block page_padding loader_wrapper" style="text-align: center;"></div>');
                if (window.LoaderUtils) {
                    window.LoaderUtils.show(insertThere.querySelector('.loader_wrapper'));
                } else {
                    insertThere.querySelector('.loader_wrapper').innerHTML = '<img src="/assets/packages/static/openvk/img/loading_mini.gif">';
                }
            }],
            afterResponse: [async (_request, _options, response) => {
                const text = await response.text();
                const doc = new DOMParser().parseFromString(text, 'text/html');
                
                let result;
                if (tabId === 'wall_tab_suggested') {
                    result = doc.querySelector('.infContainer');
                } else if (tabId === 'wall_tab_owners') {
                    result = doc.getElementById('owner_posts') || doc.querySelector('.wall_posts.content.scroll_container') || doc.querySelector('.content.scroll_container');
                } else if (tabId === 'wall_tab_archive') {
                    result = doc.getElementById('archive_posts_container');
                }

                if (!result) return;
                
                if (tabId === 'wall_tab_owners' || tabId === 'wall_tab_suggested' || tabId === 'wall_tab_archive') {
                    const loadedSearch = result.querySelector('#wall_search');
                    // The search bar is wrapped in a page_block, it's better to hide the whole block if it exists
                    if (loadedSearch) {
                        const searchBlock = loadedSearch.closest('.page_block');
                        if (searchBlock && searchBlock.style) {
                            searchBlock.style.display = 'none';
                        } else {
                            loadedSearch.style.display = 'none';
                        }
                    }
                }

                result.querySelectorAll('.bsdn').forEach(bsdnInitElement);
                // For owners and archive, we inject outerHTML so the wrapper is preserved
                if (tabId === 'wall_tab_owners' || tabId === 'wall_tab_archive') {
                    insertThere.innerHTML = result.outerHTML;
                } else {
                    insertThere.innerHTML = result.innerHTML;
                }

                if (tabId === 'wall_tab_archive') {
                    vkify.initTabSliderSafe?.();

                    const archiveBanner = insertThere.querySelector('.page_block.archive_banner');
                    if (archiveBanner && !archiveBanner.querySelector('.archive_banner_link')) {
                        const archiveUrl = tabLink.href.split('?')[0] + '?type=archive';
                        const label = window.vkifylang?.manage_archive ?? 'Manage archive';
                        archiveBanner.insertAdjacentHTML('beforeend', `<a class="button archive_banner_link" href="${archiveUrl}">${label}</a>`);
                    }
                }
            }],
        },
    });
}

function hideAjaxWallContent(updateHistory = true) {
    const insertThere = document.querySelector('.wall_module .insertThere');
    const allPostsContainer = document.getElementById('all_posts') || document.querySelector('.wall_module #underHeader') || document.getElementById('underHeader');
    if (!insertThere || !allPostsContainer) return;

    allPostsContainer.style.display = '';
    insertThere.style.display = 'none';
    insertThere.classList.remove('infContainer');
    insertThere.dataset.loadedTab = 'wall_tab_all';
    
    if (typeof window.__resetPaginatorState === 'function') {
        window.__resetPaginatorState(allPostsContainer);
    }
    
    const allTabLink = document.querySelector('#wall_tab_all a');
    const url = allTabLink ? allTabLink.href : getClubPageUrl();
    
    if (updateHistory) window.router?.updateHistory(url, { kind: 'tab' });
}

function updateSuggestionCounts(newCount) {
    const count = String(newCount);

    const tabCount = document.querySelector('#wall_tab_suggested .ui_tab_count');
    if (tabCount) tabCount.textContent = count;

    const cound = document.getElementById('cound');
    if (cound) {
        cound.textContent = tr('suggested_posts_in_group', newCount);
    }

    document.querySelectorAll('.page_block_header_inner .ui_crumb_count').forEach((el, idx, all) => {
        if (idx === all.length - 1) el.textContent = count;
    });

    if (newCount < 1) {
        const insertThere = document.querySelector('.wall_module .insertThere');
        if (isAjaxWallOpen() && insertThere?.dataset?.loadedTab === 'wall_tab_suggested') {
            hideAjaxWallContent();
        }
        document.getElementById('wall_tab_suggested')?.remove();
        if (insertThere?.dataset?.loadedTab === 'wall_tab_suggested') {
            setWallTabSelected('wall_tab_all', false);
        }
    }
}

function removeSuggestionPost(postNode) {
    if (!postNode) return;
    postNode.style.transition = 'opacity 300ms ease-in-out';
    postNode.style.opacity = '0';
    postNode.classList.remove('post');
    setTimeout(() => { postNode.outerHTML = ''; }, 300);
}

function loadMoreSuggestedPostsVkify() {
    let link = location.href;
    if (!link.includes('/suggested')) {
        link += '/suggested';
    }

    const container = document.getElementById('postz') || document.getElementById('wall_block_posts');
    if (!container) return;

    ky.get(link, {
        hooks: {
            beforeRequest: [() => {
                container.innerHTML = '<img src="/assets/packages/static/openvk/img/loading_mini.gif">';
            }],
            afterResponse: [async (_request, _options, response) => {
                const body = new DOMParser().parseFromString(await response.text(), 'text/html');
                const posts = body.querySelectorAll('.post');

                if (posts.length < 1) {
                    const url = new URL(location.href);
                    const page = Number(url.searchParams.get('p') || 1);
                    if (page < 2) return;
                    url.searchParams.set('p', String(page - 1));
                    window.router?.updateHistory(url, { kind: 'tab' });
                    loadMoreSuggestedPostsVkify();
                    return;
                }

                body.querySelectorAll('.bsdn').forEach(bsdnInitElement);
                const source = body.getElementById('postz') || body.getElementById('wall_block_posts');
                if (source) container.innerHTML = source.innerHTML;
            }],
        },
    });
}

function initSuggestionsAdapterOnce() {
    if (!vkify.bindOnce('suggestionsAdapter', initSuggestionsAdapterOnce)) return;
    if (typeof window.ky === 'undefined' || typeof window.MessageBox !== 'function') return;

    window.endSuggestAction = (newCount, postNode) => {
        updateSuggestionCounts(newCount);
        removeSuggestionPost(postNode);

        const postsRoot = document.getElementById('postz') || document.getElementById('wall_block_posts');
        if (
            postsRoot
            && postsRoot.querySelectorAll('.post').length < 1
            && newCount > 0
            && document.querySelector('.paginator')
        ) {
            loadMoreSuggestedPostsVkify();
        }
    };

    window.loadMoreSuggestedPosts = loadMoreSuggestedPostsVkify;

    vkify.onWallTabSwitch = (tab) => {
        const tabId = tab.closest('li')?.id;
        if (tabId === 'wall_tab_suggested' || tabId === 'wall_tab_owners' || tabId === 'wall_tab_archive') {
            showAjaxWallContent(tabId);
            return true;
        }
        if (tabId === 'wall_tab_all' && isAjaxWallOpen()) {
            hideAjaxWallContent();
            return true;
        }
        return false;
    };

    window.addEventListener('popstate', (event) => {
        if (event.state?.vkify?.kind !== 'tab') return;
        const activeTab = Array.from(document.querySelectorAll('#wall_top_tabs > li a')).find(link => link.href === location.href)?.closest('li');
        if (activeTab?.id && activeTab.id !== 'wall_tab_all') {
            showAjaxWallContent(activeTab.id, false);
        } else if (isAjaxWallOpen()) {
            hideAjaxWallContent(false);
        }
    });

    document.addEventListener('click', (e) => {
        const declineBtn = e.target.closest('#decline_post');
        if (declineBtn) {
            e.preventDefault();
            e.stopImmediatePropagation();

            const post = getSuggestionPostNode(declineBtn);
            const formData = new FormData();
            formData.append('id', declineBtn.dataset.id);
            formData.append('hash', u('meta[name=csrf]').attr('value'));

            declineBtn.classList.add('lagged');
            declineBtn.removeAttribute('id');

            ky.post('/wall/decline', { body: formData }).then(async (response) => {
                const json = await response.json();
                if (json.success) {
                    window.endSuggestAction(json.new_count, post);
                } else {
                    MessageBox(tr('error'), escapeHtml(json.flash.message), [tr('ok')], [Function.noop]);
                }
                declineBtn.textContent = tr('decline_suggested');
                declineBtn.id = 'decline_post';
                declineBtn.classList.remove('lagged');
            }).catch(console.error);

            return;
        }

        const publishBtn = e.target.closest('#publish_post');
        if (!publishBtn) return;

        e.preventDefault();
        e.stopImmediatePropagation();

        const post = getSuggestionPostNode(publishBtn);
        const sourceText = post?.querySelector('.really_text')?.dataset?.text || '';
        const body = `
            <textarea id="pooblish" style="max-height:500px;resize:vertical;min-height:54px;"></textarea>
            <label class="checkbox"><input type="checkbox" id="signatr" checked>
                <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                <span>${tr('add_signature')}</span></label>
        `;

        MessageBox(tr('publishing_suggested_post'), body, [tr('publish'), tr('cancel')], [
            async () => {
                const formData = new FormData();
                formData.append('id', publishBtn.dataset.id);
                formData.append('sign', document.getElementById('signatr')?.checked ? 1 : 0);
                formData.append('new_content', document.getElementById('pooblish')?.value || '');
                formData.append('hash', u('meta[name=csrf]').attr('value'));

                publishBtn.classList.add('lagged');
                publishBtn.removeAttribute('id');

                try {
                    const response = await ky.post('/wall/accept', { body: formData });
                    const json = await response.json();

                    if (json.success) {
                        NewNotification(
                            tr('suggestion_succefully_published'),
                            tr('suggestion_press_to_go'),
                            null,
                            () => { window.location.assign(`/wall${json.id}`); }
                        );
                        window.endSuggestAction(json.new_count, post);
                    } else {
                        MessageBox(tr('error'), escapeHtml(json.flash.message), [tr('ok')], [Function.noop]);
                    }
                } catch (err) {
                    console.error(err);
                }

                publishBtn.textContent = tr('publish_suggested');
                publishBtn.id = 'publish_post';
                publishBtn.classList.remove('lagged');
            },
            Function.noop,
        ]);

        const pooblish = document.getElementById('pooblish');
        if (pooblish) pooblish.value = sourceText;
        const diagBody = document.querySelector('.ovk-diag-body');
        if (diagBody) diagBody.style.padding = '9px';
    }, true);
}

initSuggestionsAdapterOnce();

vkify.once('reportPost', () => {
    window.reportPost = (postId) => {
        const uReportMsgTxt = `${tr("going_to_report_post")}<br/>${tr("report_question_text")}<br/><br/><b>${tr("report_reason")}</b>: <input type='text' id='uReportMsgInput' placeholder='${tr("reason")}' />`;

        MessageBox(tr("report_question"), uReportMsgTxt, [tr("confirm_m"), tr("cancel")], [
            async () => {
                const reasonInput = document.querySelector('#uReportMsgInput');
                const reason = reasonInput?.value?.trim() ?? '';

                try {
                    const params = new URLSearchParams({ reason, type: 'post' });
                    const body = await ky.get(`/report/${postId}?${params.toString()}`).text();
                    if (body.indexOf('reason') === -1) {
                        MessageBox(tr('error'), tr('error_sending_report'), ['OK'], [Function.noop]);
                        return;
                    }

                    MessageBox(tr('action_successfully'), tr('will_be_watched'), ['OK'], [Function.noop]);
                } catch (_err) {
                    MessageBox(tr('error'), tr('error_sending_report'), ['OK'], [Function.noop]);
                }
            },
            Function.noop
        ]);
    };
});

vkify.onPageLifecycle('afterPageReady', () => {
    if (window.postPopupManager && !window.postPopupManager.currentModal) {
        window.postPopupManager.checkInitialUrl();
    }
}, 'after');

vkify.once('editMenuLayout', () => {
    vkify.editMenuLayout = (api_post, type, postId) => renderEditMenuLayout(api_post, type, postId);
});

function bindPostEditOnce() {
    if (!vkify.bindOnce('postEdit', bindPostEditOnce)) return;

    document.addEventListener('click', async (e) => {
        const editBtn = e.target.closest('#editPost');
        if (!editBtn) return;

        e.preventDefault();
        e.stopImmediatePropagation();

        const post = u(editBtn).closest('.post');
        if (!post.length) return;

        if (post.hasClass('editing')) {
            post.removeClass('editing');
            return;
        }

        document.querySelectorAll('#write').forEach(el => {
            el.classList.remove('expanded-textarea', 'shown');
        });

        const edit_place_l = post.hasClass('reply') ? post.find('.reply_content > .post_edit') : post.children('.post_edit');
        const edit_place = u(edit_place_l.first());
        const rawId = post.attr('data-id') || '';
        const id = rawId.split('_');
        const type = post.hasClass('reply') ? 'comment' : 'post';
        const isMobile = typeof window.isMobile === 'function' ? window.isMobile() : window.matchMedia('(max-width: 768px)').matches;

        u(editBtn).addClass('lagged');
        try {
            const params = type === 'post' ? { posts: rawId } : { owner_id: parseInt(id[0], 10) || 1, comment_id: id[1] };
            const api_req = await window.OVKAPI.call(`wall.${type === 'post' ? 'getById' : 'getComment'}`, params);
            const _items = api_req.items || api_req.response?.items || api_req;
            const api_post = Array.isArray(_items) ? _items[0] : _items;
            if (!api_post) throw new Error('Post not found');

            const populateEditForm = (container) => {
                if (api_post.copyright) {
                    container.find('.post-source').html(`
                        <span>${tr('source')}: <a>${escapeHtml(api_post.copyright.link)}</a></span>
                        <div id='remove_source_button'></div>
                    `);
                    container.find('.post-source #remove_source_button').on('click', () => {
                        container.find('.post-source').html('');
                        container.find(`input[name='source']`).attr('value', 'remove');
                    });
                }

                if (api_post.copy_history?.length > 0) {
                    const copyQuote = post.find('.post.copy_quote').nodes[0];
                    if (copyQuote) {
                        container.find('.post-repost').html(copyQuote.outerHTML);
                    } else {
                        container.find('.post-repost').html(`<span>${tr('has_repost')}.</span>`);
                    }
                }

                api_post.attachments?.forEach(att => {
                    const attType = att.type;
                    let aid = `${att[attType].owner_id}_${att[attType].id}`;
                    if (att[attType]?.access_key) aid += `_${att[attType].access_key}`;

                    if (attType === 'video' || attType === 'photo') {
                        if (attType === 'photo') {
                            const pObj = att.photo;
                            const sizes = pObj.sizes || [];
                            const best = sizes[4] || sizes[3] || sizes[2] || sizes[1] || sizes[0] || {};
                            const full = sizes[9] || sizes[sizes.length - 1] || best;
                            window.__appendToTextarea({
                                type: 'photo',
                                id: aid,
                                preview: full.url || best.url,
                                fullsize_url: full.url || best.url,
                                width: full.width || best.width || pObj.width || 0,
                                height: full.height || best.height || pObj.height || 0
                            }, container);
                        } else {
                            const vObj = att.video;
                            const preview = vObj.image?.[0]?.url || '';
                            const platform = vObj.platform || '';
                            const duration = !platform && vObj.duration && typeof fmtTime === 'function' ? fmtTime(vObj.duration) : '';
                            window.__appendToTextarea({
                                type: 'video',
                                id: aid,
                                preview,
                                title: vObj.title || '',
                                duration,
                                platform,
                                width: vObj.width || 640,
                                height: vObj.height || 360
                            }, container);
                        }
                    } else if (attType === 'poll') {
                        const pollNode = post.find('.poll').nodes[0];
                        const pollTitle = att.poll?.question || pollNode?.querySelector('.poll_title, b, h4')?.textContent || tr('poll');
                        window.__appendToTextarea({
                            type: attType,
                            alignment: 'vertical',
                            html: `<div class="attachment_note composer_poll_preview"><div class="attachment_note_content"><span class="attachment_note_text">${tr('poll')}</span><span class="attachment_note_name">${escapeHtml(pollTitle)}</span></div></div>`,
                            id: att[attType].id,
                            undeletable: true
                        }, container);
                    } else if (attType === 'doc') {
                        const hiddenBlock = post.find(`div[data-att_type='doc'][data-att_id='${aid}']`).nodes[0];
                        const docWrap = hiddenBlock?.closest('.attachment_doc');
                        let docHtml = '';
                        if (docWrap) {
                            const mainDoc = docWrap.querySelector(':scope > .docMainItem');
                            if (mainDoc) {
                                const clone = mainDoc.cloneNode(true);
                                clone.querySelector('.doc_volume, .doc_top_panel')?.remove();
                                docHtml = `<div class="attachment_doc">${clone.outerHTML}</div>`;
                            }
                        }
                        if (!docHtml && hiddenBlock) docHtml = hiddenBlock.innerHTML;
                        window.__appendToTextarea({ type: attType, alignment: 'vertical', html: docHtml, id: aid }, container);
                    } else {
                        const found_block = post.find(`div[data-att_type='${attType}'][data-att_id='${aid}']`);
                        window.__appendToTextarea({ type: attType, alignment: 'vertical', html: found_block.html(), id: aid }, container);
                    }
                });
            };

            const performSave = async (container, triggerBtn) => {
                const p = {
                    owner_id: id[0],
                    post_id: id[1],
                    message: container.find('.edit_menu textarea').nodes[0]?.value || ''
                };
                const editForm = container.find('.edit_menu form').nodes[0];
                const nsfw_mark = container.find("input[name='nsfw']").nodes[0] || editForm?.elements.namedItem('nsfw') || null;
                const as_group = container.find("input[name='as_group']").nodes[0] || editForm?.elements.namedItem('as_group') || null;
                const copyright = container.find(`.edit_menu input[name='source']`);
                const collected_attachments = collect_attachments(container.find('.post-buttons')).join(',');

                if (nsfw_mark) p.explicit = nsfw_mark.checked ? 1 : 0;
                p.attachments = collected_attachments.length < 1 ? 'remove' : collected_attachments;
                if (as_group) p.from_group = as_group.checked ? 1 : 0;
                if (copyright.length && copyright.nodes[0].value !== 'none') p.copyright = copyright.nodes[0].value;

                if (triggerBtn) u(triggerBtn).addClass('lagged');
                try {
                    if (type === 'post') {
                        await window.OVKAPI.call('wall.edit', p);
                    } else {
                        p.comment_id = id[1];
                        await window.OVKAPI.call('wall.editComment', p);
                    }
                } catch (err) {
                    fastError(err.message);
                    if (triggerBtn) u(triggerBtn).removeClass('lagged');
                    return false;
                }

                let is_at_post_page = false;
                try {
                    if (location.pathname.indexOf('wall') !== -1 && location.pathname.split('_').length === 2) {
                        is_at_post_page = true;
                    }
                } catch (e) {}

                const new_post_html = await ContentFetcher.request(`/iapi/getPostTemplate/${id[0]}_${id[1]}?type=${type}&from_page=${is_at_post_page ? 'post' : 'another'}`, {
                    method: 'POST',
                    responseType: 'text',
                    ajaxQuery: false
                });
                if (triggerBtn) u(triggerBtn).removeClass('lagged');
                post.removeClass('editing');
                post.nodes[0].outerHTML = u(new_post_html).last().outerHTML;
                bsdnHydrate();
                return true;
            };

            if (isMobile) {
                const editModal = new CMessageBox({
                    title: tr('edit'),
                    close_on_buttons: false,
                    unique_name: 'post_editor_modal',
                    body: `<div id="_edit_post_modal">${vkify.editMenuLayout(api_post, type, rawId)}</div>`,
                    buttons: [tr('save'), tr('cancel')],
                    callbacks: [
                        async () => {
                            const modalNode = editModal.getNode();
                            const applyBtn = modalNode.find('.ovk-diag-head-apply').nodes[0] || modalNode.find('.ovk-diag-action button').nodes[0];
                            const success = await performSave(modalNode, applyBtn);
                            if (success) {
                                editModal.close();
                            }
                        },
                        () => {
                            editModal.close();
                        }
                    ]
                });
                editModal.getNode().addClass('ovk-msg-fullscreen');
                const modalNode = editModal.getNode();
                populateEditForm(modalNode);
                requestAnimationFrame(() => window.vkifyUpdateComposerMediaGrid?.(modalNode));
                modalNode.find('.edit_menu #__edit_cancel').on('click', () => editModal.close());
                modalNode.find('.edit_menu #__edit_save').on('click', () => {
                    modalNode.find('.ovk-diag-action button').first()?.click();
                });
                const ta = modalNode.find('textarea').first();
                // the modal textarea is flex-sized; autosize would shrink it
                if (ta) ta.setAttribute('data-no-autosize', '');
            } else {
                if (edit_place.html() === '') {
                    edit_place.html(vkify.editMenuLayout(api_post, type, rawId));
                    populateEditForm(edit_place);
                    edit_place.find('.edit_menu #__edit_save').on('click', async (ev) => {
                        await performSave(edit_place, ev.target);
                    });
                    edit_place.find('.edit_menu #__edit_cancel').on('click', () => post.removeClass('editing'));
                }
                post.addClass('editing');
                const ta = edit_place.find('textarea').first();
                if (ta) window.vkifyTextareaAutosize?.apply?.(ta);
            }
        } catch (err) {
            console.error('Failed to load post for editing:', err);
            NewNotification(tr('error'), tr('error_loading_post'), null, () => {}, 4000, false);
        }
        u(editBtn).removeClass('lagged');
    }, true);
}

bindPostEditOnce();

vkify.once('shareAudioPlaylist', () => {
    window.shareAudioPlaylist = async (event, owner_id, playlist_id) => {
        event.preventDefault();
        event.stopPropagation();

        const msg = new CMessageBox({
            title: tr('share'),
            unique_name: 'repost_playlist_modal',
            body: `
                <form id="write">
                    <div class="messagebox-content-header">
                        <vkifyloc name="playlist_share_explain"></vkifyloc>
                    </div>
                    <div class="display_flex_column" style="margin-top: 10px;">
                        <b>${tr('auditory')}</b>

                        <div class="display_flex_column" style="gap: 4px;padding-left: 1px;">
                            ${renderChoiceRadio('repost_type', 'wall', tr('in_wall'), true)}
                            ${renderChoiceRadio('repost_type', 'group', tr('in_group'))}
                            <select class="dark" name="selected_repost_club" style="display:none; margin-top: 5px; width: 100%;" data-vkify-dropdown></select>
                        </div>

                        <b style="margin-top: 12px; margin-bottom: 6px;">${tr('your_comment')}</b>

                        <div style="padding-left: 1px;">
                            ${renderRepostTextarea()}
                        </div>
                    </div>
                    <div class="post-buttons" style="display: block;">
                        <div class="post-horizontal"></div>
                        <div class="post-vertical"></div>
                        ${renderRepostBottomLayout()}
                    </div>
                </form>
            `,
            buttons: [],
            callbacks: []
        }).addClass('ovk-msg-sheet');

        const node = msg.getNode();
        const body = node.find('.ovk-diag-body');
        body.attr('style', 'padding: 20px 25px;');
        const msgInput = node.find('#repostMsgInput').nodes[0];
        window.ContentEditable?.enhance?.(msgInput);
        const prevClose = msg.close.bind(msg);
        msg.close = () => {
            node.find('.emoji_picker_entrypoint').nodes[0]?._tippy?.hide?.();
            return prevClose();
        };

        const clubSelect = node.find("select[name='selected_repost_club']");
        const optsTrigger = node.find('#__vkifyRepostOptsTrigger');

        const updateAttachClub = () => {
            const type = node.find("input[name='repost_type']:checked").nodes[0]?.value;
            let clubId = 0;
            if (type === 'group') {
                clubId = parseInt(clubSelect.nodes[0]?.value, 10) || 0;
            }
            node.find('#wallAttachmentMenu a').attr('data-club', clubId);
        };

        body.on('change', "input[name='repost_type']", (e) => {
            const value = e.target.value;
            const hasClubs = Boolean(window.openvk.writeableClubs?.items?.length);
            if (value === 'group' && hasClubs) {
                optsTrigger.attr('style', 'display:block');
                clubSelect.attr('style', 'display:block; margin-top: 5px; width: 100%;');
            } else {
                optsTrigger.attr('style', 'display:none');
                clubSelect.attr('style', 'display:none; margin-top: 5px; width: 100%;');
            }
            updateAttachClub();
        });

        body.on('change', "select[name='selected_repost_club']", updateAttachClub);

        node.find('#__vkifyRepostOptsTooltip input[name="asGroup"]').on('change', (e) => {
            node.find('#__vkifyRepostSignedOpt').attr('style', e.target.checked ? '' : 'display:none');
            window.uiActionsMenu?.syncPosition?.(e.target);
        });

        let sending = false;
        node.find('#__vkifyRepostSend').on('click', async () => {
            if (sending) return;
            const message = msgInput?._contentEditable?.getText?.() ?? msgInput?.value ?? '';
            const type = node.find("input[name='repost_type']:checked").nodes[0]?.value || 'wall';
            const club_id = parseInt(clubSelect.nodes[0]?.selectedOptions?.[0]?.value, 10) || 0;
            const as_group = type === 'group' && Boolean(node.find('#__vkifyRepostOptsTooltip input[name="asGroup"]').nodes[0]?.checked);
            const signed = type === 'group' && as_group && Boolean(node.find('#__vkifyRepostOptsTooltip input[name="signed"]').nodes[0]?.checked);
            const attachments = collect_attachments(node.find('.post-buttons')).join(',');

            const playlistUrl = `${window.location.origin}/playlist${owner_id}_${playlist_id}`;
            const postText = message ? `${message}\n\n${playlistUrl}` : playlistUrl;

            const params = {
                message: postText,
                owner_id: type === 'group' && club_id !== 0 ? -club_id : window.openvk.current_id
            };

            if (as_group) params.from_group = 1;
            if (signed) params.signed = 1;
            if (attachments) params.attachments = attachments;

            const sendBtn = node.find('#__vkifyRepostSend').nodes[0];
            sending = true;
            LoaderUtils.showInButton(sendBtn);

            try {
                const res = await window.OVKAPI.call('wall.post', params);
                msg.close();
                NewNotification(tr('information_-1'), tr('shared_succ'), null, () => {
                    window.router.route(`/wall${params.owner_id}_${res.post_id}`);
                });
            } catch (e) {
                console.error(e);
                fastError(e.message);
            } finally {
                sending = false;
                LoaderUtils.restoreButton(sendBtn);
            }
        });

        const clubs = await loadWriteableClubs();
        if (!node.first()?.isConnected) return;

        clubs.items.forEach(club => {
            clubSelect.append(`<option value="${club.id}">${ovk_proc_strtr(escapeHtml(club.name), 100)}</option>`);
        });

        if (clubs.items.length < 1) {
            const groupRadio = node.find("input[name='repost_type'][value='group']");
            groupRadio.attr('disabled', 'disabled');
            groupRadio.closest('label').addClass('lagged');
        } else {
            updateAttachClub();
        }
    };
});

function bindWallSearchOnce() {
    if (!vkify.bindOnce('wallSearch', bindWallSearchOnce)) return;

    const toggleSearchFieldEmptyState = (input) => {
        if (!input) return;
        input.closest('.ui_search')?.classList.toggle('ui_search_field_empty', input.value.length === 0);
    };

    const resetTabsScrollPosition = (tabs) => {
        if (!tabs) return;
        tabs.scrollLeft = 0;
    };

    document.addEventListener('click', (e) => {
        const toggle = e.target.closest('.ui_tab_search');
        if (!toggle) return;

        const header = toggle.closest('.tabs_header');
        if (!header) return;

        if (header.classList.contains('ui_tabs_search_opened')) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        header.classList.add('ui_tabs_search_opened');
        resetTabsScrollPosition(header.querySelector('.ui_tabs'));
        const input = header.querySelector('.ui_search_field');
        if (input) input.focus();
    }, true);

    document.addEventListener('click', (e) => {
        const reset = e.target.closest('.ui_tab_search_wrap .ui_search_reset');
        if (!reset) return;

        const header = reset.closest('.tabs_header');
        if (!header) return;

        header.classList.remove('ui_tabs_search_opened');
        const input = header.querySelector('.ui_search_field');
        if (input) {
            input.value = '';
            toggleSearchFieldEmptyState(input);
        }
    }, true);

    u(document).on('input', '.ui_tab_search_wrap .ui_search_field', (e) => {
        toggleSearchFieldEmptyState(e.target);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('type') === 'search') {
        const header = document.querySelector('#wall_top_tabs')?.closest('.tabs_header');
        if (header) {
            header.classList.add('ui_tabs_search_opened');
        }
    }
}

bindWallSearchOnce();

// ovk-equiv: Web/static/js/al_wall.js (repost)
vkify.once('repostModal', () => {
    window.repost = async function repost(id, repost_type = 'post') {
        const repostsCount = u(`#repostsCount${id}`);
        const previousVal = repostsCount.length > 0 ? (Number(repostsCount.html()) || 0) : 0;

        const msg = new CMessageBox({
            title: tr('share'),
            unique_name: 'repost_modal',
            body: `
                <form class="display_flex_column" style="gap: 5px;">
                    <b>${tr('auditory')}</b>

                    <div class="display_flex_column" style="gap: 4px;padding-left: 1px;">
                        ${renderChoiceRadio('repost_type', 'wall', tr('in_wall'), true)}
                        ${renderChoiceRadio('repost_type', 'group', tr('in_group'))}
                        <select class="dark" name="selected_repost_club" style="display:none; margin-top: 5px; width: 100%;" data-vkify-dropdown></select>
                        ${renderChoiceRadio('repost_type', 'chat', tr('in_chat'))}
                        <select class="dark" name="selected_repost_chat" style="display:none; margin-top: 5px; width: 100%;" data-vkify-dropdown></select>
                    </div>

                    <b style="margin-top: 7px;">${tr('your_comment')}</b>

                    <div style="padding-left: 1px;">
                        ${renderRepostTextarea()}

                        <div class="post-buttons" style="display: block;">
                            <div class="post-horizontal"></div>
                            <div class="post-vertical"></div>
                            ${renderRepostBottomLayout()}
                        </div>
                    </div>
                </form>
            `,
            buttons: [],
            callbacks: []
        }).addClass('ovk-msg-sheet');

        const node = msg.getNode();
        const body = node.find('.ovk-diag-body');
        body.attr('style', 'padding: 18px;');
        const msgInput = node.find('#repostMsgInput').nodes[0];
        window.ContentEditable?.enhance?.(msgInput);
        const prevClose = msg.close.bind(msg);
        msg.close = () => {
            node.find('.emoji_picker_entrypoint').nodes[0]?._tippy?.hide?.();
            return prevClose();
        };

        const clubSelect = node.find("select[name='selected_repost_club']");
        const chatSelect = node.find("select[name='selected_repost_chat']");
        const optsTrigger = node.find('#__vkifyRepostOptsTrigger');

        const updateAttachClub = () => {
            const type = node.find("input[name='repost_type']:checked").nodes[0]?.value;
            const clubId = type === 'group' ? (parseInt(clubSelect.nodes[0]?.value, 10) || 0) : 0;
            node.find('#wallAttachmentMenu a').attr('data-club', clubId);
        };

        let lastChatValue = String(window.openvk?.current_id || '');

        function loadConvVariants() {
            const selectEl = chatSelect.nodes[0];
            if (!selectEl) return;
            const currentId = String(window.openvk?.current_id || '');
            chatSelect.html('');
            chatSelect.append(`<option value="${currentId}">${tr('saved_messages')}</option>`);

            const conversations = window.im_variants?.getCurrentUser?.()?.conversations;
            const convs = Array.isArray(conversations?.convs) ? conversations.convs : [];
            convs.forEach(conv => {
                const peer = conv?.peer;
                if (!peer || String(peer.id) === currentId) return;
                chatSelect.append(`<option value="${peer.id}">${ovk_proc_strtr(escapeHtml(peer.getName()), 100)}</option>`);
            });

            if (conversations && convs.length < conversations.total_convs) {
                chatSelect.append(`<option value="loadmore">${tr('show_next')}</option>`);
            }

            if (Array.from(selectEl.options).some(opt => opt.value === lastChatValue)) {
                selectEl.value = lastChatValue;
            }
        }

        body.on('change', "input[name='repost_type']", (e) => {
            const value = e.target.value;
            clubSelect.attr('style', 'display:none; margin-top: 5px; width: 100%;');
            chatSelect.attr('style', 'display:none; margin-top: 5px; width: 100%;');
            optsTrigger.attr('style', 'display:none');

            if (value === 'group') {
                optsTrigger.attr('style', '');
                clubSelect.attr('style', 'display:block; margin-top: 5px; width: 100%;');
            } else if (value === 'chat') {
                chatSelect.attr('style', 'display:block; margin-top: 5px; width: 100%;');
            }
            updateAttachClub();
        });

        body.on('change', "select[name='selected_repost_club']", updateAttachClub);

        body.on('change', "select[name='selected_repost_chat']", async (e) => {
            const chatEl = e.target;
            if (chatEl.value === 'loadmore') {
                const conversations = window.im_variants?.getCurrentUser?.()?.conversations;
                if (!conversations?.loadNext) return;
                chatEl.disabled = true;
                try {
                    await conversations.loadNext();
                    if (node.first()?.isConnected) loadConvVariants();
                } finally {
                    chatEl.disabled = false;
                }
            } else {
                lastChatValue = chatEl.value;
            }
        });

        node.find('#__vkifyRepostOptsTooltip input[name="asGroup"]').on('change', (e) => {
            node.find('#__vkifyRepostSignedOpt').attr('style', e.target.checked ? '' : 'display:none');
            window.uiActionsMenu?.syncPosition?.(e.target);
        });

        let sending = false;
        node.find('#__vkifyRepostSend').on('click', async () => {
            if (sending) return;
            const message = msgInput?._contentEditable?.getText?.() ?? msgInput?.value ?? '';
            const type = node.find("input[name='repost_type']:checked").nodes[0]?.value || 'wall';
            const club_id = parseInt(clubSelect.nodes[0]?.selectedOptions?.[0]?.value, 10) || 0;
            const as_group = type === 'group' && Boolean(node.find('#__vkifyRepostOptsTooltip input[name="asGroup"]').nodes[0]?.checked);
            const signed = type === 'group' && as_group && Boolean(node.find('#__vkifyRepostOptsTooltip input[name="signed"]').nodes[0]?.checked);
            const attachments = collect_attachments(node.find('.post-buttons')).join(',');

            const params = {};
            switch (repost_type) {
                case 'post':
                    params.object = `wall${id}`;
                    break;
                case 'photo':
                    params.object = `photo${id}`;
                    break;
                case 'video':
                    params.object = `video${id}`;
                    break;
            }

            params.message = message;
            if (type === 'group' && club_id !== 0) params.group_id = club_id;
            if (as_group) params.as_group = 1;
            if (signed) params.signed = 1;
            if (attachments) params.attachments = attachments;

            const sendBtn = node.find('#__vkifyRepostSend').nodes[0];
            sending = true;
            LoaderUtils.showInButton(sendBtn);

            try {
                let res;
                if (type === 'chat') {
                    params.peer_id = chatSelect.nodes[0]?.value || lastChatValue;
                    params.attachment = params.object + (params.attachments ? `,${params.attachments}` : '');
                    delete params.attachments;
                    res = await window.OVKAPI.call('messages.send', params);
                } else {
                    res = await window.OVKAPI.call('wall.repost', params);
                }

                msg.close();

                const repostAnchor = document.getElementById(`reposts${id}`);
                if (repostAnchor) {
                    const counter = document.getElementById(`repostsCount${id}`);
                    if (counter) {
                        u(counter).html(previousVal + 1);
                    } else {
                        const span = document.createElement('span');
                        span.className = 'action_count';
                        span.id = `repostsCount${id}`;
                        span.setAttribute('data-count', '1');
                        repostAnchor.appendChild(span);
                        if (typeof window.vkifyAnimateActionCount === 'function') {
                            window.vkifyAnimateActionCount(span, 1);
                        } else {
                            span.textContent = '1';
                        }
                    }
                }

                if (type === 'chat') {
                    NewNotification(tr('information_-1'), tr('shared_succ'), null, () => {
                        window.router.route(`/im?sel=${params.peer_id}`);
                    });
                } else {
                    NewNotification(tr('information_-1'), tr('shared_succ'), null, () => {
                        window.router.route(`/wall${res.pretty_id}`);
                    });
                }
            } catch (e) {
                console.error(e);
                fastError(e.message);
            } finally {
                sending = false;
                LoaderUtils.restoreButton(sendBtn);
            }
        });

        loadConvVariants();

        const clubs = await loadWriteableClubs();
        if (!node.first()?.isConnected) return;

        clubs.items.forEach(club => {
            clubSelect.append(`<option value="${club.id}">${ovk_proc_strtr(escapeHtml(club.name), 100)}</option>`);
        });

        if (clubs.items.length < 1) {
            const groupRadio = node.find("input[name='repost_type'][value='group']");
            groupRadio.attr('disabled', 'disabled');
            groupRadio.closest('label').addClass('lagged');
        } else {
            updateAttachClub();
        }
    };
});

// Post template from post-template.js
const Hb = window.Handlebars;

const tplMapIcon = `<svg class="map_svg_icon" width="13" height="12" viewBox="0 0 3.4395833 3.175"><g><path d="M 1.7197917 0.0025838216 C 1.1850116 0.0049444593 0.72280427 0.4971031 0.71520182 1.0190592 C 0.70756921 1.5430869 1.7223755 3.1739665 1.7223755 3.1739665 C 1.7223755 3.1739665 2.7249195 1.5439189 2.7243815 0.99632161 C 2.7238745 0.48024825 2.2492929 0.00024648357 1.7197917 0.0025838216 z M 1.7197917 0.52606608 A 0.48526123 0.48526123 0 0 1 2.2050334 1.0113078 A 0.48526123 0.48526123 0 0 1 1.7197917 1.4965495 A 0.48526123 0.48526123 0 0 1 1.23455 1.0113078 A 0.48526123 0.48526123 0 0 1 1.7197917 0.52606608 z " /></g></svg>`;

const postTpl = Hb.compile(
`<div class="post page_block scroll_node" data-id="{{pretty_id}}" data-uniqueid="{{pretty_id}}">
    <div class="post_header">
        <a class="post_image" href="{{owner.domain}}">
            <img src="{{owner.photo_50}}" width="50" class="post-avatar">
        </a>
        <div class="post_header_info">
            <div class="post_author">
                <a class="author" href="{{owner.domain}}">{{owner.name}}</a>
                {{#if owner.verified}}<span class="page_verified"></span>{{/if}}
            </div>
            <div class="post_date">
                <a href="{{url}}" class="post_link">{{{created}}}</a>
            </div>
        </div>
    </div>
    <div class="post-content">
        <div class="text wall_text">
            <div class="really_text wall_post_text">{{message}}</div>
        </div>
        {{#if geo.name}}
        <div class="post-geo">
            <span class="post-geo-link">
                {{{map_icon}}}
                {{geo.name}}
            </span>
        </div>
        {{/if}}
    </div>
</div>`
);

function vkifyTplPost(post) {
    return postTpl({
        pretty_id: post.pretty_id || '',
        owner: {
            name: post.owner?.name || '',
            domain: post.owner?.domain || '',
            photo_50: vkify.getAvatarUrl(post.owner?.photo_50, { deactivated: post.owner?.deactivated, group: Number(post.owner_id) < 0 }),
            verified: !!post.owner?.verified
        },
        url: post.url || '',
        created: post.created || '',
        message: post.message || '',
        geo: post.geo ? { name: post.geo.name || '' } : null,
        map_icon: tplMapIcon
    });
}

vkify.hook(window, 'tplPost', vkifyTplPost, 'replace');

// Stock #__ignoreSomeoneFeed handler expects .scroll_node and .post as separate
// elements; ours share one <div>. Intercept in capture phase and morph in-place.
vkify.bindOnce('ignoreFeedFix', () => {
    async function morphPostContents(post, newInnerHTML, finalClasses) {
        post.style.position = 'relative';

        const wrapper = document.createElement('div');
        wrapper.style.opacity = '1';
        wrapper.style.transition = 'opacity 300ms ease';
        while (post.firstChild) wrapper.appendChild(post.firstChild);
        post.appendChild(wrapper);

        const originalHeight = post.offsetHeight;
        post.style.height   = `${originalHeight}px`;
        post.style.overflow = 'hidden';

        void wrapper.offsetHeight;
        wrapper.style.opacity = '0';

        await Promise.race([
            new Promise(resolve => {
                const handler = evt => {
                    if (evt.propertyName === 'opacity') {
                        wrapper.removeEventListener('transitionend', handler);
                        resolve();
                    }
                };
                wrapper.addEventListener('transitionend', handler);
            }),
            new Promise(resolve => setTimeout(resolve, 350))
        ]);

        post.innerHTML = newInnerHTML;
        if (finalClasses) {
            post.className = finalClasses;
        }

        const newChild = post.firstElementChild;
        if (!newChild) return;

        newChild.style.opacity = '0';
        newChild.style.transition = 'opacity 300ms ease';
        void newChild.offsetHeight;
        newChild.style.opacity = '1';

        await Promise.race([
            new Promise(resolve => {
                const handler = evt => {
                    if (evt.propertyName === 'opacity') {
                        newChild.removeEventListener('transitionend', handler);
                        resolve();
                    }
                };
                newChild.addEventListener('transitionend', handler);
            }),
            new Promise(resolve => setTimeout(resolve, 350))
        ]);

        const newHeight = newChild.offsetHeight;
        // animate height itself — max-height can't grow past style.height
        post.style.transition = 'height 300ms ease';
        post.style.height     = `${newHeight}px`;

        await Promise.race([
            new Promise(resolve => {
                const handler = evt => {
                    if (evt.propertyName === 'height') {
                        post.removeEventListener('transitionend', handler);
                        resolve();
                    }
                };
                post.addEventListener('transitionend', handler);
            }),
            new Promise(resolve => setTimeout(resolve, 350))
        ]);

        post.style.position   = '';
        post.style.height     = '';
        post.style.overflow   = '';
        post.style.transition = '';
        newChild.style.transition = '';
        newChild.style.opacity    = '';
    }

    document.addEventListener('click', async (e) => {
        const target = e.target.closest('#__ignoreSomeoneFeed');
        if (!target) return;

        e.stopImmediatePropagation();
        e.preventDefault();
        if (!vkify.requireAuth()) return;

        const ENTITY_ID = Number(target.dataset.id);
        const VAL       = Number(target.dataset.val);
        const ACT       = VAL === 1 ? 'ignore' : 'unignore';
        const METHOD    = ACT === 'ignore' ? 'addBan' : 'deleteBan';
        const PARAM     = ENTITY_ID < 0 ? 'group_ids' : 'user_ids';
        const ENTITY    = ENTITY_ID < 0 ? 'club' : 'user';
        const URL       = `/method/newsfeed.${METHOD}?auth_mechanism=roaming&${PARAM}=${Math.abs(ENTITY_ID)}`;

        // post is morphed in-place, so .post wraps the target on both ignore and unignore
        const post = target.closest('.post');
        if (!post) return;

        post.classList.add('lagged');
        target.style.pointerEvents = 'none';

        const res  = await fetch(URL);
        const json = await res.json();

        target.style.pointerEvents = '';

        if (json.error_code) {
            post.classList.remove('lagged');
            switch (json.error_code) {
                case -10: fastError(';/'); break;
                case -50: fastError(tr('ignored_sources_limit')); break;
                default:  fastError(json.error_msg); break;
            }
            return;
        }

        if (json.response !== 1) {
            post.classList.remove('lagged');
            return;
        }

        post.classList.remove('lagged');

        if (ACT === 'ignore') {
            const ignoredText  = window.vkifylang[`feed_${ENTITY}_ignored`];
            const unignoreText = window.vkifylang.feed_unignore;
            const newHTML = `<div class="ignore-message">${ignoredText} <a id="__ignoreSomeoneFeed" data-val="0" data-id="${ENTITY_ID}" href="#">${unignoreText}</a></div>`;
            const originalHTML = post.innerHTML;
            const originalCls  = post.className;
            post.dataset.preIgnoreHtml      = encodeURIComponent(originalHTML);
            post.dataset.preIgnoreClassName = originalCls;
            await morphPostContents(post, newHTML, `${originalCls} post-hidden`);
        } else {
            const originalHTML = post.dataset.preIgnoreHtml ? decodeURIComponent(post.dataset.preIgnoreHtml) : '';
            const originalCls  = post.dataset.preIgnoreClassName ?? post.className.replace(/\bpost-hidden\b/g, '').trim();
            delete post.dataset.preIgnoreHtml;
            delete post.dataset.preIgnoreClassName;
            if (!originalHTML) {
                post.classList.remove('post-hidden');
                return;
            }
            const cleanedWrap = document.createElement('div');
            cleanedWrap.innerHTML = originalHTML;
            cleanedWrap.querySelectorAll('.content-editable-wrap > .content-editable').forEach(el => el.remove());
            await morphPostContents(post, `<div class="vkify-post-restore-wrap">${cleanedWrap.innerHTML}</div>`, originalCls);

            const wrap = post.querySelector(':scope > .vkify-post-restore-wrap');
            if (wrap) {
                while (wrap.firstChild) post.appendChild(wrap.firstChild);
                wrap.remove();
            }
            window.ContentEditable?.initAll?.(post);
            window.bsdnHydrate?.();
        }
    }, true);
});

let replyTooltipReads;
const replyTooltipCache = new Map();
let highlightedReply;

function clearReplyHighlight() {
    if (!highlightedReply) return;
    const { trigger, row, onLeave } = highlightedReply;
    trigger.removeEventListener('mouseleave', onLeave);
    trigger.removeEventListener('blur', onLeave);
    row.classList.remove('reply_preview_highlight');
    highlightedReply = null;
}

function findLocalReply(trigger, id, parentTooltip) {
    const selector = `.comment[data-comment-id="${id}"]`;
    let list = trigger.closest('[data-reply-tree]');
    for (let tip = parentTooltip; tip && !list; tip = tip.opts.parentTooltip) {
        list = tip.el.closest('[data-reply-tree]');
    }
    return list?.querySelector(`:scope > ${selector}`)
        || Array.from(document.querySelectorAll(selector)).find(row => row.getClientRects().length || (
            row.classList.contains('reply_branch_hidden') && row.parentElement.getClientRects().length
        ));
}

function highlightLocalReply(trigger, row) {
    if (highlightedReply?.trigger === trigger && highlightedReply.row === row) return;
    clearReplyHighlight();
    const onLeave = event => {
        if (!trigger.matches(event.type === 'blur' ? ':hover' : ':focus')) clearReplyHighlight();
    };
    highlightedReply = { trigger, row, onLeave };
    trigger.addEventListener('mouseleave', onLeave);
    trigger.addEventListener('blur', onLeave);
    revealReplyRow?.(row);
    row.classList.add('reply_preview_highlight');
}

vkify.onPageLifecycle('beforePageLeave', () => {
    clearReplyHighlight();
    replyTooltipReads?.clear();
    replyTooltipCache.clear();
});

let revealReplyRow;
vkify.once('commentReplyTree', () => {
    const selector = '[data-reply-tree]';
    const rowSelector = '.comment[data-comment-id]';
    const moreSelector = '.replies_next_deep';
    const hiddenClass = 'reply_branch_hidden';
    const batchSize = 5;
    const orders = new WeakMap();
    const branches = new WeakMap();

    function updateBranchButton(state, replies) {
        const { button, shown } = state;
        const lang = window.vkifylang;
        const preview = shown ? null : replies[0];
        const remaining = replies.length - shown;
        const name = preview?.querySelector('.reply_author .post-author-name')?.textContent.trim();
        const src = preview?.querySelector('.reply_image .reply_img')?.getAttribute('src');
        const count = remaining === 1
            ? lang?.thread_reply_count_one || '1 reply'
            : (lang?.thread_reply_count || '$1 replies').replace('$1', remaining);
        const label = preview ? count
            : (lang?.thread_more_replies || 'More replies ($1)').replace('$1', Math.min(remaining, batchSize));
        const key = JSON.stringify([Boolean(preview), name, src, label]);
        if (state.buttonKey === key) return;
        state.buttonKey = key;
        button.classList.toggle('replies_short_deep', Boolean(preview));
        if (!preview) {
            button.textContent = label;
            return;
        }
        const text = ce('span', { className: 'replies_short_text_deep' });
        if (name) {
            text.append(
                ce('b', { className: 'replies_short_text_name', textContent: name }),
                ce('span', { className: 'divide', 'aria-hidden': 'true' })
            );
        }
        text.append(ce('span', { className: 'replies_short_text_count', textContent: label }));
        button.replaceChildren(text);
        if (src) button.prepend(ce('img', { className: 'avatar replies_short_avatar', src, alt: '' }));
    }

    function arrange(list, target) {
        const nodes = Array.from(list.children);
        const rows = nodes.filter(row => row.matches(rowSelector));
        const byId = new Map(rows.map(row => [row.dataset.commentId, row]));
        if (byId.size !== rows.length) return;
        const sourceOrder = (orders.get(list) || []).filter(id => byId.has(id));
        const known = new Set(sourceOrder);
        const prepended = [];
        let pastExisting = known.size === 0;
        for (const id of byId.keys()) {
            if (known.has(id)) pastExisting = true;
            else (pastExisting ? sourceOrder : prepended).push(id);
        }
        sourceOrder.unshift(...prepended);
        orders.set(list, sourceOrder);

        const threaded = vkify.getSetting?.('replyTree') !== false;
        const children = new Map();
        const roots = [];
        for (const id of sourceOrder) {
            const parent = byId.get(id).dataset.replyParent;
            if (!threaded || !byId.has(parent) || parent === id) roots.push(id);
            else {
                if (!children.has(parent)) children.set(parent, []);
                children.get(parent).push(id);
            }
        }
        if (list.dataset.replyOrder) {
            const direction = list.dataset.replyOrder === 'desc' ? -1 : 1;
            for (const branch of children.values()) {
                branch.sort((a, b) => direction * (
                    Number(byId.get(a).dataset.replyCreated) - Number(byId.get(b).dataset.replyCreated) || Number(a) - Number(b)
                ));
            }
        }

        const seen = new Set();
        const ordered = [];
        const usedButtons = new Set();
        // Keep rows as direct children for pagination and stock comment actions.
        for (const root of [...roots, ...sourceOrder]) {
            if (seen.has(root)) continue;
            const subtree = [];
            const stack = [[root, 0]];
            while (stack.length) {
                const [id, depth] = stack.pop();
                if (seen.has(id)) continue;
                seen.add(id);
                const row = byId.get(id);
                row.classList.toggle('reply_nested', depth > 0);
                if (depth) row.style.setProperty('--reply-depth', Math.min(depth, 2));
                else row.style.removeProperty('--reply-depth');
                subtree.push(row);
                const branch = children.get(id) || [];
                for (let i = branch.length - 1; i >= 0; i--) stack.push([branch[i], depth + 1]);
            }
            const [head, ...replies] = subtree;
            let state = branches.get(head);
            if (replies.length && !state) {
                const button = ce('button', { type: 'button', className: 'replies_next_deep' });
                state = { button, shown: 0 };
                branches.set(head, state);
                button.addEventListener('click', () => {
                    const nextReply = button.nextElementSibling;
                    state.shown += batchSize;
                    arrange(list);
                    if (nextReply?.matches(rowSelector)) {
                        nextReply.tabIndex = -1;
                        nextReply.focus({ preventScroll: true });
                    }
                });
            }
            ordered.push(head);
            head.classList.remove(hiddenClass);
            if (state?.lastShown) {
                state.shown = Math.max(state.shown, replies.indexOf(state.lastShown) + 1);
            }
            for (let i = 0; i < replies.length; i++) {
                if (replies[i] === target || postedReplyRows.has(replies[i])) {
                    state.shown = Math.max(state.shown, i + 1);
                    postedReplyRows.delete(replies[i]);
                }
            }
            for (let i = 0; i < replies.length; i++) {
                replies[i].classList.toggle(hiddenClass, i >= state.shown);
            }
            if (state) state.lastShown = replies[Math.min(state.shown, replies.length) - 1];
            if (state && state.shown < replies.length) {
                updateBranchButton(state, replies);
                usedButtons.add(state.button);
                ordered.push(...replies.slice(0, state.shown), state.button, ...replies.slice(state.shown));
            } else {
                ordered.push(...replies);
            }
        }
        const paginator = list.querySelector(':scope > .clear_fix > .vkify-paginator:not(.vkify-paginator-at-top)')?.parentElement;
        const last = nodes.filter(node => node.matches(rowSelector) || node.matches(moreSelector)).at(-1);
        const focused = list.contains(document.activeElement) ? document.activeElement : null;
        let next = paginator || last?.nextSibling || null;
        for (let i = ordered.length - 1; i >= 0; i--) {
            const row = ordered[i];
            if (row.parentNode !== list || row.nextSibling !== next) list.insertBefore(row, next);
            next = row;
        }
        for (const node of nodes) {
            if (node.matches(moreSelector) && !usedButtons.has(node)) node.remove();
        }
        if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
    }

    function hashReply() {
        const id = /^#(_comment\d+)$/.exec(window.location.hash)?.[1];
        return id ? document.getElementById(id) : null;
    }

    revealReplyRow = row => {
        if (!row?.classList.contains(hiddenClass)) return false;
        const list = row.parentElement;
        if (!list?.matches(selector)) return false;
        arrange(list, row);
        return true;
    };

    vkify.onPage(() => {
        const target = hashReply();
        document.querySelectorAll(selector).forEach(list => arrange(list, target));
    });
    window.addEventListener('hashchange', () => {
        const target = hashReply();
        if (revealReplyRow(target)) target.scrollIntoView();
    });
    vkify.observeDOM(records => {
        if (highlightedReply && (!highlightedReply.trigger.isConnected || !highlightedReply.row.isConnected)) {
            clearReplyHighlight();
        }
        const lists = new Set();
        for (const record of records) {
            if (record.target.matches?.(selector)) lists.add(record.target);
            for (const node of record.addedNodes) {
                if (node.matches?.(selector)) lists.add(node);
                node.querySelectorAll?.(selector).forEach(list => lists.add(list));
            }
        }
        const target = hashReply();
        for (const list of lists) if (list.isConnected) arrange(list, target);
    });
});

function fetchReplyPreview(replyId, ownerId) {
    replyTooltipReads ??= ContentFetcher.createReadScope();
    return replyTooltipReads.read(replyId, async isCurrent => {
        const { items: [comment] = [], profiles = [] } = await window.OVKAPI.call('wall.getComment', {
            owner_id: Number(ownerId) || 1, comment_id: replyId, extended: 1,
            fields: 'screen_name,photo_50,verified'
        });
        if (!comment) throw new Error('Missing comment');
        const profile = profiles.find(item => Number(item.id) === Number(comment.from_id));
        const entry = { comment, profile };
        if (isCurrent()) {
            if (replyTooltipCache.size >= 64) replyTooltipCache.delete(replyTooltipCache.keys().next().value);
            replyTooltipCache.set(replyId, entry);
        }
        return entry;
    });
}

function replyPreviewImage(url, alt = '') {
    if (typeof url !== 'string' || !url.trim()) return null;
    try {
        const src = new URL(url, location.href);
        if (src.protocol !== 'http:' && src.protocol !== 'https:') return null;
        return ce('img', { src: src.href, alt });
    } catch {
        return null;
    }
}

function replyPreviewAttachment(attachment) {
    const type = attachment?.type;
    if (!['photo', 'video', 'audio', 'doc', 'note', 'sticker'].includes(type)) return null;
    const item = attachment[type];
    if (!item) return null;
    const id = type === 'audio' ? item.global_id : item.id;
    const prettyId = /^-?\d+$/.test(item.owner_id) && /^\d+$/.test(id) ? `${item.owner_id}_${id}` : '';
    const label = ({ photo: 'photo', video: 'video', audio: 'audio', doc: 'document', note: 'note', sticker: 'sticker' })[type];
    const title = type === 'audio' ? [item.artist, item.title].filter(Boolean).join(' — ') : item.title;
    const name = title || tr(label);
    const accessKey = ['photo', 'video', 'doc'].includes(type) && /^[a-z0-9]+$/i.test(item.access_key || '') ? `?key=${item.access_key}` : '';
    const path = type !== 'sticker' && prettyId ? `/${type}${prettyId}${accessKey}` : null;
    const row = ce(path ? 'a' : 'span', { className: `wall_tt_attachment wall_tt_${type}` });
    if (path) row.href = path;
    const thumbnail = type === 'photo' ? item.photo_130 || item.photo_604
        : type === 'video' ? item.image?.[0]?.url
        : type === 'sticker' ? item.images?.find(image => image.width === 128)?.url || item.images?.[0]?.url
        : null;
    const image = replyPreviewImage(thumbnail, name);
    if (image) row.append(image);
    if (!image) row.append(ce('span', { textContent: name }));
    return row;
}

async function findPreviewReplyParent(comment, link) {
    if ('reply_to_comment' in comment || 'reply_to_cid' in comment) {
        return Number(comment.reply_to_comment ?? comment.reply_to_cid);
    }
    const id = Number(comment.id);
    const row = Number.isSafeInteger(id) && document.getElementById(`_comment${id}`);
    if (row?.matches('.comment[data-comment-id]')) return Number(row.dataset.replyParent || 0);

    // Older wall.getComment responses omit the relationship. Only look up wall
    // previews and cap the scan, since OpenVK has no lookup by branch.
    const match = /^\/(?:wall|post)(-?\d+)_(\d+)$/.exec(link.pathname);
    if (!match || !Number.isSafeInteger(id)) return 0;
    replyTooltipReads ??= ContentFetcher.createReadScope();
    for (let offset = 0; offset < 300; offset += 100) {
        const { items = [], count } = await replyTooltipReads.read(
            `parents:${match[1]}_${match[2]}:${offset}`,
            () => window.OVKAPI.call('wall.getComments', {
                owner_id: Number(match[1]), post_id: Number(match[2]),
                count: 100, offset, need_likes: 0, sort: 'desc'
            })
        );
        const found = items.find(item => Number(item.id) === id);
        if (found) return Number(found.reply_to_comment ?? found.reply_to_cid ?? 0);
        if (items.length < 100 || offset + items.length >= count) break;
    }
    return 0;
}

function addPreviewReplyParent(preview, parentId, trigger, tip, visited) {
    if (!Number.isSafeInteger(parentId) || parentId <= 0 || visited.has(parentId)) return;
    const href = new URL(trigger.href);
    href.hash = `_comment${parentId}`;
    const marker = ce('a', { className: 'reply_to wall_tt_reply_to', href: href.href, textContent: tr('in_reply') });
    marker.dataset.replyToOwnerId = trigger.dataset.replyToOwnerId ?? '';
    const showParent = event => window.wall.postTooltip(marker, parentId, { reply: 1, visited }, {
        parentTooltip: tip, dir: 'auto', showdt: event.type === 'focus' ? 0 : undefined,
    });
    marker.addEventListener('mouseenter', showParent);
    marker.addEventListener('focus', showParent);
    (preview.querySelector('.page_verified') || preview.querySelector('.wall_tt_author')).after(marker);
    tooltips.rePositionTT(tip);
}

function buildReplyTooltipContent(comment, profile, href) {
    const authorId = Number(comment.from_id);
    const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || '…';
    const domain = /^[\w.]+$/.test(profile?.screen_name || '') ? profile.screen_name : `id${authorId}`;
    const preview = ce('div', { className: 'wall_tt_preview' });
    const avatar = ce('img', { alt: '', src: vkify.getAvatarUrl(profile?.photo_50, {
        group: authorId < 0, deactivated: profile?.deactivated
    }) });
    const avatarLink = ce('a', { className: 'wall_tt_avatar', href: `/${domain}` });
    avatarLink.append(avatar);
    const body = ce('div', { className: 'wall_tt_body' });
    body.append(ce('a', { className: 'wall_tt_author', href: `/${domain}`, textContent: name }));
    if (profile?.verified) body.append(ce('a', { className: 'page_verified', href: '/verify', 'aria-label': tr('verified') }));
    if (comment.text) {
        const text = ce('div', { className: 'wall_tt_text' });
        text.append(vkify.renderMentions(unclean(comment.text)));
        body.append(text);
    }
    const attachments = (comment.attachments || []).map(replyPreviewAttachment).filter(Boolean);
    if (attachments.length) {
        const list = ce('div', { className: 'wall_tt_attachments' });
        list.append(...attachments);
        body.append(list);
    }
    if (comment.date) body.append(ce('a', {
        className: 'wall_tt_date', href, textContent: vkify.getDateText(comment.date)
    }));
    preview.append(avatarLink, body);
    return preview;
}

window.wall = window.wall || {};

window.wall.postTooltip = function(el, post, opts = {}, tooltipOpts = {}) {
    if (!opts.reply) return;
    const replyId = Number(/^(?:1_)?(\d+)$/.exec(String(post))?.[1]);
    if (!Number.isSafeInteger(replyId) || replyId <= 0) return;
    const localReply = findLocalReply(el, replyId, tooltipOpts.parentTooltip);
    if (localReply) {
        if (el.tt?.container) window.tooltips?.destroy(el);
        highlightLocalReply(el, localReply);
        return;
    }
    if (!window.OVKAPI || !window.showTooltip) return;
    const visited = new Set(opts.visited);
    visited.add(replyId);
    const cached = replyTooltipCache.get(replyId);
    const delay = tooltipOpts.showdt ?? (cached ? 0 : 100);
    if (el.tt?.container && (el.showing || el.tt.shown)) {
        return window.showTooltip(el, { showdt: delay });
    }

    const content = cached
        ? buildReplyTooltipContent(cached.comment, cached.profile, el.href)
        : ce('div', { className: 'wall_tt_status wall_tt_loading', role: 'status', 'aria-label': tr('loading') });
    if (!cached) {
        if (window.LoaderUtils) window.LoaderUtils.show(content, { size: 'small' });
        else content.textContent = tr('loading');
    }
    return window.showTooltip(el, {
        className: 'wall_tt', appendEl: document.body, maxWidth: 380,
        checkLeft: true, hasover: true, showdt: delay, hidedt: 280, showsp: 100,
        shift: [27, 6, 6],
        ...tooltipOpts, content,
        onHide(tip) {
            if (highlightedReply && tip.container.contains(highlightedReply.trigger)) clearReplyHighlight();
        },
        async onShowStart(tip) {
            let entry, preview;
            try {
                entry = cached || replyTooltipCache.get(replyId) ||
                    await fetchReplyPreview(replyId, el.dataset.replyToOwnerId);
                if (el.tt !== tip || !el.isConnected || !tip.shown) return;
                preview = cached ? content : buildReplyTooltipContent(entry.comment, entry.profile, el.href);
                if (!cached) tip.setContent(preview);
            } catch {
                if (el.tt === tip && el.isConnected) {
                    tip.setContent(ce('div', { className: 'wall_tt_status', textContent: tr('error') }));
                }
                return;
            }
            try {
                entry.parentId ??= await findPreviewReplyParent(entry.comment, new URL(el.href));
                if (el.tt === tip && tip.shown && tip.container.contains(preview)) {
                    addPreviewReplyParent(preview, entry.parentId, el, tip, visited);
                }
            } catch {
                // A missing relationship must not prevent reading the preview.
            }
        }
    });
};

u(document).on('focusin', '.comment .reply_to', function () {
    const id = /#_comment(\d+)$/.exec(this.hash)?.[1];
    if (id) window.wall.postTooltip(this, id, { reply: 1 }, { showdt: 0 });
});

window.wall.showReply = function(el, post, _current, event) {
    if (event && checkEvent(event)) return true;
    const list = el.closest('[data-reply-tree]');
    if (!list) return true;
    const id = String(post).replace(/^1_/, '');
    const row = Array.from(list.children).find(row => row.dataset.commentId === id);
    if (!row) return true;
    revealReplyRow?.(row);
    if (!list.closest('.ovk-msg-all, .ovk-photo-view-dimmer, .post_popup_modal')) return true;
    row.scrollIntoView({ block: 'nearest' });
    return false;
};

u(document).on('click', '.post.reply', function(e) {
    if (!e.target.closest('[data-comment-reply]')) {
        const selection = window.getSelection();
        if (this.contains(selection?.anchorNode) && vkify.getSelectionText()) return;
        if (e.target.closest('a[href], .ui_actions_menu_wrap, .reply_action, .post_like, .post_edit, .edit_menu, [contenteditable], input, textarea, button')) return;
    }

    const { ownerId, commentId, mentionName, fromGroup } = this.dataset;
    const commentSection = this.closest('#replies');
    const composerHost = commentSection
        ? commentSection.parentElement.querySelector(':scope > #standaloneCommentBox')
        : this.closest('.post-menu-s')?.querySelector(':scope > .commentsTextFieldWrap');
    const composer = composerHost?.querySelector('.model_content_textarea');
    const field = composer?.querySelector('textarea[name="text"]');
    const replyTo = composer?.querySelector('[name="reply_to_comment"]');
    if (!ownerId || !commentId || !field || !replyTo) return;

    const authorName = (mentionName || '').replace(/[^\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{Mn} 0-9.\-`'@]/gu, '').trim() || 'id' + ownerId;
    const mention = `[${fromGroup === 'true' ? 'club' : 'id'}${ownerId}|${authorName}], `;
    const leadingMention = /^\[[A-Za-z0-9]+\|[^\]\r\n]+\], /u;
    field.value = mention + field.value.replace(leadingMention, '');
    replyTo.value = commentId;
    composer.classList.add('shown');

    if (field._contentEditable?.focus) field._contentEditable.focus();
    else field.focus();

    const marker = composer.querySelector('.post-replyto');
    if (!marker) return;
    const label = document.createElement('span');
    label.textContent = window.tr('in_reply');
    const name = document.createElement('span');
    name.className = 'comment-reply-name mobileonly';
    name.textContent = authorName;
    label.append(' ', name);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.id = 'remove_reply_button';
    remove.setAttribute('aria-label', window.tr('cancel'));
    marker.replaceChildren(label, remove);

    remove.addEventListener('click', () => {
        marker.replaceChildren();
        replyTo.value = '';
        field.value = field.value.replace(leadingMention, '');
    });
});

function bindArchivePostPageOnce() {
    if (!vkify.bindOnce('archivePostPage', bindArchivePostPageOnce)) return;

    document.addEventListener('click', (e) => {
        const clicked = e.target instanceof Element ? e.target : e.target.parentElement;
        const archiveLink = clicked?.closest('.archive_post');
        if (!archiveLink) return;

        if (!archiveLink.hasAttribute('data-post-page')) return;

        e.preventDefault();
        e.stopPropagation();

        MessageBox(tr('warning'), tr('question_confirm'), [tr('yes'), tr('no')], [
            async () => {
                const baseHref = archiveLink.getAttribute('href');
                const ajaxUrl = baseHref + (baseHref.includes('?') ? '&' : '?') + 'ajax=1';

                try {
                    const response = await ky.get(ajaxUrl);
                    const json = await response.json();

                    if (!json.success) {
                        if (json.flash && json.flash.message) {
                            fastError(json.flash.message);
                        }
                        return;
                    }

                    const wallMatch = baseHref.match(/^\/wall(-?\d+)_\d+\/archive/);
                    const wall = wallMatch ? wallMatch[1] : null;
                    if (!wall) {
                        location.assign(baseHref);
                        return;
                    }

                    const isArchived = Boolean(json.archived);
                    const redirectUrl = isArchived
                        ? `/wall${wall}?type=archive`
                        : (Number(wall) < 0 ? `/club${Math.abs(Number(wall))}` : `/id${wall}`);

                    window.router.route(redirectUrl);
                } catch (err) {
                    console.error('Archive request failed:', err);
                    fastError(err.message);
                }
            },
            Function.noop
        ]);
    }, true);
}

bindArchivePostPageOnce();

let vkifyMobileComposerOpen = false;

function isMobileTeaserComposerEl(writeEl) {
    if (!writeEl || writeEl.closest('.ovk-msg-all')) return false;
    if (document.body.classList.contains('body_im')) return false;
    if (writeEl.querySelector('.messenger-app--input---messagebox')) return false;
    const form = writeEl.querySelector('form');
    if (!form || !form.querySelector('textarea[name="text"]')) return false;
    if (form.querySelector('.wall-comment-cancel')) return false;
    if (!writeEl.querySelector('.post-attach-menu')) return false;
    return true;
}

function findMobilePostComposer(target) {
    const writeEl = target?.closest?.('#write');
    if (!isMobileTeaserComposerEl(writeEl)) return null;
    return { writeEl, form: writeEl.querySelector('form') };
}

function openMobilePostComposer(writeEl, form) {
    if (vkifyMobileComposerOpen || typeof CMessageBox !== 'function') return;
    vkifyMobileComposerOpen = true;

    const anchor = document.createComment('vkify-mobile-composer');
    writeEl.parentNode.insertBefore(anchor, writeEl);

    let restored = false;
    let onSubmitForPublish = null;
    const restore = () => {
        if (restored) return;
        restored = true;
        vkifyMobileComposerOpen = false;
        if (onSubmitForPublish) {
            form.removeEventListener('submit', onSubmitForPublish);
            onSubmitForPublish = null;
        }
        const ta = writeEl.querySelector('textarea[name="text"]');
        if (ta) {
            ta.removeAttribute('data-no-autosize');
            window.vkifyTextareaAutosize?.apply?.(ta);
        }
        writeEl.classList.remove('shown', 'expanded-textarea');
        if (anchor.parentNode) {
            anchor.parentNode.insertBefore(writeEl, anchor);
            anchor.remove();
        } else {
            writeEl.remove();
        }
    };

    const publish = () => {
        const submitBtn = form.querySelector('input[type="submit"]');
        if (submitBtn && !submitBtn.disabled) submitBtn.click();
    };

    const modal = new CMessageBox({
        title: tr('write'),
        close_on_buttons: false,
        unique_name: 'post_composer_modal',
        body: '<div id="_new_post_modal"></div>',
        buttons: [tr('publish'), tr('cancel')],
        callbacks: [publish, () => modal.close()],
    });
    const modalNode = modal.getNode();
    const holder = modalNode.find('#_new_post_modal').nodes[0];
    if (!modalNode.length || !holder) {
        vkifyMobileComposerOpen = false;
        anchor.remove();
        return;
    }
    modalNode.addClass('ovk-msg-fullscreen');
    holder.appendChild(writeEl);
    writeEl.classList.add('shown', 'expanded-textarea');

    const ta = writeEl.querySelector('textarea[name="text"]');
    if (ta) {
        ta.setAttribute('data-no-autosize', '');
        ta.style.height = '';
        setTimeout(() => ta.focus({ preventScroll: true }), 250);
    }
    requestAnimationFrame(() => window.vkifyUpdateComposerMediaGrid?.(modalNode.nodes[0]));

    const origExit = modal.__exitDialog.bind(modal);
    modal.__exitDialog = (...args) => {
        restore();
        origExit(...args);
    };

    // ajax_posting locates .scroll_container via e.target.parentNode.parentNode.parentNode,
    // so the composer must be back in the page before the submit bubbles to the router handler
    onSubmitForPublish = () => modal.close();
    form.addEventListener('submit', onSubmitForPublish);
}

function bindMobilePostComposerOnce() {
    if (!vkify.bindOnce('mobilePostComposer', bindMobilePostComposerOnce)) return;

    const isMobileView = () => (typeof window.isMobile === 'function'
        ? window.isMobile()
        : window.matchMedia('(max-width: 768px)').matches);

    const tryOpen = (e, stop) => {
        if (!isMobileView() || vkifyMobileComposerOpen) return;
        const hit = findMobilePostComposer(e.target);
        if (!hit) return;
        if (stop) {
            e.preventDefault();
            e.stopPropagation();
        }
        openMobilePostComposer(hit.writeEl, hit.form);
    };

    document.addEventListener('pointerdown', (e) => tryOpen(e, true), true);
    document.addEventListener('mousedown', (e) => {
        if (!('PointerEvent' in window)) tryOpen(e, true);
    }, true);
    document.addEventListener('touchstart', (e) => {
        if (!('PointerEvent' in window)) tryOpen(e, true);
    }, true);
    document.addEventListener('click', (e) => tryOpen(e, true), true);
    document.addEventListener('focusin', (e) => {
        if (!isMobileView() || vkifyMobileComposerOpen) return;
        const hit = findMobilePostComposer(e.target);
        if (!hit) return;
        e.target.blur?.();
        openMobilePostComposer(hit.writeEl, hit.form);
    }, true);
}

bindMobilePostComposerOnce();

})();

(function () {
    'use strict';

    const processedDeletions = new WeakSet();
    const processedCommentDeletions = new WeakSet();
    var placeholderTimer = null;

    function showPlaceholder() {
        var placeholder = document.querySelector('.placeholder');
        if (placeholder) placeholder.classList.remove('hidden');
    }

    // ajax_posting restores .placeholder on delete-to-zero; hide it once a
    // scroll_node lands in the same .scroll_container.
    function hidePlaceholder(container) {
        var placeholder = container && container.querySelector(':scope > .placeholder');
        if (placeholder) placeholder.classList.add('hidden');
    }

    function decrementCounts(delayPlaceholder) {
        var tabCount = document.querySelector('.ui_tab_sel .ui_tab_count');
        var headerCount = document.querySelector('.page_block_header .page_block_header_count');

        var hitZero = false;

        function dec(el) {
            if (!el) return;
            var val = parseInt(el.textContent.trim(), 10);
            if (Number.isNaN(val)) return;
            var next = val - 1;
            if (next <= 0) {
                el.textContent = '';
                hitZero = true;
            } else {
                el.textContent = String(next);
            }
        }

        dec(tabCount);
        dec(headerCount);

        if (hitZero) {
            if (delayPlaceholder) {
                // Delete animation: 4s "post deleted" display + 300ms slideUp
                clearTimeout(placeholderTimer);
                placeholderTimer = setTimeout(showPlaceholder, 4500);
            } else {
                showPlaceholder();
            }
        }
    }

    // Archive — al_wall.js dispatches archive:changed after slideUp+remove completes.
    window.addEventListener('archive:changed', function () {
        decrementCounts(false);
    });

    // Delete — al_wall.js replaces the post with .post-deleted (old markup keeps data-*
    // on the parent; new markup uses an entirely new .post.post-divider). We use a WeakSet
    // keyed by the .post-deleted node so each physical deletion only decrements once.
    vkify.bindOnce('postDeleteObserver', function () {
        var observer = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                var added = mutations[i].addedNodes;
                for (var j = 0; j < added.length; j++) {
                    var node = added[j];
                    if (node.nodeType !== 1) continue;
                    if (node.classList.contains('scroll_node')) {
                        hidePlaceholder(node.parentElement);
                        continue;
                    }

                    var marker = node.classList.contains('post-deleted') ? node : node.querySelector('.post-deleted');
                    if (marker) {
                        // ajax_delete swaps the whole node for a bare .post.post-divider,
                        // dropping page_block; restore it when the replaced node had it.
                        var removedNodes = mutations[i].removedNodes;
                        var removedComment = false;
                        for (var k = 0; k < removedNodes.length; k++) {
                            var removedNode = removedNodes[k];
                            if (removedNode.nodeType !== 1) continue;
                            if (removedNode.classList.contains('page_block')) {
                                node.classList.add('page_block');
                            }
                            if (removedNode.classList.contains('comment')) {
                                removedComment = true;
                            }
                        }

                        if (removedComment && !processedCommentDeletions.has(marker)) {
                            processedCommentDeletions.add(marker);
                            vkify.bumpReplyCounter?.(mutations[i].target, -1);
                        }

                        var collapseEl = marker.parentElement && marker.parentElement.classList.contains('post') ? marker.parentElement : marker;
                        setTimeout(function () {
                            $(collapseEl).slideUp(300);
                        }, 4500);
                    }

                    if (!node.classList.contains('post-deleted')) continue;
                    if (processedDeletions.has(node)) continue;

                    processedDeletions.add(node);
                    decrementCounts(true);
                }
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });
    });
})();
