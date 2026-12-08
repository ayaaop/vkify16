// ovk-equiv: Web/static/js/al_wall.js (wall likes and repost interactions)
(function () {
'use strict';

const Hb = window.Handlebars;

const loadingTpl = Hb.compile(
    `<div class="like_tt_wrap like_tt_loading">
        <div class="pr pr_baw"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div>
    </div>`
);

const bodyTpl = Hb.compile(
    `<div class="like_tt_wrap">
        <a href="/{{final_type}}/{{id}}/likes" class="like_tt_header _title">
            {{count_label}}
        </a>
        <div class="like_tt_content">
            <div class="like_tt_hider">
                <div class="like_tt_owners _content{{#if me_hidden}} me_hidden{{/if}}">{{#each items}}<a class="like_tt_owner" title="{{first_name}} {{last_name}}" href="/id{{id}}"><img class="like_tt_image" src="{{photo_50}}" alt="{{first_name}} {{last_name}}"></a>{{/each}}</div>
            </div>
        </div>
    </div>`
);

const errorTpl = Hb.compile(
    `<div class="like_tt_wrap"><div class="like_tt_header">{{message}}</div></div>`
);

window.formatCompactCount = window.formatCompactCount || function (n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (Math.round(n / 1e5) / 10) + 'M';
    if (n >= 1e3) return (Math.round(n / 100) / 10) + 'K';
    return String(n);
};

function animateActionCount(counter, count) {
    if (!counter) return;
    const raw = Number(count);
    const next = Number.isFinite(raw) && raw > 0 ? window.formatCompactCount(raw) : '';
    if (typeof window.animateCount === 'function') {
        window.animateCount(counter, next, { str: 'auto', noWrapWidth: true });
    } else {
        counter.textContent = next;
    }
}
window.vkifyAnimateActionCount = animateActionCount;

// Make .html() on .action_count elements with a data-count attribute
// read/write the raw numeric value while formatting the visible text.
// This lets upstream code (e.g., al_wall.js' repost()) update repost
// counters without us editing OpenVK files.
(function wrapActionCountHtml() {
    if (u.prototype.__vkifyHtmlWrapped) return;
    u.prototype.__vkifyHtmlWrapped = true;
    const _origHtml = u.prototype.html;
    u.prototype.html = function (value) {
        const node = this.first();
        if (!node || !node.classList.contains('action_count') || !node.hasAttribute('data-count')) {
            return arguments.length === 0 ? _origHtml.call(this) : _origHtml.call(this, value);
        }
        if (arguments.length === 0) {
            return node.getAttribute('data-count') || '';
        }
        const raw = Number(value);
        if (Number.isNaN(raw)) return _origHtml.call(this, value);
        node.setAttribute('data-count', raw > 0 ? raw : 0);
        animateActionCount(node, raw);
        return this;
    };
})();

function normalizeRepostCounter(id) {
    const anchor = document.getElementById(`reposts${id}`);
    if (!anchor) return;

    const existing = document.getElementById(`repostsCount${id}`);
    if (existing?.classList.contains('action_count')) return;

    const count = Number(existing?.textContent || 0) || 0;
    if (existing) {
        const previous = existing.previousSibling;
        const next = existing.nextSibling;
        if (previous?.nodeType === Node.TEXT_NODE) previous.textContent = previous.textContent.replace(/\(\s*$/, '');
        if (next?.nodeType === Node.TEXT_NODE) next.textContent = next.textContent.replace(/^\s*\)/, '');
    }

    const counter = document.createElement('span');
    counter.className = 'action_count';
    counter.id = `repostsCount${id}`;
    counter.setAttribute('data-count', count);
    counter.textContent = count ? window.formatCompactCount(count) : '';

    if (existing) {
        existing.replaceWith(counter);
    } else {
        anchor.appendChild(counter);
    }
}

vkify.bindOnce('repostCounterMarkup', () => {
    if (typeof window.repost !== 'function') return;
    vkify.hook(window, 'repost', id => normalizeRepostCounter(id), 'before');
});

const _likesCache = new Map();
let likesReads;
const _likesCacheLimit = 100;
const _likesCacheTTL = 3000;
const _likesCacheSet = (key, value) => {
    if (_likesCache.size >= _likesCacheLimit) {
        const oldest = _likesCache.keys().next().value;
        _likesCache.delete(oldest);
    }
    _likesCache.set(key, value ? {
        ...value,
        _fetchedAt: Date.now(),
        _privateLikes: Boolean(window.openvk?.private_likes),
    } : value);
};

function renderOwnerNodesHtml(items) {
    return items.map(item => {
        const name = escapeHtml(`${item.first_name || ''} ${item.last_name || ''}`.trim());
        const src = escapeHtml(vkify.getAvatarUrl(item.photo_50, item));
        return `<a class="like_tt_owner" title="${name}" href="/id${item.id}"><img class="like_tt_image" src="${src}" alt="${name}"></a>`;
    }).join('');
}

function buildTooltipItems(likesList) {
    const viewerId = Number(window.openvk?.current_id) || 0;
    const rawItems = Array.isArray(likesList?.items) ? likesList.items : [];
    const viewerItem = getViewerItem(rawItems);
    const otherItems = (viewerId
        ? rawItems.filter(item => Number(item?.id) !== viewerId)
        : rawItems
    ).slice(0, 6).map(item => ({
        ...item,
        photo_50: vkify.getAvatarUrl(item.photo_50, item),
    }));
    return viewerItem
        ? [{ ...viewerItem, photo_50: vkify.getAvatarUrl(viewerItem.photo_50, viewerItem) }, ...otherItems]
        : otherItems;
}

function updateButtonLikesCount(el, count) {
    if (!el || !Number.isFinite(count) || count < 0) return;
    const prev = el.hasAttribute('data-likes') ? Number(el.getAttribute('data-likes')) : NaN;
    el.setAttribute('data-likes', count);
    let counter = el.querySelector('.action_count');
    if (!counter) {
        counter = document.createElement('span');
        counter.className = 'action_count';
        el.appendChild(counter);
    }
    if (prev !== count) {
        animateActionCount(counter, count);
    }
    if (el.dataset.type === 'comment') {
        const actions = el.closest('.reply_content')?.querySelector(':scope > .reply_actions_wrap > .reply_mobile_actions');
        const item = actions?.querySelector('.reply_likers_action');
        if (item) item.hidden = count === 0;
        if (actions?.dataset.likersOnly) actions.hidden = count === 0;
    }
}

function syncTooltipWithLikesList(el, tt, likesList) {
    if (!el || !tt || el.tt !== tt || !likesList) return;
    const count = Number.isFinite(Number(likesList.count))
        ? Number(likesList.count)
        : (parseInt(el.dataset.likes, 10) || 0);
    if (count <= 0) {
        el._vkifyAnimateLikeIn = false;
        tt.hide();
        return;
    }

    const ownersEl = tt.container?.querySelector('.like_tt_owners');
    const headerEl = tt.container?.querySelector('.like_tt_header');
    if (!ownersEl) return false;

    if (headerEl) {
        headerEl.textContent = tr('liked_by_x_people', count);
    }
    const items = buildTooltipItems(likesList);
    const nextIds = items.map(i => Number(i.id)).join(',');
    const curIds = [...ownersEl.querySelectorAll('.like_tt_owner')]
        .map(a => Number((a.getAttribute('href') || '').replace(/^\/id/, '')))
        .join(',');
    if (nextIds !== curIds) {
        ownersEl.innerHTML = renderOwnerNodesHtml(items);
    }
    const liked = isElementLiked(el);
    if (!el._vkifyAnimateLikeIn) {
        ownersEl.classList.toggle('me_hidden', Boolean(getViewerItem(items)) && !liked);
    }
    syncTooltipContentOpt(tt);
    return true;
}

async function refreshLikeFaces(btn, liked, likesCount, preloadedItems = null) {
    try {
        if (!vkify.isLoggedIn()) return;

        const scope = btn.first()?.closest('.post, .ovk-vid-details, .pv_wrapper');
        const bar = scope?.querySelector('.post_likes_faces');
        if (!bar) return;

        if (likesCount <= 0) {
            bar.hidden = true;
            return;
        }

        const type = btn.attr('data-type');
        const id = btn.attr('data-id');
        let likers = Array.isArray(preloadedItems) ? preloadedItems : [];
        if (!preloadedItems && type && id) {
            try {
                const res = await window.OVKAPI.call('likes.getList', {
                    extended: 1,
                    count: 3,
                    type: type,
                    owner_id: id.split('_')[0],
                    item_id: id.split('_')[1]
                });
                likers = res?.items || [];
            } catch (e) { }
        }

        const viewerId = window.openvk?.current_id || 0;
        const viewerAvatar = vkify.getAvatarUrl(
            document.querySelector('#userMenuAvatar')?.src
            || document.querySelector('#mobileProfileAvatar')?.src
            || ''
        );
        const faceSrcs = [];
        if (liked && !window.openvk?.private_likes && viewerAvatar) faceSrcs.push(viewerAvatar);
        for (const liker of likers) {
            if (faceSrcs.length >= 2) break;
            if (liked && liker.id == viewerId) continue;
            faceSrcs.push(vkify.getAvatarUrl(liker.photo_50, liker));
        }

        let facesToShow = faceSrcs;
        let moreCount = 0;
        if (likesCount > faceSrcs.length) {
            facesToShow = faceSrcs.slice(0, 1);
            moreCount = likesCount - 1;
        }
        const showChip = moreCount > 0 && moreCount < 100;

        const photos = bar.querySelector('.post_likes_faces_photos');
        photos.classList.toggle('has_counter', showChip);
        photos.innerHTML = facesToShow.map(src =>
            `<img src="${escapeHtml(src)}" class="avatar post_likes_face" width="24" height="24" alt="">`).join('')
            + (showChip ? `<span class="post_likes_faces_counter">+${moreCount}</span>` : '');

        const lang = window.vkifylang || {};
        bar.querySelector('.post_likes_faces_label').textContent = liked
            ? (likesCount > 1
                ? (lang.post_likes_summary_you || 'You and $1 people liked this').replace('$1', likesCount - 1)
                : (lang.post_likes_summary_only_you || 'You liked this'))
            : tr('liked_by_x_people', likesCount);
        bar.hidden = false;
    } catch (e) { }
}

function isElementLiked(el) {
    if (!el) return false;
    if (el.dataset.liked !== undefined) return el.dataset.liked === '1';
    if (el.classList.contains('my_like')) return true;
    return el.querySelector('.action_icon')?.id === 'liked';
}

function getViewerItem(items) {
    const viewerId = Number(window.openvk?.current_id) || 0;
    if (!viewerId || window.openvk?.private_likes) return null;
    const existing = Array.isArray(items)
        ? items.find(item => Number(item?.id) === viewerId)
        : null;
    if (existing) return existing;

    const photo = document.querySelector('#userMenuAvatar')?.src
        || document.querySelector('#mobileProfileAvatar')?.src
        || '';
    const fullName = (document.querySelector('.mobile-profile-name')?.textContent
        || document.querySelector('#userMenuName')?.textContent
        || '').replace(/\u00a0/g, ' ').trim();
    const spaceIdx = fullName.indexOf(' ');
    return {
        id: viewerId,
        first_name: spaceIdx > -1 ? fullName.slice(0, spaceIdx) : fullName,
        last_name: spaceIdx > -1 ? fullName.slice(spaceIdx + 1) : '',
        photo_50: photo,
    };
}

function syncTooltipContentOpt(tt) {
    const wrapped = tt?.container?.querySelector('.wrapped');
    if (wrapped && tt.opts) tt.opts.content = wrapped.innerHTML;
}

function animateViewerIn(el, tt) {
    if (!el?._vkifyAnimateLikeIn || !tt?.shown) return;
    el._vkifyAnimateLikeIn = false;
    if (!isElementLiked(el)) return;
    const ownersEl = tt.container?.querySelector('.like_tt_owners');
    if (!ownersEl) return;
    void ownersEl.offsetWidth;
    requestAnimationFrame(() => {
        ownersEl.classList.remove('me_hidden');
        syncTooltipContentOpt(tt);
    });
}

vkify.bindOnce('likeHandlers', () => {
    u(document).on('click', '.video_like_button, .post_like', async function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!vkify.requireAuth()) return false;

        const btn = u(this);
        const el = btn.first();
        if (btn.attr('data-vkify-like-pending') === '1') return false;

        const link = btn.attr('href');
        const heart = btn.find('.action_icon');
        const isLiked = heart.attr('id') === 'liked';
        const nextLiked = !isLiked;
        const isPost = btn.hasClass('post_like');
        const type = btn.attr('data-type');
        const hasLikesTooltip = (isPost || btn.hasClass('video_like_button'))
            && type !== 'audio_playlist';

        let counter = btn.find('.action_count');
        if (counter.length < 1) {
            btn.append('<span class="action_count"></span>');
            counter = btn.find('.action_count');
        }

        const currentLikes = parseInt(btn.attr('data-likes') || counter.text(), 10) || 0;
        const nextLikes = Math.max(0, currentLikes + (isLiked ? -1 : 1));

        btn.attr('data-vkify-like-pending', '1');
        heart.attr('id', nextLiked ? 'liked' : '');
        btn.attr('data-liked', nextLiked ? '1' : '0');
        btn.attr('data-likes', nextLikes);
        animateActionCount(counter.first(), nextLikes);
        if (isPost) btn.toggleClass('my_like', nextLiked);

        const cacheKey = type && btn.attr('data-id')
            ? `${type}:${btn.attr('data-id')}` : null;
        if (cacheKey) {
            const entry = _likesCache.get(cacheKey);
            const cached = entry?._privateLikes === Boolean(window.openvk?.private_likes) ? entry : null;
            const viewerItem = getViewerItem(cached?.items);
            const viewerId = Number(window.openvk?.current_id) || 0;
            if (cached) {
                const others = Array.isArray(cached.items)
                    ? cached.items.filter(item => Number(item?.id) !== viewerId)
                    : [];
                _likesCacheSet(cacheKey, {
                    ...cached,
                    count: nextLikes,
                    items: nextLiked && viewerItem ? [viewerItem, ...others] : others,
                });
            } else if (currentLikes === 0 && nextLiked && viewerItem) {
                _likesCacheSet(cacheKey, {
                    count: nextLikes,
                    items: [viewerItem],
                });
            }
        }

        if (hasLikesTooltip && el) {
            const tip = el.tt;
            if (nextLikes <= 0) {
                el._vkifyAnimateLikeIn = false;
                if (tip) tip.hide();
            } else {
                const ownersEl = tip?.container?.querySelector('.like_tt_owners');
                const headerEl = tip?.container?.querySelector('.like_tt_header');
                if (headerEl) headerEl.textContent = tr('liked_by_x_people', nextLikes);

                if (tip && ownersEl) {
                    if (tip.shown) {
                        if (!window.openvk?.private_likes) ownersEl.classList.toggle('me_hidden', !nextLiked);
                        syncTooltipContentOpt(tip);
                    } else if (nextLiked && !window.isMobile?.()) {
                        if (!window.openvk?.private_likes) ownersEl.classList.add('me_hidden');
                        syncTooltipContentOpt(tip);
                        window.vkifyLikesShow?.(el, { showdt: 0, animateMeIn: true });
                    } else {
                        if (!window.openvk?.private_likes) ownersEl.classList.toggle('me_hidden', !nextLiked);
                        syncTooltipContentOpt(tip);
                    }
                } else if (nextLiked && !window.isMobile?.()) {
                    window.vkifyLikesShow?.(el, { showdt: 0, animateMeIn: true });
                }
            }
        }

        let ok = false;
        try {
            if (type === 'audio_playlist' || type === 'note') {
                const [owner_id, item_id] = (btn.attr('data-id') || '').split('_').map(Number);
                if (Number.isInteger(owner_id) && Number.isInteger(item_id)) {
                    await window.OVKAPI.call(isLiked ? 'likes.delete' : 'likes.add', {
                        type, owner_id, item_id
                    });
                    ok = true;
                }
            } else if (link) {
                const response = window.ky
                    ? await window.ky.post(link)
                    : await fetch(link, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
                ok = response.ok && (type !== 'comment' || (await response.json())?.success === true);
            }
        } catch { }

        if (ok && !isLiked && typeof Doge !== 'undefined') Doge.show();

        if (!ok) {
            heart.attr('id', isLiked ? 'liked' : '');
            btn.attr('data-liked', isLiked ? '1' : '0');
            btn.attr('data-likes', currentLikes);
            animateActionCount(counter.first(), currentLikes);
            if (isPost) btn.toggleClass('my_like', isLiked);
            if (cacheKey) _likesCache.delete(cacheKey);
            if (hasLikesTooltip && el?.tt) {
                if (currentLikes <= 0) {
                    el.tt.hide({ fasthide: true });
                } else {
                    const ownersEl = el.tt.container?.querySelector('.like_tt_owners');
                    const headerEl = el.tt.container?.querySelector('.like_tt_header');
                    if (headerEl) headerEl.textContent = tr('liked_by_x_people', currentLikes);
                    if (ownersEl && !window.openvk?.private_likes) ownersEl.classList.toggle('me_hidden', !isLiked);
                    syncTooltipContentOpt(el.tt);
                }
            }
        }

        if (type !== 'comment') {
            btn.attr('data-vkify-like-pending', '0');
        } else if (ok) {
            updateButtonLikesCount(el, nextLikes);
        }

        let serverCount = ok ? nextLikes : currentLikes;
        let serverItems = null;
        if (ok && type && btn.attr('data-id') && type !== 'audio_playlist') {
            try {
                const rawId = btn.attr('data-id');
                const fresh = await window.OVKAPI.call('likes.getList', {
                    extended: 1,
                    count: 7,
                    type,
                    owner_id: rawId.split('_')[0],
                    item_id: rawId.split('_')[1],
                });
                if (fresh && Number.isFinite(Number(fresh.count))) {
                    serverCount = Number(fresh.count);
                    serverItems = fresh.items || [];
                    if (cacheKey) _likesCacheSet(cacheKey, fresh);
                    updateButtonLikesCount(el, serverCount);
                    if (hasLikesTooltip && el?.tt) {
                        syncTooltipWithLikesList(el, el.tt, fresh);
                    }
                }
            } catch { }
        }

        if (type === 'comment') btn.attr('data-vkify-like-pending', '0');
        refreshLikeFaces(btn, ok ? nextLiked : isLiked, serverCount, serverItems);
        return false;
    });
});

vkify.bindOnce('likesTooltip', () => {
    function renderLikesTooltip(el, tt, likesList) {
        const { id, type } = el.dataset;
        const liked = isElementLiked(el);
        const count = Number.isFinite(Number(likesList?.count))
            ? Number(likesList.count)
            : (parseInt(el.dataset.likes, 10) || 0);
        const items = buildTooltipItems(likesList);
        const viewerItem = getViewerItem(likesList?.items);
        const animateIn = Boolean(el._vkifyAnimateLikeIn && liked && viewerItem);
        const meHidden = Boolean(viewerItem) && (!liked || animateIn);

        tt.setContent(bodyTpl({
            final_type: type === 'post' ? 'wall' : type,
            id,
            count_label: tr('liked_by_x_people', count),
            items,
            me_hidden: meHidden,
        }));

        if (animateIn && tt.shown) {
            animateViewerIn(el, tt);
        }
    }

    async function loadLikes(el, tt) {
        const { id, type } = el.dataset;
        const cacheKey = `${type}:${id}`;
        const entry = _likesCache.get(cacheKey);
        const cached = entry?._privateLikes === Boolean(window.openvk?.private_likes) ? entry : null;
        if (entry && !cached) tt.setContent(loadingTpl({}));
        const cacheFresh = Boolean(cached && (Date.now() - (cached._fetchedAt || 0) < _likesCacheTTL));

        if (tt._vkifyLikesKey === cacheKey && tt.container?.querySelector('.like_tt_owners') && cacheFresh) {
            return;
        }
        tt._vkifyLikesKey = cacheKey;
        if (!vkify.isLoggedIn()) {
            tt.setContent(errorTpl({ message: tr('login_required_error') }));
            return;
        }
        if (cached) {
            if (!tt.container?.querySelector('.like_tt_owners')
                || !syncTooltipWithLikesList(el, tt, cached)) {
                renderLikesTooltip(el, tt, cached);
            }
            if (cacheFresh) return;
        }
        if (tt._vkifyFetchingKey === cacheKey) return;
        tt._vkifyFetchingKey = cacheKey;
        try {
            likesReads ??= ContentFetcher.createReadScope();
            const privateLikes = Boolean(window.openvk?.private_likes);
            const readKey = `${cacheKey}:${privateLikes}`;
            const likesList = await likesReads.read(readKey, () => window.OVKAPI.call('likes.getList', {
                extended: 1,
                count: 7,
                type,
                owner_id: id.split('_')[0],
                item_id: id.split('_')[1]
            }));
            if (Boolean(window.openvk?.private_likes) !== privateLikes) return;
            _likesCacheSet(cacheKey, likesList);
            if (el.getAttribute('data-vkify-like-pending') !== '1'
                && Number.isFinite(Number(likesList?.count))) {
                updateButtonLikesCount(el, Number(likesList.count));
            }
            if (el.tt !== tt || tt._vkifyLikesKey !== cacheKey) return;
            if (!tt.container?.querySelector('.like_tt_owners')
                || !syncTooltipWithLikesList(el, tt, likesList)) {
                renderLikesTooltip(el, tt, likesList);
            }
        } catch (e) {
            if (!cached && el.tt === tt && tt._vkifyLikesKey === cacheKey) {
                tt.setContent(errorTpl({ message: tr('error') }));
            }
        } finally {
            if (tt._vkifyFetchingKey === cacheKey) tt._vkifyFetchingKey = null;
        }
    }

    window.vkifyLikesShow = (el, extraOpts = {}) => {
        if (!el || window.isMobile?.() || !Number(el.dataset.likes)) return;
        if (extraOpts.animateMeIn) el._vkifyAnimateLikeIn = true;

        const existingTt = el.tt && el.tt.el ? el.tt : null;
        if (existingTt && el.showing && !el.hidetimer && extraOpts.showdt === undefined) {
            loadLikes(el, existingTt);
            return existingTt;
        }

        const opts = {
            dir: 'auto',
            slide: 15,
            typeClass: 'like_tt',
            shift: [11, 7, 7],
            showdt: extraOpts.showdt !== undefined ? extraOpts.showdt : 400,
            hidedt: 200,
            onShowStart: (tip) => {
                loadLikes(el, tip);
                animateViewerIn(el, tip);
            },
            onHide: (tip) => {
                tip._vkifyLikesKey = null;
                el._vkifyAnimateLikeIn = false;
            },
        };
        if (!existingTt) {
            opts.content = loadingTpl({});
        }
        const tt = window.showTooltip(el, opts);
        if (tt) {
            loadLikes(el, tt);
            if (tt.shown) tt.opts.showdt = 400;
        }
        return tt;
    };

    document.addEventListener('click', (e) => {
        if (e.defaultPrevented || checkEvent(e)) return;
        const link = e.target.closest?.('a[href]');
        if (!link) return;
        const m = (link.getAttribute('href') || '')
            .match(/^\/(wall|post|comment|photo|video|note|audio_playlist)\/(-?\d+_\d+)\/likes$/);
        if (!m) return;
        cancelEvent(e);
        LikersWindow.byTypeAndId(e, m[1], m[2]);
    }, true);
});

})();
