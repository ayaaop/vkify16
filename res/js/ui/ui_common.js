(function () {
'use strict';

function findHorizontalScroller(element) {
    let el = element;
    while (el && el !== document.body && el !== document.documentElement) {
        const style = window.getComputedStyle(el);
        if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
            return el;
        }
        el = el.parentElement;
    }
    return null;
}

function scrollActiveTabIntoView(container, tabAnchor, animate = true) {
    const scroller = findHorizontalScroller(container);
    if (!scroller || !tabAnchor) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const tabRect = tabAnchor.getBoundingClientRect();
    const scrollerStyle = window.getComputedStyle(scroller);
    const borderLeft = parseFloat(scrollerStyle.borderLeftWidth) || 0;
    const contentLeft = scrollerRect.left + borderLeft;
    const tabLeft = tabRect.left - contentLeft + scroller.scrollLeft;
    const tabRight = tabLeft + tabRect.width;
    const visibleLeft = scroller.scrollLeft;
    const visibleRight = visibleLeft + scroller.clientWidth;

    let targetScroll = scroller.scrollLeft;
    if (tabRight > visibleRight) {
        targetScroll = tabRight - scroller.clientWidth;
    } else if (tabLeft < visibleLeft) {
        targetScroll = tabLeft;
    } else {
        return;
    }

    const maxScroll = scroller.scrollWidth - scroller.clientWidth;
    scroller.scrollTo({
        left: Math.max(0, Math.min(targetScroll, maxScroll)),
        behavior: animate ? 'smooth' : 'auto'
    });
}

function moveTabSlider(container, tabAnchor, animate = true) {
    const slider = container?.querySelector('.ui_tabs_slider');
    if (!slider || !tabAnchor) return;

    if (!container._tabSliderState) {
        container._tabSliderState = {
            isAnimating: false,
            pendingTab: null,
            animationTimeout: null,
            transitionEndHandler: null
        };
    }
    const state = container._tabSliderState;

    if (!state.sliderBaseReady) {
        const activeTab = container.querySelector('.ui_tab_sel') || tabAnchor;
        slider.style.marginLeft = `${activeTab.offsetLeft}px`;
        slider.style.width = `${activeTab.offsetWidth}px`;
        slider.style.transform = 'translateX(0px)';
        state.sliderBaseReady = true;
    }

    if (state.slidingTimeout) {
        clearTimeout(state.slidingTimeout);
        state.slidingTimeout = null;
    }

    if (animate) {
        const baseLeft = parseFloat(slider.style.marginLeft) || 0;
        container.classList.add('ui_tabs_sliding');
        slider.style.width = `${tabAnchor.offsetWidth}px`;
        slider.style.transform = `translateX(${tabAnchor.offsetLeft - baseLeft}px)`;
        state.slidingTimeout = setTimeout(() => {
            container.classList.remove('ui_tabs_sliding');
            state.slidingTimeout = null;
        }, 300);
    } else {
        container.classList.remove('ui_tabs_sliding');
        slider.style.marginLeft = `${tabAnchor.offsetLeft}px`;
        slider.style.width = `${tabAnchor.offsetWidth}px`;
        slider.style.transform = 'translateX(0px)';
    }

    scrollActiveTabIntoView(container, tabAnchor, animate);
}

vkify.moveTabSlider = moveTabSlider;

function repositionInitializedTabSliders() {
    document.querySelectorAll('.ui_tabs[data-vkify-tab-slider-init="1"]').forEach(container => {
        const activeTab = container.querySelector('.ui_tab_sel');
        if (activeTab && container.getClientRects().length) {
            moveTabSlider(container, activeTab, false);
        }
    });
}

if (!vkify.tabSliderResizeBound) {
    vkify.tabSliderResizeBound = true;
    let resizeRafPending = false;
    window.addEventListener('resize', () => {
        if (resizeRafPending) return;
        resizeRafPending = true;
        requestAnimationFrame(() => {
            resizeRafPending = false;
            repositionInitializedTabSliders();
        });
    });
}

vkify.initTabSliderSafe = vkify.initTabSliderSafe || function (root = document) {
    const tabContainers = root.querySelectorAll('.ui_tabs');

    tabContainers.forEach(container => {
        if (container.dataset.vkifyTabSliderInit === '1') {
            return;
        }

        const slider = container.querySelector('.ui_tabs_slider');
        if (!slider) return;

        container.dataset.vkifyTabSliderInit = '1';

        if (!container._tabSliderState) {
            container._tabSliderState = {
                isAnimating: false,
                pendingTab: null,
                animationTimeout: null,
                transitionEndHandler: null
            };
        }

        const state = container._tabSliderState;

        function initSliderPosition() {
            const activeTab = container.querySelector('.ui_tab_sel');
            if (activeTab && container.getClientRects().length) {
                moveTabSlider(container, activeTab, false);
            }
        }

        if (container.hasAttribute('data-tab-slider-manual')) {
            initSliderPosition();
            return;
        }

        function finishTabSwitch(targetTab) {
            if (!targetTab?.isConnected) return;

            if (state.animationTimeout) {
                clearTimeout(state.animationTimeout);
                state.animationTimeout = null;
            }

            const currentActive = container.querySelector('.ui_tab_sel');
            if (currentActive) {
                currentActive.classList.remove('ui_tab_sel');
            }
            targetTab.classList.add('ui_tab_sel');

            const href = targetTab.getAttribute('href');
            let handled = false;

            if (typeof vkify.onWallTabSwitch === 'function') {
                handled = vkify.onWallTabSwitch(targetTab) === true;
            }

            if (!handled && href && !href.startsWith('#')) {
                const fullUrl = new URL(href, window.location.href).href;
                if (container.hasAttribute('data-tab-slider-follow-link')) {
                    targetTab.click();
                } else {
                    vkify.navigate(fullUrl, window.isMobile?.() ? { history: 'replace' } : null);
                }
            }

            state.isAnimating = false;
            state.pendingTab = null;
        }

        container.addEventListener('click', function (e) {
            const clickedTab = e.target.closest('.ui_tab');
            if (e.defaultPrevented || checkEvent(e) || !clickedTab || clickedTab.classList.contains('ui_tab_sel')) return;

            e.preventDefault();

            if (state.isAnimating) {
                state.pendingTab = clickedTab;
                moveTabSlider(container, clickedTab, true);
                return;
            }

            state.isAnimating = true;
            state.pendingTab = clickedTab;

            moveTabSlider(container, clickedTab, true);

            state.animationTimeout = setTimeout(() => {
                finishTabSwitch(state.pendingTab);
            }, 200);
        });

        slider.addEventListener('transitionend', function (e) {
            if (e.target === slider && state.isAnimating) {
                if (state.pendingTab) {
                    if (state.animationTimeout) {
                        clearTimeout(state.animationTimeout);
                        state.animationTimeout = null;
                    }

                    setTimeout(() => {
                        finishTabSwitch(state.pendingTab);
                    }, 50);
                }
            }
        });

        initSliderPosition();
    });
};

if (window.initTabSlider !== vkify.initTabSliderSafe) {
    window.initTabSlider = vkify.initTabSliderSafe;
}

function getTabScrollKey(el, index) {
    return el.id || `__vkify_tab_${index}`;
}

vkify.captureTabScrolls = function (container) {
    const scrolls = {};
    if (!container) return scrolls;

    container.querySelectorAll('.ui_tabs').forEach((el, i) => {
        scrolls[getTabScrollKey(el, i)] = el.scrollLeft;
    });

    return scrolls;
};

vkify.restoreTabScrolls = function (container, scrolls) {
    if (!container || !scrolls) return;

    container.querySelectorAll('.ui_tabs').forEach((el, i) => {
        const key = getTabScrollKey(el, i);
        if (key in scrolls) {
            el.scrollLeft = scrolls[key];
        }
    });
};

function isSublistVisible(sublist) {
    return !!(sublist && sublist.style.display !== 'none' && getComputedStyle(sublist).display !== 'none');
}

function getRelativeTop(el, menu) {
    if (!el || !menu) return 0;
    return el.getBoundingClientRect().top - menu.getBoundingClientRect().top;
}

const uiRightMenu = {
    initMenu(menu) {
        if (!menu || menu.classList.contains('ui_rmenu_sliding')) return;
        const scroller = menu.querySelector('._ui_rmenu_slider, .ui_rmenu_slider');
        const firstItem = menu.querySelector('.ui_rmenu_item');
        const selectedItem = menu.querySelector('.ui_rmenu_item_sel');
        const curItem = selectedItem || firstItem;
        if (!scroller || !curItem) return;

        const height = curItem.offsetHeight || 32;
        const top = selectedItem ? Math.round(getRelativeTop(curItem, menu)) : 0;
        scroller.style.height = `${height}px`;
        scroller.style.top = `${top}px`;
        scroller.style.transform = '';
        menu.classList.add('ui_rmenu_sliding');
    },

    switchMenu(el, force = false) {
        const menu = el?.closest?.('.ui_rmenu');
        if (!menu) return false;
        const curItem = menu.querySelector('.ui_rmenu_item_sel');
        if (el === curItem && !force) return false;

        uiRightMenu.initMenu(menu);

        const height = el.offsetHeight || 32;
        let top = Math.round(getRelativeTop(el, menu));
        const hidden = [];
        const shown = [];

        if (menu.classList.contains('_ui_rmenu_auto_expand')) {
            const sublists = Array.from(menu.querySelectorAll('._ui_rmenu_sublist'));
            const nextSibling = el.nextElementSibling;
            const newSublist = el.classList.contains('_ui_rmenu_subitem')
                ? el.closest('._ui_rmenu_sublist')
                : (nextSibling?.classList.contains('_ui_rmenu_sublist') ? nextSibling : null);

            sublists.forEach(sub => {
                if (isSublistVisible(sub) && sub !== newSublist) {
                    hidden.push(sub);
                    sub.style.display = 'none';
                }
            });
            if (newSublist && !isSublistVisible(newSublist)) {
                shown.push(newSublist);
                newSublist.style.display = 'block';
            }
            top = Math.round(getRelativeTop(el, menu));
            hidden.forEach(sub => { sub.style.display = 'block'; });
            shown.forEach(sub => { sub.style.display = 'none'; });
        }

        const scroller = menu.querySelector('._ui_rmenu_slider, .ui_rmenu_slider');
        if (scroller) {
            const mtop = parseInt(scroller.style.top, 10) || 0;
            scroller.style.height = `${height}px`;
            scroller.style.transform = `translateY(${top - mtop}px)`;
        }

        if (curItem) curItem.classList.remove('ui_rmenu_item_sel');
        el.classList.add('ui_rmenu_item_sel');

        if (menu.classList.contains('_ui_rmenu_auto_expand')) {
            hidden.forEach(sub => {
                if (window.jQuery) window.jQuery(sub).stop(true, true).slideUp(100);
                else sub.style.display = 'none';
            });
            shown.forEach(sub => {
                if (window.jQuery) window.jQuery(sub).stop(true, true).slideDown(100);
                else sub.style.display = 'block';
            });
        } else if (el.classList.contains('_ui_rmenu_subitem')) {
            const parentSub = el.closest('._ui_rmenu_sublist');
            if (parentSub && !isSublistVisible(parentSub)) {
                if (window.jQuery) window.jQuery(parentSub).stop(true, true).slideDown(100);
                else parentSub.style.display = 'block';
            }
        }
        return true;
    },

    fixScroller(el) {
        const menu = el?.closest?.('.ui_rmenu');
        if (!menu || !el) return;
        const scroller = menu.querySelector('._ui_rmenu_slider, .ui_rmenu_slider');
        if (!scroller) return;
        const wasSliding = menu.classList.contains('ui_rmenu_sliding');
        if (wasSliding) menu.classList.remove('ui_rmenu_sliding');
        const height = el.offsetHeight || 32;
        const top = Math.round(getRelativeTop(el, menu));
        const mtop = parseInt(scroller.style.top, 10) || 0;
        scroller.style.height = `${height}px`;
        scroller.style.transform = `translateY(${top - mtop}px)`;
        void el.offsetLeft;
        if (wasSliding) menu.classList.add('ui_rmenu_sliding');
    }
};

window.uiRightMenu = uiRightMenu;
vkify.uiRightMenu = uiRightMenu;

let pendingRmenuTransition = null;

document.addEventListener('click', (e) => {
    if (e.defaultPrevented || (typeof e.button === 'number' && e.button !== 0) || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (e.target.closest('.ui_rmenu_extra_item')) return;
    const item = e.target.closest('.ui_rmenu .ui_rmenu_item:not(.ui_ownblock), .ui_rmenu .ui_rmenu_subitem');
    if (!item) return;
    const href = item.getAttribute('href');
    if (!href || href === '#' || href.startsWith('#') || href.startsWith('javascript:')) return;
    const menu = item.closest('.ui_rmenu');
    if (!menu) return;

    uiRightMenu.initMenu(menu);
    const scroller = menu.querySelector('._ui_rmenu_slider, .ui_rmenu_slider');
    const scrollerRect = scroller?.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const startTop = scrollerRect ? Math.round(scrollerRect.top - menuRect.top) : (parseInt(scroller?.style.top, 10) || 0);
    const startHeight = scrollerRect ? Math.round(scrollerRect.height) : (parseInt(scroller?.style.height, 10) || 32);

    pendingRmenuTransition = {
        menuId: menu.id || 'wall_rmenu',
        menuEl: menu,
        startTop,
        startHeight,
        targetHref: href,
        startedAt: performance.now()
    };
    uiRightMenu.switchMenu(item);
}, true);

vkify.onPageLifecycle('afterPageSwap', () => {
    if (!pendingRmenuTransition) return;
    const { menuId, startTop, startHeight, targetHref, startedAt } = pendingRmenuTransition;
    pendingRmenuTransition = null;
    if (performance.now() - startedAt > 1500) return;

    const newMenu = document.getElementById(menuId) || document.querySelector('.nomobile.ui_rmenu');
    if (!newMenu || !newMenu.parentNode) return;

    const scroller = newMenu.querySelector('._ui_rmenu_slider, .ui_rmenu_slider');
    const targetItem = Array.from(newMenu.querySelectorAll('.ui_rmenu_item, .ui_rmenu_subitem'))
        .find(a => a.getAttribute('href') === targetHref) || newMenu.querySelector('.ui_rmenu_item_sel');
    if (!scroller || !targetItem) return;

    const duration = 200;
    const elapsed = performance.now() - startedAt;
    if (elapsed >= duration) {
        uiRightMenu.initMenu(newMenu);
        return;
    }

    const endHeight = targetItem.offsetHeight || 32;
    const endTop = Math.round(getRelativeTop(targetItem, newMenu));
    const t = Math.min(1, Math.max(0, elapsed / duration));
    const eased = 1 - Math.pow(1 - t, 2.2);
    const currentTop = Math.round(startTop + (endTop - startTop) * eased);
    const remainingMs = Math.max(40, Math.round(duration - elapsed));

    scroller.style.transition = 'none';
    scroller.style.height = `${startHeight}px`;
    scroller.style.top = `${currentTop}px`;
    scroller.style.transform = '';
    newMenu.classList.add('ui_rmenu_sliding');
    void scroller.offsetHeight;
    scroller.style.transition = `margin-top ${remainingMs}ms ease-out, transform ${remainingMs}ms ease-out`;

    scroller.style.height = `${endHeight}px`;
    scroller.style.transform = `translateY(${endTop - currentTop}px)`;
});

})();

vkify.once('uiSearch', function () {
    if (window.uiSearch) return;

    function addSearchGlyphs(root) {
        const selector = '.ui_search_button_search, .ui_search:not(.ui_search_new) .ui_search_field';
        const fields = Array.from(root.querySelectorAll(selector));
        if (root.matches?.(selector)) fields.unshift(root);
        for (const field of fields) {
            const button = field.matches('.ui_search_button_search');
            const container = button ? field : field.closest('.ui_search');
            if (!container || container.querySelector('.ui_search_glyph')) continue;
            const holder = document.createElement('span');
            holder.innerHTML = '<svg class="ui_search_glyph" width="24" height="24" aria-hidden="true"><use href="#ui-search-24"/></svg>';
            if (button) field.replaceChildren(holder.firstChild);
            else field.before(holder.firstChild);
        }
    }

    vkify.ready(() => {
        addSearchGlyphs(document);
        new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1 && !node.matches('.ui_search_glyph')) addSearchGlyphs(node);
                }
            }
        }).observe(document.body, { subtree: true, childList: true });
    });

    window.uiSearch = {
        customConfigs: new Map(),

        init: function (element = null, config = {}) {
            if (element) {
                this.initializeElement(element, config);
            } else {
                const run = () => {
                    this.bindEvents();
                    this.initializeExistingFields();
                };

                if (typeof vkify.ready === 'function') vkify.ready(run);
                else run();
            }
        },

        initializeElement: function (element, config = {}) {
            const searchContainer = element.closest
                ? element.closest('.ui_search')
                : (element.classList && element.classList.contains('ui_search') ? element : null);

            if (!searchContainer) return;

            const elementId = this.getElementId(searchContainer);
            this.customConfigs.set(elementId, {
                onInput: config.onInput || null,
                onChange: config.onChange || null,
                onReset: config.onReset || null,
                onSubmit: config.onSubmit || null,
                onButtonClick: config.onButtonClick || null,
                timeout: config.timeout || 0,
                processQuery: config.processQuery || null,
                ...config
            });

            const input = searchContainer.querySelector('.ui_search_field');
            if (input && input.value && input.value.trim() !== '') {
                searchContainer.classList.remove('ui_search_field_empty');
                this.updateResetButton(searchContainer, input.value.trim());
            }
        },

        getElementId: function (element) {
            if (element.id) return element.id;
            if (element.dataset && element.dataset.searchId) return element.dataset.searchId;

            const input = element.querySelector('.ui_search_field');
            const placeholder = input ? input.placeholder : '';
            const position = Array.from(document.querySelectorAll('.ui_search')).indexOf(element);
            return `ui_search_${position}_${placeholder.replace(/\s+/g, '_')}`;
        },

        bindEvents: function () {
            const bind = () => {
                document.addEventListener('input', (e) => {
                    if (e.target && e.target.classList && e.target.classList.contains('ui_search_field')) {
                        this.handleInputChange(e.target, e);
                    }
                });

                document.addEventListener('click', (e) => {
                    if (e.target && e.target.classList && e.target.classList.contains('ui_search_reset')) {
                        this.reset(e.target, false, e);
                    } else if (e.target && e.target.classList && e.target.classList.contains('ui_search_button_search')) {
                        this.handleButtonClick(e.target, e);
                    }
                });

                document.addEventListener('change', (e) => {
                    if (e.target && e.target.classList && e.target.classList.contains('ui_search_field')) {
                        this.handleChange(e.target, e);
                    }
                });

                document.addEventListener('submit', (e) => {
                    if (e.target && e.target.closest && e.target.closest('.ui_search')) {
                        this.handleSubmit(e);
                    }
                });

                document.addEventListener('focus', (e) => {
                    if (e.target && e.target.classList && e.target.classList.contains('ui_search_field')) {
                        this.handleFocus(e.target);
                    }
                }, true);

                document.addEventListener('blur', (e) => {
                    if (e.target && e.target.classList && e.target.classList.contains('ui_search_field')) {
                        this.handleBlur(e.target);
                    }
                }, true);
            };
            if (typeof vkify.bindOnce === 'function') vkify.bindOnce('uiSearchEvents', bind);
            else bind();
        },

        getConfig: function (searchContainer) {
            const elementId = this.getElementId(searchContainer);
            return this.customConfigs.get(elementId) || {};
        },

        handleInputChange: function (input, event) {
            const searchContainer = input.closest('.ui_search');
            if (!searchContainer) return;

            const value = input.value.trim();
            const config = this.getConfig(searchContainer);

            if (value === '') {
                searchContainer.classList.add('ui_search_field_empty');
            } else {
                searchContainer.classList.remove('ui_search_field_empty');
            }

            this.updateResetButton(searchContainer, value);

            if (config.onInput) {
                const processedQuery = config.processQuery ? config.processQuery(value) : value;

                if (config.timeout > 0) {
                    if (searchContainer._searchTimeout) {
                        clearTimeout(searchContainer._searchTimeout);
                    }

                    searchContainer._searchTimeout = setTimeout(() => {
                        config.onInput(processedQuery, input, event);
                    }, config.timeout);
                } else {
                    config.onInput(processedQuery, input, event);
                }
            }
        },

        handleChange: function (input, event) {
            const searchContainer = input.closest('.ui_search');
            if (!searchContainer) return;

            const config = this.getConfig(searchContainer);
            if (config.onChange) {
                const value = input.value.trim();
                const processedQuery = config.processQuery ? config.processQuery(value) : value;
                config.onChange(processedQuery, input, event);
            }
        },

        handleButtonClick: function (button, event) {
            const searchContainer = button.closest('.ui_search');
            if (!searchContainer) return;

            const config = this.getConfig(searchContainer);
            if (config.onButtonClick) {
                event.preventDefault();
                const input = searchContainer.querySelector('.ui_search_field');
                if (input) {
                    const value = input.value.trim();
                    const processedQuery = config.processQuery ? config.processQuery(value) : value;
                    config.onButtonClick(processedQuery, input, event);
                }
            }
        },

        handleFocus: function (input) {
            const searchContainer = input.closest('.ui_search');
            if (searchContainer) {
                searchContainer.classList.add('ui_search_focused');
            }
        },

        handleBlur: function (input) {
            const searchContainer = input.closest('.ui_search');
            if (searchContainer) {
                searchContainer.classList.remove('ui_search_focused');
            }
        },

        updateResetButton: function (container, value) {
            const resetButton = container.querySelector('.ui_search_reset');
            if (!resetButton) return;

            if (value === '') {
                resetButton.style.visibility = 'hidden';
                resetButton.style.opacity = '0';
            } else {
                resetButton.style.visibility = 'visible';
                resetButton.style.opacity = '0.75';
            }
        },

        reset: function (resetButton, clearFocus = false, event = null) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            const searchContainer = resetButton.closest('.ui_search');
            if (!searchContainer) return false;

            const input = searchContainer.querySelector('.ui_search_field');
            if (!input) return false;

            const config = this.getConfig(searchContainer);

            input.value = '';
            searchContainer.classList.add('ui_search_field_empty');
            this.updateResetButton(searchContainer, '');

            if (!clearFocus) {
                input.focus();
            }

            if (!config.skipInputOnReset) {
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (config.onReset) {
                config.onReset(input, event);
            }

            return false;
        },

        handleSubmit: function (event) {
            const searchContainer = event.target.closest('.ui_search');
            if (!searchContainer) return true;

            const config = this.getConfig(searchContainer);
            if (config.onSubmit) {
                const input = searchContainer.querySelector('.ui_search_field');
                const result = config.onSubmit(input, event);
                if (result === false) {
                    event.preventDefault();
                    return false;
                }
            }
            return true;
        },

        initializeExistingFields: function () {
            const searchInputs = document.querySelectorAll('.ui_search_field');
            searchInputs.forEach(input => {
                if (input.value && input.value.trim() !== '') {
                    const searchContainer = input.closest('.ui_search');
                    if (searchContainer) {
                        searchContainer.classList.remove('ui_search_field_empty');
                        this.updateResetButton(searchContainer, input.value.trim());
                    }
                }
            });
        }

    };

    window.uiSearch.init();
});
vkify.once('uiActionsMenu', function () {
  const dataStore = new WeakMap();
  const portaledMenus = new Set();
  const topLayerMenus = new Map();
  const HIDE_DURATION = 100;
  const DEFAULT_HIDE_DELAY = 200;
  const DEFAULT_AUTOPOS_GAP = 10;

  // ——— helpers ———
  function data(el, key, value) {
    if (!el) return undefined;
    if (!dataStore.has(el)) dataStore.set(el, {});
    const store = dataStore.get(el);
    if (typeof value !== 'undefined') {
      store[key] = value;
      return value;
    }
    return store[key];
  }

  function checkKeyboardEvent(ev) {
    return ev && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar');
  }


  function runHandler(code, scope) {
    if (!code) return;
    try {
      new Function(code).call(scope);
    } catch (e) {
      console.error('uiActionsMenu handler error:', e);
    }
  }

  function rectOf(el) {
    return el ? el.getBoundingClientRect() : { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }

  // ——— positioning helpers ———
  function computeBounds(el) {
    // Dialog case – constrain to the dialog body
    const diag = el.closest?.('.ovk-diag');
    if (diag) {
      const body = diag.querySelector('.ovk-diag-body') || diag;
      const rect = rectOf(body);
      return {
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        left: rect.left
      };
    }

    // Everything else – full screen space
    const header = document.getElementById('page_header_wrap');
    return {
      top: header ? rectOf(header).height : 0,
      right: document.documentElement.clientWidth,
      bottom: document.documentElement.clientHeight,
      left: 0
    };
  }

  function shouldFlipAbove(triggerRect, menuHeight, bounds, gap) {
    const spaceAbove = triggerRect.top - bounds.top - gap;
    const spaceBelow = bounds.bottom - triggerRect.bottom - gap;

    if (menuHeight > spaceBelow) {
      return true;
    }

    const availableHeight = bounds.bottom - bounds.top;
    const triggerMid = triggerRect.top + triggerRect.height / 2;
    const relativePos = (triggerMid - bounds.top) / availableHeight;

    if (relativePos > 0.6 && spaceAbove > spaceBelow) {
      return true;
    }

    return false;
  }

  function isInsideScrollableContainer(el) {
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX) || /(auto|scroll|hidden|clip)/.test(style.overflowY)) {
        return true;
      }
    }
    return false;
  }

  function isBlockedPortal(el, options) {
    if (!document.body.classList.contains('dimmed')) return false;
    const source = data(el, 'origMenu') || el;
    if (source?.closest?.('.ovk-msg-all, .ovk-diag-cont, .ovk-photo-view-dimmer')) {
      return false;
    }
    if (document.body.classList.contains('menu-expanded') && source?.closest?.('.sidebar')) {
      return false;
    }
    return Boolean(options.appendParentCls || hasClass(el, 'ui_actions_menu_dummy_wrap') || data(el, 'dummyMenu'));
  }

  const portalObserver = new MutationObserver(() => {
    for (const dummy of portaledMenus) {
      const source = data(dummy, 'origMenu');
      if (dummy.isConnected && source?.isConnected && geByClass1('ui_actions_menu', dummy)) continue;
      if (dummy.isConnected) window.uiActionsMenu.toggle(dummy, false, { immediate: true });
      if (source && data(source, 'dummyMenu') === dummy) data(source, 'dummyMenu', null);
      dummy.remove();
      dataStore.delete(dummy);
      portaledMenus.delete(dummy);
    }
    if (!portaledMenus.size) portalObserver.disconnect();
  });

  function applyAppendParent(el, options) {
    let menu = geByClass1('ui_actions_menu', el);
    if (menu && hasClass(el, 'ui_actions_menu_dummy_wrap')) {
      // already portaled (e.g. hover re-entry on the dummy itself):
      // keep el so it only gets repositioned below.
    } else if (menu) {
      const appendEl = appendParentEl(options.appendParentCls, menu);
      if (!appendEl) return el;
      // A re-render (Preact) can restore the menu inside the source wrap;
      // drop the previous dummy and dummies of removed sources so they don't pile up.
      data(el, 'dummyMenu')?.remove();
      appendEl?.querySelectorAll(':scope > .ui_actions_menu_dummy_wrap').forEach((d) => {
        const src = data(d, 'origMenu');
        if (src && !src.isConnected) d.remove();
      });
      const menuWrap = gpeByClass('ui_actions_menu_wrap', el);
      const newWrap = se(
        `<div class="${menuWrap ? menuWrap.className : 'ui_actions_menu_wrap'} ui_actions_menu_dummy_wrap"
              onmouseover="uiActionsMenu.show(this);"
              onmouseout="uiActionsMenu.hide(this);"></div>`
      );
      newWrap.appendChild(menu);
      appendEl?.appendChild(newWrap);

      data(el, 'dummyMenu', newWrap);
      data(newWrap, 'origMenu', el);
      data(newWrap, 'appendParentCls', options.appendParentCls);
      if (options.align) data(newWrap, 'uiActionsMenuAlign', options.align);
      portaledMenus.add(newWrap);
      portalObserver.observe(document.body, { childList: true, subtree: true });
      el = newWrap;

      data(menu, 'top', intval(getStyle(menu, 'top')));
      data(menu, 'left', intval(getStyle(menu, 'left')));
      data(menu, 'right', intval(getStyle(menu, 'right')));

      if (options.processHoverCls) {
        const row = gpeByClass(options.processHoverCls, menuWrap);
        if (row) {
          newWrap.addEventListener('mouseover', () => addClass(row, 'hover'));
          newWrap.addEventListener('mouseout', () => removeClass(row, 'hover'));
        }
      }
    } else {
      el = data(el, 'dummyMenu') || el;
    }
    positionDummyMenu(el);
    return el;
  }

  function firstNonMenuChild(wrap) {
    for (const child of wrap.children) {
      if (!child.classList.contains('ui_actions_menu')) return child;
    }
    return null;
  }

  function appendParentEl(cls, el) {
    if (cls === 'body') return document.body;
    // Fall back to body when the named ancestor isn't one (e.g. appbar
    // triggers passing 'page_body') — otherwise the menu stays clipped.
    return gpeByClass(cls, el) || document.body;
  }

  function ensureMenu(el, menuId) {
    let menu = geByClass1('ui_actions_menu', el);
    if (!menu && menuId) {
      const src = document.getElementById(menuId);
      if (src) {
        menu = src.cloneNode(true);
        menu.removeAttribute('id');
        menu.style.display = '';
        el.appendChild(menu);
      }
    }
    return menu;
  }

  // ——— positioning ———
  function positionArrow(el, options) {
    const menu = geByClass1('ui_actions_menu', el);
    if (!menu) return;

    menu.style.display = 'block';

    const triggerWrap = data(el, 'origMenu') || el;
    const trigger = firstNonMenuChild(triggerWrap) || triggerWrap;

    const wrapRect = rectOf(el);
    const triggerRect = rectOf(trigger);

    const verticalOffset = Math.max(triggerRect.bottom - wrapRect.top, wrapRect.height);
    menu.style.setProperty('--ui-actions-menu-vertical-offset', verticalOffset + 'px');
    // Offset for upward-opening menus: anchor the menu's bottom edge to the
    // trigger's top edge rather than the wrap, so the menu hugs the trigger
    // even when the wrap itself is zero-sized (e.g. absolutely-positioned
    // triggers like .post_actions_icon inside a 0x0 .post_actions wrap).
    menu.style.setProperty('--ui-actions-menu-up-offset', (wrapRect.bottom - triggerRect.top) + 'px');

    if (hasClass(el, 'ui_actions_menu_no_chevron')) return;

    if (!options?.autopos) {
      let align = options?.align;
      if (hasClass(el, 'ui_actions_menu_left')) align = 'left';
      else if (!align) align = data(el, 'uiActionsMenuAlign');

      removeClass(el, 'ui_actions_menu_left_align');
      removeClass(el, 'ui_actions_menu_center_align');

      if (align === 'left') {
        addClass(el, 'ui_actions_menu_left_align');
      } else if (align === 'center') {
        addClass(el, 'ui_actions_menu_center_align');
      } else if (align !== 'right' && wrapRect.width >= triggerRect.width) {
        const leftSpace = triggerRect.left - wrapRect.left;
        const rightSpace = wrapRect.right - triggerRect.right;
        if (leftSpace <= rightSpace) addClass(el, 'ui_actions_menu_left_align');
      }
      data(el, 'uiActionsMenuAlign', align);
    }

    const menuRect = rectOf(menu);
    const center = triggerRect.left + triggerRect.width / 2;
    menu.style.setProperty('--ui-actions-menu-arrow-offset', (menuRect.right - center) + 'px');
    menu.style.setProperty('--ui-actions-menu-arrow-offset-left', (center - menuRect.left) + 'px');
  }

  function positionDummyMenu(dummyWrap) {
    const origEl = data(dummyWrap, 'origMenu');
    const menu = geByClass1('ui_actions_menu', dummyWrap);
    const appendEl = appendParentEl(data(dummyWrap, 'appendParentCls'), menu);
    if (!menu || !appendEl || !origEl) return;

    menu.style.display = 'block';

    const origRect = rectOf(origEl);
    const appendRect = rectOf(appendEl);
    const appendPos = getStyle(appendEl, 'position');

    dummyWrap.style.position = 'absolute';
    dummyWrap.style.width = origRect.width + 'px';
    dummyWrap.style.height = origRect.height + 'px';
    // Portals escaping elevated overlays must out-rank them (msgbox dimmers
    // sit at z-index 200, the mobile sidebar at 201, .ovk-diag-cont at 1024,
    // miniplayer 10000).
    dummyWrap.style.zIndex = origEl.closest?.('.ovk-msg-all, .ovk-diag-cont, .ovk-photo-view-dimmer, .sidebar, .appbar')
      ? '10001'
      : 'calc(var(--action-menu-z-index, 5) + 1)';

    if (appendPos === 'static' || appendPos === '') {
      dummyWrap.style.top = (origRect.top + window.scrollY) + 'px';
      dummyWrap.style.left = (origRect.left + window.scrollX) + 'px';
    } else {
      dummyWrap.style.top = (origRect.top - appendRect.top) + 'px';
      dummyWrap.style.left = (origRect.left - appendRect.left) + 'px';
    }

    menu.style.top = menu.style.left = menu.style.right = '';
  }

  function positionAutopos(el, options, menu) {
    if (!menu) return;

    // Force layout so offsetHeight is accurate
    menu.style.display = 'block';
    menu.style.visibility = 'hidden';
    menu.offsetHeight;

    menu.style.maxWidth = '';
    menu.style.left = '';
    menu.style.right = '';
    menu.style.transform = '';

    removeClass(el, 'ui_actions_menu_left_align');
    removeClass(el, 'ui_actions_menu_center_align');
    removeClass(el, 'ui_actions_menu_top');
    addClass(el, 'no_transition');

    const trigger = firstNonMenuChild(el) || el;
    const triggerRect = rectOf(trigger);
    const elRect = rectOf(el);
    const menuHeight = menu.offsetHeight;
    const menuWidth  = menu.offsetWidth;
    const gap = options.dy ?? DEFAULT_AUTOPOS_GAP;
    const bounds = computeBounds(el);

    // Restore visibility
    menu.style.visibility = '';

    // Vertical decision – use the TRIGGER rect
    if (shouldFlipAbove(triggerRect, menuHeight, bounds, gap)) {
      addClass(el, 'ui_actions_menu_top');
    }

    // vertical flip
    if (shouldFlipAbove(elRect, menuHeight, bounds, gap)) {
      addClass(el, 'ui_actions_menu_top');
    }

    // side menus keep their own horizontal rules
    if (hasClass(el, 'ui_actions_menu_left')) {
      requestAnimationFrame(() => removeClass(el, 'no_transition'));
      return;
    }

    const preferred = options.align;
    const triggerCenter = triggerRect.left + triggerRect.width / 2;

    // Ideal centered position (relative to the viewport)
    let desiredLeft = triggerCenter - menuWidth / 2;

    // Does a true center fit inside the bounds?
    const centerFits =
      desiredLeft >= bounds.left &&
      desiredLeft + menuWidth <= bounds.right;

    let finalLeft;

    if (centerFits && preferred !== 'left' && preferred !== 'right') {
      // Prefer center
      finalLeft = desiredLeft;
      addClass(el, 'ui_actions_menu_center_align');
    } else {
      // Fall back to left / right preference
      const leftAvailable = bounds.right - triggerRect.left;   // space to the right of trigger
      const rightAvailable = triggerRect.right - bounds.left;   // space to the left of trigger

      const leftFits = menuWidth <= leftAvailable;
      const rightFits = menuWidth <= rightAvailable;

      let alignLeft;
      if (preferred === 'left' && leftFits) {
        alignLeft = true;
      } else if (preferred === 'right' && rightFits) {
        alignLeft = false;
      } else if (leftFits && rightFits) {
        // pick the side that has more room
        alignLeft = leftAvailable > rightAvailable;
      } else if (leftFits) {
        alignLeft = true;
      } else if (rightFits) {
        alignLeft = false;
      } else {
        alignLeft = leftAvailable > rightAvailable;
      }

      if (alignLeft) {
        // left edge of menu = left edge of trigger
        finalLeft = triggerRect.left;
        addClass(el, 'ui_actions_menu_left_align');
      } else {
        // right edge of menu = right edge of trigger
        finalLeft = triggerRect.right - menuWidth;
      }
    }

    // Final clamp so we never overflow the bounds
    finalLeft = Math.max(bounds.left, Math.min(finalLeft, bounds.right - menuWidth));

    // Apply the position relative to the wrap
    menu.style.left = (finalLeft - elRect.left) + 'px';
    menu.style.right = 'auto';
    menu.style.transform = 'none';

    // If the menu is still too wide, constrain it
    if (menuWidth > bounds.right - bounds.left) {
      menu.style.maxWidth = (bounds.right - bounds.left) + 'px';
    }

    requestAnimationFrame(() => removeClass(el, 'no_transition'));
  }

  function canShowTopLayer(wrap) {
    if (!wrap.isConnected || wrap.closest('.msgbox-hidden, .msgbox-stacked-hidden')) return false;
    if (!document.body.classList.contains('dimmed')) return true;
    const modal = wrap.closest('.ovk-msg-all');
    if (modal) return !modal.classList.contains('ovk-msg-minimized');
    return document.body.classList.contains('menu-expanded') && Boolean(wrap.closest('.sidebar'));
  }

  function supportsTopLayer(wrap, menu) {
    return typeof menu?.showPopover === 'function'
      && !wrap.matches('[data-action-menu-inline], .ui_actions_menu_dummy_wrap');
  }

  function positionTopLayer(wrap, { menu, align, preferAbove }) {
    const trigger = firstNonMenuChild(wrap) || wrap;
    const anchor = rectOf(trigger);
    const bounds = computeBounds(wrap);
    if (window.matchMedia('(max-width: 768px)').matches) {
      const vv = window.visualViewport;
      const useVisualViewport = vv && Math.abs(vv.scale - 1) <= 0.01;
      const viewportTop = useVisualViewport ? vv.offsetTop : 0;
      const viewportHeight = useVisualViewport ? vv.height : document.documentElement.clientHeight;
      const style = getComputedStyle(document.body);
      const safeTop = parseFloat(style.getPropertyValue('--overlay-safe-top')) || 0;
      const safeBottom = parseFloat(style.getPropertyValue('--overlay-safe-bottom')) || 0;
      bounds.top = Math.max(bounds.top, viewportTop + safeTop);
      bounds.bottom = Math.min(bounds.bottom, viewportTop + viewportHeight - safeBottom);
      menu.style.setProperty('--ui-actions-menu-available-height', Math.max(0, bounds.bottom - bounds.top) + 'px');
    } else {
      menu.style.removeProperty('--ui-actions-menu-available-height');
    }
    const gap = parseFloat(getComputedStyle(menu).getPropertyValue('--ui-actions-menu-distance'));
    const distance = Number.isFinite(gap) ? gap : 5;
    const stable = wrap.hasAttribute('data-menu-stable-placement');
    const entry = topLayerMenus.get(wrap);
    let above = entry?.stableAbove ?? (preferAbove || shouldFlipAbove(anchor, menu.offsetHeight, bounds, distance));
    if (stable) {
      entry.stableWidth ??= menu.getBoundingClientRect().width;
      menu.style.setProperty('--ui-actions-menu-stable-width', Math.min(entry.stableWidth, bounds.right - bounds.left) + 'px');
      const scrollBody = menu.firstElementChild;
      const aboveSpace = anchor.top - bounds.top - distance;
      const belowSpace = bounds.bottom - anchor.bottom - distance;
      if (scrollBody?.hasAttribute('data-action-menu-scroll')) {
        const chrome = menu.offsetHeight - scrollBody.offsetHeight;
        const naturalHeight = scrollBody.scrollHeight + chrome;
        const space = above ? aboveSpace : belowSpace;
        if (naturalHeight > space && (above ? belowSpace : aboveSpace) > space) above = !above;
        menu.style.setProperty('--ui-actions-menu-available-height', Math.max(0, (above ? aboveSpace : belowSpace) - chrome) + 'px');
      }
      entry.stableAbove = above;
    }
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const center = anchor.left + anchor.width / 2;
    const left = align === 'left' ? anchor.left : align === 'right' ? rectOf(wrap).right - width : center - width / 2;
    const x = Math.max(bounds.left, Math.min(left, bounds.right - width));
    const y = above ? anchor.top - distance - height : anchor.bottom + distance;

    toggleClass(wrap, 'ui_actions_menu_top', above);
    menu.style.setProperty('--ui-actions-menu-fixed-left', x + 'px');
    menu.style.setProperty('--ui-actions-menu-fixed-top', Math.max(bounds.top, Math.min(y, bounds.bottom - height)) + 'px');
    menu.style.setProperty('--ui-actions-menu-arrow-offset', Math.max(8, Math.min(x + width - center, width - 8)) + 'px');
  }

  const topLayerTriggerObserver = new IntersectionObserver(entries => {
    for (const [wrap, { trigger }] of topLayerMenus) {
      if (entries.some(entry => entry.target === trigger && !entry.isIntersecting)) {
        window.uiActionsMenu.toggle(wrap, false, { immediate: true });
      }
    }
  });

  const topLayerModalObserver = new MutationObserver(() => window.uiActionsMenu.syncTopLayer());

  const topLayerResizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(entries => {
        for (const entry of entries) {
          const menu = entry.target;
          const wrap = menu.closest('.ui_actions_menu_wrap');
          const state = wrap && topLayerMenus.get(wrap);
          if (state && state.menu === menu) positionTopLayer(wrap, state);
        }
      })
    : null;

  function showTopLayer(wrap, menu, align) {
    if (!topLayerMenus.has(wrap)) {
      const preferAbove = hasClass(wrap, 'ui_actions_menu_top');
      menu.setAttribute('popover', 'manual');
      menu.showPopover();
      const trigger = firstNonMenuChild(wrap) || wrap;
      topLayerTriggerObserver.observe(trigger);
      topLayerResizeObserver?.observe(menu);
      if (!topLayerMenus.size) topLayerModalObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      topLayerMenus.set(wrap, { menu, trigger, align, preferAbove });
      addClass(wrap, 'ui_actions_menu_top_layer');
      removeClass(wrap, 'ui_actions_menu_left_align');
      removeClass(wrap, 'ui_actions_menu_center_align');
    }
    const entry = topLayerMenus.get(wrap);
    entry.align = align;
    positionTopLayer(wrap, entry);
  }

  function hideTopLayer(wrap) {
    const entry = topLayerMenus.get(wrap);
    if (!entry) return;
    if (entry.menu.matches(':popover-open')) entry.menu.hidePopover();
    entry.menu.removeAttribute('popover');
    if (wrap.hasAttribute('data-menu-stable-placement')) {
      entry.menu.style.removeProperty('--ui-actions-menu-stable-width');
      entry.menu.style.removeProperty('--ui-actions-menu-available-height');
    }
    topLayerTriggerObserver.unobserve(entry.trigger);
    topLayerResizeObserver?.unobserve(entry.menu);
    topLayerMenus.delete(wrap);
    removeClass(wrap, 'ui_actions_menu_top_layer');
    toggleClass(wrap, 'ui_actions_menu_top', entry.preferAbove);
    if (!topLayerMenus.size) topLayerModalObserver.disconnect();
  }

  function repositionWrap(wrap) {
    if (!wrap || !hasClass(wrap, 'shown')) return;
    const entry = topLayerMenus.get(wrap);
    if (entry) {
      positionTopLayer(wrap, entry);
      return;
    }
    const dummy = data(wrap, 'dummyMenu');
    if (dummy) positionDummyMenu(dummy);

    const autoposOptions = data(wrap, 'autoposOptions');
    const menu = geByClass1('ui_actions_menu', wrap);
    if (autoposOptions && menu) {
      positionAutopos(wrap, autoposOptions, menu);
      positionArrow(wrap, autoposOptions);
    } else if (menu) {
      positionArrow(wrap, { align: data(wrap, 'uiActionsMenuAlign') });
    }
  }

  // ——— public API ———
  window.uiActionsMenu = {
    keyToggle(el, ev) {
      if (!checkKeyboardEvent(ev)) return false;
      const wrap = gpeByClass('ui_actions_menu_wrap', el);
      if (wrap) this.toggle(wrap, !hasClass(wrap, 'shown'));
    },

    toggle(el, s, options = {}) {
      const dummyMenu = data(el, 'dummyMenu');
      const origEl = data(el, 'origMenu') || el;
      if (dummyMenu) el = dummyMenu;

      // clicking inside an open menu should close it — but only when the
      // click lands in THIS wrap's menu. A trigger nested inside an open
      // menu (e.g. appbar-tabs-menu extras) hits a parent menu instead.
      if ((s === undefined || s === null) && window.event?.type === 'click') {
        const hitMenu = window.event.target?.closest?.('.ui_actions_menu');
        if (hitMenu && el.contains(hitMenu)) s = false;
      }

      const isShown = hasClass(el, 'shown');
      const willShow = (s === undefined || s === null) ? !isShown : !!s;
      if (willShow && isBlockedPortal(origEl, options)) return;
      let menu = willShow && options.menuId ? ensureMenu(el, options.menuId) : geByClass1('ui_actions_menu', el);
      const useTopLayer = el === origEl && supportsTopLayer(el, menu);
      if (willShow && useTopLayer && !canShowTopLayer(el)) return;
      const noAnimate = options.noAnimate ?? (
        hasClass(el, 'ui_actions_menu_no_animate') || hasClass(origEl, 'ui_actions_menu_no_animate')
      );
      const immediate = !!options.immediate;

      // clear pending hide
      const hideTimer = data(el, 'hideTimer');
      if (hideTimer) {
        clearTimeout(hideTimer);
        data(el, 'hideTimer', 0);
        if (menu) removeClass(menu, 'ui_actions_menu_hiding');
      }

      if (typeof options.noChevron !== 'undefined') {
        toggleClass(el, 'ui_actions_menu_no_chevron', !!options.noChevron);
      }
      if (typeof options.noAnimate !== 'undefined') {
        toggleClass(el, 'ui_actions_menu_no_animate', noAnimate);
        if (origEl !== el) toggleClass(origEl, 'ui_actions_menu_no_animate', noAnimate);
      }

      if (willShow) {
        if (!options.align) {
          options.align = data(el, 'uiActionsMenuAlign')
            || data(origEl, 'uiActionsMenuAlign')
            || origEl?.dataset?.align
            || el?.dataset?.align;
        }
        if (menu) removeClass(menu, 'ui_actions_menu_hiding');
        if (options.appendParentCls && !useTopLayer) {
          el = applyAppendParent(el, options);
          menu = geByClass1('ui_actions_menu', el);
        }
        if (menu) menu.style.display = 'block';

        const isMobile = window.isMobile && window.isMobile();
        const shouldAutopos =
          isMobile ||
          options.autopos === true ||
          (options.autopos !== false && !options.align);

        if (useTopLayer) {
          showTopLayer(el, menu, options.align);
        } else if (shouldAutopos) {
          options.autopos = true;               // tell positionArrow to stay hands-off
          data(el, 'autoposOptions', options);
          positionAutopos(el, options, menu);
        }

        if (!useTopLayer) positionArrow(el, options);
        addClass(el, 'shown');
        // mirror onto the originating wrap so trigger-side `shown` checks
        // keep working when the menu lives in a portal dummy.
        if (origEl !== el) addClass(origEl, 'shown');
      } else {
        if (!isShown) return;

        const doHide = () => {
          removeClass(el, 'shown');
          if (origEl !== el) removeClass(origEl, 'shown');
          hideTopLayer(el);
          if (menu) {
            removeClass(menu, 'ui_actions_menu_hiding');
            menu.style.display = 'none';
          }
          const onhide = el.getAttribute('onHide');
          if (onhide) runHandler(onhide, el);
        };

        if (immediate || noAnimate) {
          doHide();
        } else {
          if (menu) addClass(menu, 'ui_actions_menu_hiding');
          data(el, 'hideTimer', setTimeout(() => {
            data(el, 'hideTimer', 0);
            doHide();
          }, HIDE_DURATION));
        }
      }

      if (options.onToggle) {
        const script = options.onToggle.replace('{isShow}', String(willShow));
        runHandler(script, el);
      }
    },

    show(el, ev, options = {}) {
      if (window.isMobile && window.isMobile()) return;

      // A portaled dummy outlives its source wrap (it's appended to an
      // ancestor outside the page container). If the source is gone the
      // dummy is just an invisible hover target — drop it.
      const origSource = data(el, 'origMenu');
      if (origSource && !origSource.isConnected) {
        el.remove();
        return;
      }
      if (isBlockedPortal(el, options)) return;

      // cancel any pending hide
      let ht = data(el, 'hidetimer');
      if (ht) {
        clearTimeout(ht);
        data(el, 'hidetimer', 0);
      }
      // ...and one parked on an already-portaled dummy: hovering back from
      // the menu to the trigger must not let it fire and close under us.
      const existingDummy = data(el, 'dummyMenu');
      if (existingDummy && (ht = data(existingDummy, 'hidetimer'))) {
        clearTimeout(ht);
        data(existingDummy, 'hidetimer', 0);
      }
      const orig = data(el, 'origMenu');
      if (orig && (ht = data(orig, 'hidetimer'))) {
        clearTimeout(ht);
        data(el, 'hidetimer', 0);
      }

      // delayed show
      if (options.delay) {
        if (window.__uiActionsMenuShowTimeout) clearTimeout(window.__uiActionsMenuShowTimeout);
        const delay = options.delay;
        delete options.delay;
        window.__uiActionsMenuShowTimeout = setTimeout(
          () => uiActionsMenu.show(el, ev, options),
          delay
        );
        return;
      }
      if (window.__uiActionsMenuShowTimeout) {
        clearTimeout(window.__uiActionsMenuShowTimeout);
        delete window.__uiActionsMenuShowTimeout;
      }

      const menu = options.menuId ? ensureMenu(el, options.menuId) : geByClass1('ui_actions_menu', el);
      if (options.scroll && options.maxHeight && menu) {
        menu.style.maxHeight = (intval(options.maxHeight) || 200) + 'px';
        if (!menu.__uiScroll__) {
          menu.style.overflowY = 'auto';
          menu.__uiScroll__ = true;
        }
      }

      this.toggle(el, true, options);
    },

    hide(el, ev, options) {
      if (window.isMobile && window.isMobile()) return;

      if (window.__uiActionsMenuShowTimeout) {
        clearTimeout(window.__uiActionsMenuShowTimeout);
        delete window.__uiActionsMenuShowTimeout;
      }

      let delay = data(el, 'hidedelay');
      if (delay) data(el, 'hidedelay', false);
      else delay = DEFAULT_HIDE_DELAY;

      if (data(el, 'hidetimer')) return; // already scheduled

      data(el, 'hidetimer', setTimeout(() => {
        this.toggle(el, false, options);
        data(el, 'hidetimer', 0);
      }, delay));
    },

    hideDelay(el, delay) {
      data(el, 'hidedelay', delay);
    },

    syncTopLayer() {
      for (const [wrap, entry] of topLayerMenus) {
        if (!wrap.contains(entry.menu) || !entry.menu.matches(':popover-open') || !canShowTopLayer(wrap)) {
          this.toggle(wrap, false, { immediate: true });
        } else {
          positionTopLayer(wrap, entry);
        }
      }
    },

    syncPosition(el) {
      const wrap = el?.closest?.('.ui_actions_menu_wrap') || el;
      if (wrap) repositionWrap(wrap);
      else this.syncTopLayer();
    },

    closeAll() {
      if (window.__uiActionsMenuShowTimeout) {
        clearTimeout(window.__uiActionsMenuShowTimeout);
        delete window.__uiActionsMenuShowTimeout;
      }
      document.querySelectorAll('.ui_actions_menu_wrap.shown').forEach(wrap => {
        this.toggle(wrap, false, { immediate: true });
      });
      document.querySelectorAll('.ui_actions_menu_dummy_wrap').forEach(dummy => {
        const source = data(dummy, 'origMenu');
        if (!source) return;
        for (const el of [dummy, source]) {
          for (const key of ['hidetimer', 'hideTimer']) {
            clearTimeout(data(el, key));
            data(el, key, 0);
          }
        }
        const menu = geByClass1('ui_actions_menu', dummy);
        if (menu && source.isConnected && !geByClass1('ui_actions_menu', source)) source.appendChild(menu);
        if (menu) menu.style.display = 'none';
        removeClass(source, 'shown');
        data(source, 'dummyMenu', null);
        dummy.remove();
        dataStore.delete(dummy);
        portaledMenus.delete(dummy);
      });
      if (!portaledMenus.size) portalObserver.disconnect();
    },

    // new helper for dynamic menus
    destroy(el) {
      const dummy = data(el, 'dummyMenu');
      if (dummy) {
        dummy.remove();
        data(el, 'dummyMenu', null);
      }
      this.toggle(el, false, { immediate: true });
      dataStore.delete(el);
    }
  };

  // ——— global listeners ———
  window.addEventListener('resize', () => {
    uiActionsMenu.syncTopLayer();
    document.querySelectorAll('.ui_actions_menu_wrap.shown').forEach(wrap => {
      if (!topLayerMenus.has(wrap)) repositionWrap(wrap);
    });
  }, { passive: true });

  let topLayerScrollFrame = 0;
  const scheduleTopLayerSync = () => {
    if (!topLayerMenus.size || topLayerScrollFrame) return;
    topLayerScrollFrame = requestAnimationFrame(() => {
      topLayerScrollFrame = 0;
      uiActionsMenu.syncTopLayer();
    });
  };
  window.addEventListener('scroll', scheduleTopLayerSync, { capture: true, passive: true });
  window.visualViewport?.addEventListener('scroll', scheduleTopLayerSync);
  window.visualViewport?.addEventListener('resize', scheduleTopLayerSync);

  window.addEventListener('keyup', ev => {
    if (ev.key !== 'Escape' || !topLayerMenus.size || ev.defaultPrevented) return;
    const [wrap, { menu, trigger }] = Array.from(topLayerMenus).at(-1);
    const restoreFocus = menu.contains(document.activeElement);
    uiActionsMenu.toggle(wrap, false, { immediate: true });
    if (restoreFocus) trigger.focus({ preventScroll: true });
    ev.preventDefault();
    ev.stopPropagation();
  }, true);

  document.addEventListener('click', ev => {
    const wrap = ev.target.closest('.ui_actions_menu_wrap');
    const menu = ev.target.closest('.ui_actions_menu');

    // mobile toggle
    if (window.isMobile && window.isMobile()) {
      if (wrap && !wrap.hasAttribute('data-menu-manual-toggle') && !wrap.getAttribute('onclick') && !menu) {
        let opts = {};
        const onmouseover = wrap.getAttribute('onmouseover');
        if (onmouseover) {
          const menuIdMatch = onmouseover.match(/menuId:\s*['"]([^'"]+)['"]/);
          const alignMatch = onmouseover.match(/align:\s*['"]([^'"]+)['"]/);
          const appendMatch = onmouseover.match(/appendParentCls:\s*['"]([^'"]+)['"]/);
          if (menuIdMatch) opts.menuId = menuIdMatch[1];
          if (alignMatch) opts.align = alignMatch[1];
          if (appendMatch) opts.appendParentCls = appendMatch[1];
        }
        if (wrap.dataset.menuId) opts.menuId = wrap.dataset.menuId;
        if (wrap.dataset.align) opts.align = wrap.dataset.align;
        if (wrap.dataset.appendParentCls) opts.appendParentCls = wrap.dataset.appendParentCls;
        uiActionsMenu.toggle(wrap, null, opts);
      }
    }

    // click on actionable item → close immediately
    if (wrap && menu) {
      const item = ev.target.closest('a, button, input[type="button"], input[type="submit"], .ui_actions_menu_item');
      if (item && !item.classList.contains('ui_actions_menu')) {
        if (!ev.target.closest('.appbar-tabs-menu-extra') && !ev.target.closest('.ui_rmenu_extra_item') && !ev.target.closest('.ui_tab_extra_item') && !ev.target.closest('.ui_actions_menu_wrap:not(.shown)')) {
          uiActionsMenu.toggle(wrap, false, { immediate: true });
        }
      }
    }

    // outside click
    document.querySelectorAll('.ui_actions_menu_wrap.shown').forEach(openWrap => {
      const orig = data(openWrap, 'origMenu');
      const dummy = data(openWrap, 'dummyMenu');
      if (openWrap.contains(ev.target)) return;
      if (orig && orig.contains(ev.target)) return;
      if (dummy && dummy.contains(ev.target)) return;
      uiActionsMenu.toggle(orig || openWrap, false);
    });
  }, true);

  // Portaled dummies outlive the swapped containers (body-appended ones
  // especially); drop them on navigation so detached menus don't pile up.
  vkify.onPageLifecycle?.('beforePageLeave', () => {
    for (const wrap of topLayerMenus.keys()) uiActionsMenu.toggle(wrap, false, { immediate: true });
    document.querySelectorAll('.ui_actions_menu_dummy_wrap').forEach(dummy => {
      const orig = data(dummy, 'origMenu');
      if (orig) data(orig, 'dummyMenu', null);
      dummy.remove();
    });
  });
});

(function () {
'use strict';

if (!window.uiScrollBox) {
    window.uiScrollBox = {
        init(box, opts = {}) {
            const node = box?.getNode?.()?.nodes?.[0] || ge(box);
            if (!node) return;
            const wrap = opts.parent || node.querySelector('.ovk-diag-body') || node;
            if (box && typeof box === 'object') box.scrollInited = true;
            if (typeof opts.onShow === 'function') opts.onShow();
            if (wrap && typeof opts.onHide === 'function') {
                const off = vkify?.onPageLifecycle?.('beforePageLeave', () => {
                    off?.();
                    opts.onHide();
                });
            }
        },
        show() {},
        hide() {}
    };
}

if (!window.Scrollbar) {
    window.Scrollbar = class Scrollbar {
        constructor(el, options = {}) {
            this.obj = ge(el);
            this.options = options;
            this.inited = !!this.obj;
            if (this.obj && typeof options.onScroll === 'function') {
                this._onScroll = () => options.onScroll(0, this);
                this.obj.addEventListener('scroll', this._onScroll, { passive: true });
            }
        }
        update() { return this; }
        scrollTop(y) { if (this.obj && y !== undefined) this.obj.scrollTop = y; return this.obj?.scrollTop || 0; }
        destroy() {
            if (this.obj && this._onScroll) this.obj.removeEventListener('scroll', this._onScroll);
            this.inited = false;
        }
    };
}

})();
