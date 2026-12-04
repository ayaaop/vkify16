vkify.once('justifiedGrid', () => {
    window.JustifiedGrid = (function () {
        const instances = new Map();
        const defaultOptions = {
            targetHeight: 175,
            maxHeight: 240,
            gap: 4,
            itemSelector: '.masonry-item',
        };

        function getAspect(item) {
            const img = item.querySelector('img');
            if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
                return Math.max(0.45, Math.min(2.6, img.naturalWidth / img.naturalHeight));
            }
            const w = Number(item.dataset.width || 0);
            const h = Number(item.dataset.height || 0);
            if (w > 0 && h > 0) return Math.max(0.45, Math.min(2.6, w / h));
            return 4 / 3;
        }

        function layout(container, options) {
            const items = Array.from(container.querySelectorAll(options.itemSelector));
            if (!items.length) return;

            const cs = getComputedStyle(container);
            const padLeft = parseFloat(cs.paddingLeft) || 0;
            const padRight = parseFloat(cs.paddingRight) || 0;
            const width = Math.floor(container.clientWidth - padLeft - padRight);
            if (width <= 0) return;

            const gap = options.gap;
            const targetH = width <= 500 ? 130 : options.targetHeight;
            let row = [];
            let rowAspect = 0;

            const flushRow = (isLast) => {
                if (!row.length) return;
                const avail = width - gap * (row.length - 1);
                let h = avail / rowAspect;
                if (isLast && h > options.maxHeight) {
                    h = Math.min(targetH, options.maxHeight);
                }
                h = Math.max(80, Math.round(h));
                let used = 0;
                row.forEach((entry, idx) => {
                    const isEnd = !isLast && idx === row.length - 1;
                    const w = isEnd ? Math.max(40, avail - used) : Math.max(40, Math.round(entry.aspect * h));
                    used += w;
                    entry.item.style.width = `${w}px`;
                    entry.item.style.height = `${h}px`;
                });
                row = [];
                rowAspect = 0;
            };

            for (const item of items) {
                const aspect = getAspect(item);
                row.push({ item, aspect });
                rowAspect += aspect;
                const estWidth = rowAspect * targetH + gap * (row.length - 1);
                if (estWidth >= width || row.length >= 5) {
                    flushRow(false);
                }
            }
            flushRow(true);
            vkify.paginator?.scheduleCheck?.();
        }

        function attachImageListeners(container, callback) {
            container.querySelectorAll('img').forEach((img) => {
                if (img.dataset.gridBound) return;
                img.dataset.gridBound = '1';
                if (!img.complete) {
                    img.addEventListener('load', callback, { once: true });
                    img.addEventListener('error', callback, { once: true });
                }
            });
        }

        function init(container, userOptions = {}) {
            if (typeof container === 'string') container = document.querySelector(container);
            if (!container) return null;

            const options = { ...defaultOptions, ...userOptions };
            const existing = instances.get(container);
            if (existing) {
                layout(container, options);
                attachImageListeners(container, () => layout(container, options));
                return existing.instance;
            }

            const doLayout = () => layout(container, options);
            requestAnimationFrame(doLayout);
            attachImageListeners(container, doLayout);

            let ro = null;
            if (typeof ResizeObserver !== 'undefined') {
                ro = new ResizeObserver(() => requestAnimationFrame(doLayout));
                ro.observe(container);
            } else {
                window.addEventListener('resize', doLayout);
            }

            const instance = {
                container,
                layout: doLayout,
                refresh() {
                    attachImageListeners(container, doLayout);
                    doLayout();
                },
                destroy() {
                    ro?.disconnect();
                    window.removeEventListener('resize', doLayout);
                    instances.delete(container);
                }
            };
            instances.set(container, { instance, options });
            return instance;
        }

        function get(container) {
            return instances.get(container)?.instance || null;
        }

        function refresh(selector) {
            if (selector) {
                const container = typeof selector === 'string' ? document.querySelector(selector) : selector;
                instances.get(container)?.instance?.refresh();
            } else {
                instances.forEach((data) => data.instance.refresh());
            }
        }

        function initAll(selector = '.album-flex', options = {}) {
            return Array.from(document.querySelectorAll(selector)).map(el => init(el, options)).filter(Boolean);
        }

        return { init, get, refresh, initAll };
    })();
});

function initAlbumGrid() {
    if (document.querySelector('.album-flex')) {
        JustifiedGrid.initAll('.album-flex');
        requestAnimationFrame(() => vkify.paginator?.scheduleCheck?.());
    }
}
window.initAlbumMasonry = initAlbumGrid;

vkify.onPage(initAlbumGrid);

(function () {
'use strict';

const Hb = window.Handlebars;

const emptyStateTpl = Hb.compile(
    `<div class="content_page_error">
        <img class="icon" src="{{icon_src}}" alt="{{empty_text}}" loading="lazy"/>
        <span class="text">
            <div class="description">{{empty_text}}</div>
        </span>
    </div>`
);

const yearDelimiterTpl = Hb.compile(
    `<div class="photos_period_delimiter photos_period_delimiter_{{year}}" data-year="{{year}}">{{year}}</div>`
);

const photoElementTpl = Hb.compile(
    `<div class="album-photo masonry-item scroll_node" data-photo-id="{{id}}" data-viewer-id="{{viewer_id}}">
        <a href="{{photo_href}}">
            <img class="album-photo--image" src="{{url_small}}" alt="{{description}}" loading="lazy">
        </a>
    </div>`
);

vkify.once("initAlbumPhotosLoader", () => {
    window.initAlbumPhotosLoader = function () {
        const photosSection = ge('photos-section');
        if (!photosSection || photosSection.dataset.initialized === 'true') {
            photosSection && vkify.log('Photo loader already initialized, skipping');
            return;
        }

        photosSection.dataset.initialized = 'true';

        const ownerId = parseInt(document.querySelector('[data-owner-id]')?.dataset.ownerId);
        if (!ownerId) return;

        const CONFIG = {
            PHOTOS_PER_LOAD: 20,
            TIMEOUT_MS: 10000,
            SCROLL_MARGIN: '0px 0px 200px 0px'
        };

        const state = {
            photosLoaded: 0,
            totalPhotos: 0,
            isLoadingMore: false,
            detachAutoLoader: null,
            photosByViewerId: new Map()
        };

        const elements = {
            container: ge('photos-container'),
            loading: ge('photos-loading'),
            showMoreContainer: ge('photos-show-more-container'),
            showMoreBtn: ge('photos-show-more-btn'),
            headerCount: document.querySelector('#photos-section .page_block_header_count')
        };

        const hasMorePhotos = () => state.totalPhotos > 0 && state.photosLoaded < state.totalPhotos;

        const isSystemPhoto = (photo) => photo.system === 1 || photo.system === true;

        const createEmptyState = () => {
            const wrapper = document.createElement('div');
            wrapper.innerHTML = emptyStateTpl({
                icon_src: vkify.resourceUrl('icons/no_posts.svg'),
                empty_text: tr('is_x_photos_zero')
            });
            return wrapper.firstElementChild;
        };

        const groupPhotosByYear = (photos) => {
            const byYear = {};
            photos.forEach(photo => {
                if (isSystemPhoto(photo)) return;
                const year = new Date(photo.date * 1000).getFullYear();
                if (!byYear[year]) byYear[year] = [];
                byYear[year].push({
                    id: `${photo.owner_id}_${photo.id}`,
                    viewer_id: `${photo.owner_id}_${photo.id}${photo.access_key ? '_' + photo.access_key : ''}`,
                    photo_href: `/photo${photo.owner_id}_${photo.id}${photo.access_key ? '?key=' + encodeURIComponent(photo.access_key) : ''}`,
                    api_item: photo,
                    url_small: photo.src_big || photo.src,
                    url_large: photo.src_xbig || photo.src_big || photo.src,
                    description: photo.text || '',
                    date: photo.date
                });
            });
            Object.values(byYear).forEach(arr => arr.sort((a, b) => b.date - a.date));
            return byYear;
        };

        const createYearSection = (year) => {
            const periodDiv = document.createElement('div');
            periodDiv.className = 'photo_period page_padding';
            periodDiv.dataset.year = year;

            const delimiterWrap = document.createElement('div');
            delimiterWrap.innerHTML = yearDelimiterTpl({ year });
            const delimiter = delimiterWrap.firstElementChild;

            const container = document.createElement('div');
            container.className = 'scroll_container album-flex';
            container.id = `photos-year-${year}`;

            periodDiv.append(delimiter, container);
            return { periodDiv, container };
        };

        const createPhotoElement = (photo) => {
            const wrap = document.createElement('div');
            wrap.innerHTML = photoElementTpl(photo);
            return wrap.firstElementChild;
        };

        const insertYearSection = (periodDiv, year) => {
            const existingPeriods = Array.from(elements.container.querySelectorAll('.photo_period'));
            const inserted = existingPeriods.some((period, i) => {
                if (year > parseInt(period.dataset.year)) {
                    elements.container.insertBefore(periodDiv, period);
                    return true;
                }
                return false;
            });
            if (!inserted) elements.container.appendChild(periodDiv);
        };

        const renderPhotos = (photosByYear) => {
            Object.entries(photosByYear).forEach(([year, photos]) => {
                let yearContainer = ge(`photos-year-${year}`);
                if (!yearContainer) {
                    const { periodDiv, container } = createYearSection(year);
                    insertYearSection(periodDiv, parseInt(year));
                    yearContainer = container;
                }
                photos.forEach(photo => {
                    state.photosByViewerId.set(photo.viewer_id, photo.api_item);
                    yearContainer.appendChild(createPhotoElement(photo));
                });
            });
        };

        const updateHeaderCount = (count) => {
            if (elements.headerCount) {
                elements.headerCount.textContent = count;
                elements.headerCount.style.display = 'inline';
            }
        };

        const showEmptyState = () => {
            elements.loading.style.display = 'none';
            elements.container.innerHTML = '';
            elements.container.appendChild(createEmptyState());
            photosSection.style.display = 'block';
        };

        const showError = (message) => {
            elements.loading.innerHTML = message;
            photosSection.style.display = 'block';
        };

        const initMasonry = () => {
            window.initAlbumMasonry?.();
        };

        const fetchPhotos = async (offset) => {
            try {
                return await window.OVKAPI.call('photos.getAll', {
                    owner_id: ownerId,
                    photo_sizes: 1,
                    count: CONFIG.PHOTOS_PER_LOAD,
                    offset: offset
                });
            } catch (apiError) {
                console.error('OVKAPI failed:', apiError);
                return null;
            }
        };

        const loadPhotos = async (offset = 0) => {
            vkify.log('Loading photos with offset:', offset);

            const photos = await fetchPhotos(offset);
            if (!photos) return;

            if (offset === 0) {
                state.totalPhotos = photos.count;
                elements.loading.style.display = 'none';

                if (state.totalPhotos === 0 || !photos.items?.length) {
                    showEmptyState();
                    return;
                }

                elements.container.innerHTML = '';
                state.photosLoaded = 0;
                state.photosByViewerId.clear();
                photosSection.style.display = 'block';
                updateHeaderCount(state.totalPhotos);
            }

            if (photos.items?.length > 0) {
                const photosByYear = groupPhotosByYear(photos.items);
                renderPhotos(photosByYear);
                state.photosLoaded += photos.items.length;
                initMasonry();
            }

            updateShowMoreVisibility();
        };

        const handleLoadMore = async (button = null) => {
            if (state.isLoadingMore || !hasMorePhotos()) {
                updateShowMoreVisibility();
                return;
            }

            state.isLoadingMore = true;
            const runLoad = () => loadPhotos(state.photosLoaded);

            if (elements.showMoreContainer) {
                elements.showMoreContainer.style.display = 'block';
            }

            try {
                if (button) {
                    button.disabled = true;
                    await LoaderUtils.withAsyncButton(button, runLoad);
                } else {
                    await runLoad();
                }
            } catch (error) {
                console.error('Error loading more photos:', error);
            } finally {
                if (button) button.disabled = false;
                state.isLoadingMore = false;
                updateShowMoreVisibility();
            }
        };

        const createIntersectionObserver = () => {
            let wasIntersecting = false;
            let readyToTrigger = true;

            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        if (readyToTrigger && !state.isLoadingMore) {
                            readyToTrigger = false;
                            handleLoadMore(elements.showMoreBtn);
                        }
                        wasIntersecting = true;
                    } else if (wasIntersecting) {
                        readyToTrigger = true;
                        wasIntersecting = false;
                    }
                });
            }, { root: null, rootMargin: CONFIG.SCROLL_MARGIN, threshold: 0 });

            observer.observe(elements.showMoreContainer);
            return () => observer.disconnect();
        };

        const createScrollFallback = () => {
            let wasVisible = false;
            let readyToTrigger = true;

            const onScroll = () => {
                const rect = elements.showMoreContainer.getBoundingClientRect();
                const isVisible = rect.top <= window.innerHeight + 200 && rect.bottom >= 0;

                if (isVisible) {
                    if (readyToTrigger && !state.isLoadingMore) {
                        readyToTrigger = false;
                        handleLoadMore(elements.showMoreBtn);
                    }
                    wasVisible = true;
                } else if (wasVisible) {
                    readyToTrigger = true;
                    wasVisible = false;
                }
            };

            window.addEventListener('scroll', onScroll, { passive: true });
            return () => window.removeEventListener('scroll', onScroll);
        };

        const ensureAutoLoadHook = () => {
            if (!elements.showMoreContainer || state.detachAutoLoader) return;

            state.detachAutoLoader = 'IntersectionObserver' in window
                ? createIntersectionObserver()
                : createScrollFallback();
        };

        const removeAutoLoadHook = () => {
            if (state.detachAutoLoader) {
                state.detachAutoLoader();
                state.detachAutoLoader = null;
            }
        };

        const updateShowMoreVisibility = () => {
            if (!elements.showMoreContainer) return;

            if (hasMorePhotos()) {
                elements.showMoreContainer.style.display = 'block';
                ensureAutoLoadHook();
            } else {
                elements.showMoreContainer.style.display = 'none';
                removeAutoLoadHook();
            }
        };

        const init = async () => {
            try {
                await Promise.race([
                    loadPhotos(0),
                    new Promise((_, reject) =>
                        setTimeout(() => reject(new Error('Timeout')), CONFIG.TIMEOUT_MS)
                    )
                ]);
            } catch (error) {
                console.error('Failed to load initial photos:', error);
                showError(tr('unable_to_load_queue'));
            }
        };

        elements.showMoreBtn?.addEventListener('click', () => handleLoadMore(elements.showMoreBtn));
        elements.container?.addEventListener('click', (event) => {
            const link = event.target.closest?.('.album-photo a[href^="/photo"]');
            if (!link || !elements.container.contains(link) || event.defaultPrevented
                || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
                || typeof PhotoViewer === 'undefined' || typeof PhotoViewer.openById !== 'function') return;
            const viewerId = link.closest('.album-photo')?.dataset.viewerId;
            if (!viewerId) return;
            let offset = state.photosLoaded;
            let total = state.totalPhotos;
            PhotoViewer.openById(viewerId, event, {
                type: 'custom',
                customContext: Array.from(state.photosByViewerId.values()),
                totalItemsCount: total,
                async loadNextPage() {
                    if (offset >= total) return { items: [], hasMore: false };
                    const result = await fetchPhotos(offset);
                    if (!Array.isArray(result?.items)) throw new Error('Could not load more recent photos');
                    offset += result.items.length;
                    total = result.count;
                    return {
                        items: result.items.filter(photo => !isSystemPhoto(photo)),
                        total,
                        hasMore: result.items.length > 0 && offset < total
                    };
                }
            });
        });

        init();
    };
});

vkify.bindOnce('albumUploadPicker', () => {
    document.addEventListener('click', (event) => {
        const trigger = event.target.closest?.('a[data-album-upload]');
        if (!trigger || event.defaultPrevented || checkEvent(event)) return;
        cancelEvent(event);
        event.stopImmediatePropagation();
        const album = trigger.getAttribute('data-album-upload') || '';
        const input = ce('input', {
            type: 'file',
            accept: '.jpg,.jpeg,.png,.gif,image/*',
            multiple: true,
        }, { display: 'none' });
        document.body.appendChild(input);

        const onPicked = async () => {
            const files = Array.from(input.files || []);
            re(input);
            if (!files.length) return;
            if (ge('photos_add_block')) {
                try {
                    await stManager.add(['css/media/photo_upload.css', 'js/media/photos_add.js']);
                    hide('photos_album_block');
                    show('photos_add_block');
                    window.PhotosAdd?.init?.();
                    window.PhotosAdd?.stageFiles?.(files);
                    return;
                } catch (err) {
                    vkify.warn('Inline photo upload init failed:', err);
                }
            }
            window.__vkifyPendingPhotoUpload = { album, files };
            nav.go(trigger.getAttribute('href') || `/photos/upload?album=${encodeURIComponent(album)}`);
        };
        input.addEventListener('change', onPicked, { once: true });
        input.click();
    }, true);
});

})();
