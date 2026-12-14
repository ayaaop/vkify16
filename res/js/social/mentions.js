(function () {
    'use strict';

    vkify.renderMentions = function (value) {
        const text = String(value ?? '');
        const content = document.createDocumentFragment();
        let start = 0;
        for (const match of text.matchAll(/\[((?:id|club|public|event)[1-9]\d*)\|([^\[\]\r\n]+)\]/g)) {
            content.append(text.slice(start, match.index));
            const link = document.createElement('a');
            link.href = `/${match[1]}`;
            link.textContent = match[2];
            content.append(link);
            start = match.index + match[0].length;
        }
        content.append(text.slice(start));
        return content;
    };

    vkify.once('mentionCards', () => {
        const mentions = '.wall_post_text a, .reply_text a, .note_text a, .wall_tt_text a, .post_author .explain a.mention';
        const reads = ContentFetcher.createReadScope();
        const cache = new Map();
        let press, touchCard, suppressClick;
        let touchInput = false;

        function getScreenName(link) {
            // OpenVK's formatted mentions are bare links; ordinary rich-text URLs carry rel/target.
            if (link.matches('[rel], [target]') || link.origin !== location.origin) return;
            return /^\/([a-z\d]+)$/i.exec(link.getAttribute('href'))?.[1];
        }

        function loadMention(screenName) {
            const cached = cache.get(screenName);
            if (cached?.expires > Date.now()) return cached.profile;
            return reads.read(screenName, async isCurrent => {
                const direct = /^(id|club|public|event)([1-9]\d*)$/.exec(screenName);
                const target = direct ? {
                    type: direct[1] === 'id' ? 'user' : 'group',
                    object_id: Number(direct[2])
                } : await window.OVKAPI.call('utils.resolveScreenName', { screen_name: screenName });
                const id = target?.object_id;
                const user = target?.type === 'user';
                if (!Number.isSafeInteger(id) || id < 1 || (!user && target.type !== 'group')) return;
                const profiles = user
                    ? await window.OVKAPI.call('users.get', {
                        user_ids: id,
                        fields: 'photo_100,online,verified,status,friend_status,can_send_friend_request,can_write_private_message,blacklisted,blacklisted_by_me'
                    })
                    : await window.OVKAPI.call('groups.getById', { group_ids: id, fields: 'verified,members_count' });
                const profile = profiles?.[0];
                if (profile?.id !== id || profile.type === 'undefined') return;
                const name = user ? [profile.first_name, profile.last_name].filter(Boolean).join(' ') : profile.name;
                if (!name) return;
                const canView = (!profile.is_closed || profile.can_access_closed) && !profile.deactivated;
                const viewerId = Number(window.openvk?.current_id);
                let canWrite = false;
                if (viewerId > 0 && !profile.deactivated) {
                    if (user) {
                        canWrite = id !== viewerId && [true, 1].includes(profile.can_write_private_message);
                    } else {
                        // groups.getById's can_message does not check whether DMs are enabled.
                        const permission = await ContentFetcher.fetchPageContent(
                            `/club${id}`, 'head meta[name="vkify-message-peer"]', { ajaxQuery: false, throwOnError: false }
                        );
                        canWrite = permission?.content === String(-id);
                    }
                }
                const data = {
                    ...profile, name, user, canWrite,
                    online: canView && profile.online,
                    extra: user ? (canView ? profile.status : null)
                        : ((!profile.is_closed || profile.is_member) && Number.isSafeInteger(profile.members_count)
                            ? tr('followers', profile.members_count) : null)
                };
                if (isCurrent()) {
                    if (cache.size >= 64) cache.delete(cache.keys().next().value);
                    cache.set(screenName, { profile: data, expires: Date.now() + 30000 });
                }
                return data;
            });
        }

        function buildActions(profile) {
            const viewerId = Number(window.openvk?.current_id);
            if (!(viewerId > 0) || profile.deactivated || (profile.user && viewerId === profile.id)) return;
            const actions = ce('div', { className: 'mention_tt_actions' });

            if (profile.user) {
                const friendStatus = profile.friend_status;
                const blocked = Boolean(profile.blacklisted || profile.blacklisted_by_me);
                const canView = !profile.is_closed || Boolean(profile.can_access_closed);
                const subscribeOnly = canView && !blocked && !profile.can_send_friend_request;
                const canAdd = !blocked && (friendStatus === 0 || friendStatus === 2);
                const canCancel = friendStatus === 1;
                const hash = vkify.getCsrf();
                if (hash && (canAdd || canCancel)) {
                    const form = ce('form', { action: '/setSub/user', method: 'post' });
                    for (const [name, value] of Object.entries({ id: profile.id, hash, act: canCancel ? 'rem' : 'add' })) {
                        form.append(ce('input', { type: 'hidden', name, value }));
                    }
                    form.append(ce('button', {
                        type: 'submit',
                        className: 'button mention_tt_subscr' + (canCancel ? ' button_gray secondary' : ''),
                        textContent: tr(
                            canCancel
                                ? (subscribeOnly ? 'unsubscribe' : 'friends_reject')
                                : friendStatus === 2
                                    ? 'friends_accept'
                                    : (subscribeOnly ? 'subscribe' : 'friends_add')
                        )
                    }));
                    actions.append(form);
                }
            } else if (profile.type === 'group' && !profile.is_closed && [0, 1].includes(profile.is_member)) {
                let member = Boolean(profile.is_member);
                const label = () => tr(member ? 'leave_community' : 'join_community');
                const button = ce('button', { type: 'button', className: 'button mention_tt_subscr', textContent: label() });
                let error = null;
                button.classList.toggle('button_gray', member);
                button.addEventListener('click', async () => {
                    button.disabled = true;
                    if (error) {
                        error.remove();
                        error = null;
                    }
                    try {
                        const result = await window.OVKAPI.call(member ? 'groups.leave' : 'groups.join', { group_id: profile.id });
                        if (result !== 1) throw new Error('Unexpected membership response');
                        cache.clear();
                        reads.clear();
                        member = !member;
                        button.textContent = label();
                        button.classList.toggle('button_gray', member);
                    } catch {
                        error = ce('span', { className: 'mention_tt_extra', role: 'status', textContent: tr('error') });
                        actions.append(error);
                    } finally {
                        button.disabled = false;
                    }
                });
                actions.append(button);
            }
            if (profile.canWrite) {
                const peerId = profile.user ? profile.id : -profile.id;
                const link = ce('a', {
                    className: 'button mention_tt_write', href: `/im?sel=${peerId}`, textContent: tr('send_message')
                });
                link.addEventListener('click', event => {
                    if (checkEvent(event) || typeof window.showUserDialog !== 'function') return;
                    tooltips.getContaining(link)?.hide({ fasthide: true });
                    window.showUserDialog(event, peerId).catch(() => location.assign(link.href));
                });
                actions.append(link);
            }
            return actions.childElementCount ? actions : null;
        }

        function buildCard(link, profile) {
            const body = ce('div');
            const card = ce('div', { className: 'mention_tt_wrap' });
            const photo = ce('a', { className: 'mention_tt_photo', href: link.href, 'aria-label': profile.name });
            photo.append(ce('img', { className: 'avatar mention_tt_img', alt: '',
                src: vkify.getAvatarUrl(profile.photo_100, { group: !profile.user, deactivated: profile.deactivated }) }));
            const detail = ce('div', { className: 'mention_tt_data' });
            detail.append(ce('a', { className: 'mention_tt_title', href: link.href, textContent: profile.name }));
            if (profile.verified) detail.append(ce('a', {
                className: 'page_verified', href: '/verify', 'aria-label': tr('verified')
            }));
            if (!profile.user || profile.online) detail.append(ce('div', {
                className: 'mention_tt_row' + (profile.user ? ' mention_tt_online' : ''),
                textContent: tr(profile.user ? 'online' : 'group')
            }));
            if (profile.extra) detail.append(ce('div', {
                className: 'mention_tt_row mention_tt_extra', textContent: profile.extra
            }));
            card.append(photo, detail);
            body.append(card);
            const actions = buildActions(profile);
            if (actions) body.append(actions);
            return body;
        }

        function mentionOver(event) {
            const link = event.target.closest?.('a[href]');
            if (touchInput || event.sourceCapabilities?.firesTouchEvents
                || !link?.matches(mentions) || link.contains(event.relatedTarget)) return;
            showMention(link, event.type === 'focusin' ? 0 : 500);
        }

        function showMention(link, delay, pinned = false) {
            if (!window.OVKAPI || !window.showTooltip) return;
            const screenName = getScreenName(link);
            if (!screenName) return;
            if (link.tt?.opts?.className === 'mention_tt' && Boolean(link.tt.opts.nohide) !== pinned) link.tt.destroy();
            if (link.showing) return link.tt;
            if (link.tt?.shown) return link.tt.show();
            const loading = ce('div', { className: 'mention_tt_loading', role: 'status', 'aria-label': tr('loading') });
            if (window.LoaderUtils) window.LoaderUtils.show(loading, { size: 'small' });
            else loading.textContent = tr('loading');
            return showTooltip(link, {
                className: 'mention_tt', appendEl: document.body, hasover: true, checkLeft: true, reverseOffset: 112,
                shift: [52, 7, 7], showdt: delay, hidedt: 500, slide: 15,
                nohide: pinned, nohideover: pinned,
                parentTooltip: tooltips.getContaining(link), content: loading,
                async onShowStart(tip) {
                    let profile;
                    try { profile = await loadMention(screenName); } catch { /* Keep the original link usable. */ }
                    if (!link.isConnected || link.tt !== tip || !tip.shown) return;
                    if (!profile || getScreenName(link) !== screenName) return tip.destroy();
                    const card = buildCard(link, profile);
                    tip.container.classList.toggle('mention_has_actions', Boolean(card.querySelector('.mention_tt_actions')));
                    card.addEventListener('focusout', event => {
                        if (!card.contains(event.relatedTarget) && event.relatedTarget !== link) tip.hide();
                    });
                    tip.setContent(card);
                }
            });
        }

        function cancelPress() {
            clearTimeout(press?.timer);
            press = null;
        }

        document.addEventListener('pointerdown', event => {
            touchInput = event.pointerType === 'touch';
            cancelPress();
            suppressClick = null;
            if (touchCard && !touchCard.container.contains(event.target)) {
                if (touchCard.el.tt === touchCard) touchCard.destroy();
                touchCard = null;
            }
            if (!touchInput || !event.isPrimary || event.defaultPrevented || !window.OVKAPI || !window.showTooltip) return;
            const link = event.target.closest?.('a[href]');
            if (!link?.matches(mentions) || !getScreenName(link)) return;
            press = {
                link, id: event.pointerId, x: event.clientX, y: event.clientY,
                timer: setTimeout(() => {
                    if (!link.isConnected) return cancelPress();
                    touchCard = showMention(link, 0, true);
                    if (touchCard) suppressClick = link;
                    cancelPress();
                }, 500)
            };
        }, true);
        document.addEventListener('pointermove', event => {
            if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) {
                cancelPress();
            }
        }, { passive: true, capture: true });
        for (const type of ['pointerup', 'pointercancel']) {
            document.addEventListener(type, event => {
                if (press?.id === event.pointerId) cancelPress();
            }, true);
        }
        document.addEventListener('pointerover', event => {
            if (event.pointerType === 'mouse') touchInput = false;
        }, true);
        document.addEventListener('contextmenu', event => {
            if (touchInput && (press?.link.contains(event.target) || suppressClick?.contains(event.target))) {
                event.preventDefault();
            }
        }, true);
        document.addEventListener('click', event => {
            if (!suppressClick?.contains(event.target) || event.detail === 0) return;
            suppressClick = null;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);

        document.addEventListener('mouseover', mentionOver);
        document.addEventListener('focusin', mentionOver);
        document.addEventListener('focusout', event => {
            const link = event.target;
            const tip = link.tt;
            if (tip?.opts?.className === 'mention_tt' && !tip.opts.nohide && !link.matches(':hover')
                && !tip.container.contains(event.relatedTarget)) tip.hide();
        });
        document.addEventListener('keydown', event => {
            touchInput = false;
            if (event.key !== 'ArrowDown' || event.defaultPrevented) return;
            const tip = event.target.tt;
            if (!tip?.shown || tip.opts.className !== 'mention_tt') return;
            const action = tip.container.querySelector('.mention_tt_actions .button');
            if (!action) return;
            event.preventDefault();
            action.focus();
        });
        vkify.onPageLifecycle('beforePageLeave', () => {
            cancelPress();
            touchCard = suppressClick = null;
            reads.clear();
            cache.clear();
        });
    });
})();
