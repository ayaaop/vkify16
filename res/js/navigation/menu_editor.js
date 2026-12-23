(function () {
    'use strict';

    if (!window.vkify) return;

    vkify.bindOnce('leftMenuEditor', () => {
        document.addEventListener('click', async event => {
            const trigger = event.target.closest('[data-left-menu-editor]');
            if (!trigger) return;
            event.preventDefault();
            if (!document.querySelector('#settings_menu_options')) return;
            await stManager.add('css/navigation/menu_editor.css');
            if (!trigger.isConnected) return;
            openEditor(trigger);
        });
        vkify.onPage(decorateSidebar);
        vkify.observeDOM(decorateSidebar, {
            filter: mutation => mutation.target.closest?.('#side_bar_menu') && mutation.addedNodes.length
        });
    });

    function decorateSidebar() {
        const menu = document.querySelector('#side_bar_menu');
        if (!menu) return;
        menu.querySelectorAll(':scope > a.link:not(.mobileonly), :scope > #_groupListPinnedGroups > a.pinned_club').forEach(link => {
            if (link.parentElement.classList.contains('left_menu_row')) return;
            const row = document.createElement('div');
            row.className = 'left_menu_row';
            link.before(row);
            row.append(link);
            const gear = document.createElement('button');
            gear.type = 'button';
            gear.className = 'left_settings';
            gear.dataset.leftMenuEditor = '';
            if (link.dataset.menuOption) gear.dataset.menuOption = link.dataset.menuOption;
            if (link.classList.contains('pinned_club')) {
                gear.dataset.menuSection = 'groups';
                if (link.dataset.clubId) gear.dataset.clubId = link.dataset.clubId;
            }
            gear.setAttribute('aria-label', tr('ui_settings_sidebar'));
            gear.innerHTML = '<span class="left_settings_inner"></span>';
            row.append(gear);
        });
    }

    function setMenuIcon(row, id) {
        row.querySelector('.olist_item_photo_icon')
            .setAttribute('viewBox', ge(id)?.getAttribute('viewBox') || '0 0 24 24');
        row.querySelector('.olist_item_photo_icon use').setAttribute('href', `#${id}`);
    }

    function openEditor(trigger) {
        if (window.messagebox_stack?.some(box => box.unique_name === 'settings_menu_box')) return;
        const source = ge('settings_menu_options');
        if (!source) return;
        if (document.body.classList.contains('menu-expanded')) {
            const menuTrigger = document.querySelector('#mobileMenuTrigger');
            if (menuTrigger) menuTrigger.click();
            else document.body.classList.remove('menu-expanded');
        }
        const focusedClubId = trigger.dataset.clubId;
        const focusedMenuOption = trigger.dataset.menuOption;

        const options = [...source.content.querySelectorAll('[data-menu]')];
        const body = document.createElement('div');
        body.className = 'settings_menu_box olist_inner_tabs tabbed_box';
        body.innerHTML = `
            <ul class="ui_tabs clear_fix ui_tabs_sliding" role="tablist">
                <li><button type="button" class="ui_tab ui_tab_sel" data-tab="services" role="tab" aria-selected="true"></button></li>
                <li><button type="button" class="ui_tab" data-tab="groups" role="tab" aria-selected="false"></button></li>
                <div class="ui_tabs_slider"></div>
            </ul>
            <div class="ui_search ui_search_field_empty" data-search="services">
                <div class="ui_search_input_block">
                    <input type="search" class="ui_search_field" autocomplete="off">
                    <button type="button" class="ui_search_reset" aria-label="Clear search"></button>
                </div>
            </div>
            <div class="ui_search ui_search_field_empty" data-search="groups" hidden>
                <div class="ui_search_input_block">
                    <input type="search" class="ui_search_field" autocomplete="off">
                    <button type="button" class="ui_search_reset" aria-label="Clear search"></button>
                </div>
            </div>
            <div class="settings_menu_rows olist" data-panel="services" role="tabpanel"></div>
            <div class="settings_menu_rows olist" data-panel="groups" role="tabpanel" hidden></div>
            <template data-row="service">
                <label class="olist_item_wrap olist_item_menu">
                    <input type="checkbox">
                    <span class="olist_item">
                        <span class="olist_item_photo">
                            <svg class="olist_item_photo_icon" aria-hidden="true"><use></use></svg>
                        </span>
                        <span class="olist_item_name"></span>
                        <span class="olist_checkbox">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#done-outline-24"></use></svg>
                        </span>
                    </span>
                </label>
            </template>
            <template data-row="group">
                <div class="olist_item_wrap olist_group_row">
                    <div class="olist_item">
                        <span class="olist_item_photo">
                            <svg class="olist_item_photo_icon" aria-hidden="true"><use></use></svg>
                        </span>
                        <span class="olist_item_name"><a></a></span>
                        <button class="olist_checkbox" type="button">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#done-outline-24"></use></svg>
                        </button>
                    </div>
                </div>
            </template>
            <div class="settings_menu_msg" role="status" aria-live="polite"></div>`;
        const services = body.querySelector('[data-panel="services"]');
        const groups = body.querySelector('[data-panel="groups"]');
        const serviceRow = body.querySelector('[data-row="service"]').content.firstElementChild;
        const groupRow = body.querySelector('[data-row="group"]').content.firstElementChild;
        const status = body.querySelector('.settings_menu_msg');
        body.querySelector('[data-tab="services"]').textContent = tr('about_links');
        body.querySelector('[data-tab="groups"]').textContent = tr('groups');
        body.querySelectorAll('.ui_search_field').forEach(input => {
            input.placeholder = tr('header_search');
            input.setAttribute('aria-label', input.placeholder);
        });

        let focusedService;
        for (const option of options) {
            const row = serviceRow.cloneNode(true);
            const input = row.querySelector('input');
            input.name = option.dataset.menu;
            input.checked = option.dataset.on === '1';
            setMenuIcon(row, option.dataset.icon || 'menu-default');
            row.querySelector('.olist_item_name').textContent = option.textContent;
            input.addEventListener('change', () => {
                row.classList.toggle('olist_item_wrap_on', input.checked);
                updateCount();
            });
            row.classList.toggle('olist_item_wrap_on', input.checked);
            if (option.hidden) row.hidden = true;
            if (!option.hidden && option.dataset.menu === focusedMenuOption) focusedService = row;
            services.append(row);
        }

        function updateCount() {
            const counter = body.closest('.ovk-msg-all')?.querySelector('.settings_menu_box_counter');
            if (counter) {
                counter.textContent = body.querySelector('[data-tab="groups"]').classList.contains('ui_tab_sel')
                    ? `${document.querySelectorAll('#_groupListPinnedGroups .pinned_club').length} / 11`
                    : '';
            }
            const full = document.querySelectorAll('#_groupListPinnedGroups .pinned_club').length >= 11;
            groups.querySelectorAll('.olist_group_row').forEach(row => {
                const button = row.querySelector('.olist_checkbox');
                button.disabled = full && !row.classList.contains('olist_item_wrap_on');
                row.classList.toggle('olist_item_wrap_disabled', button.disabled);
            });
        }

        let nextGroupPage = 1;
        let groupLoading = false;

        function filterRows(section) {
            const query = body.querySelector(`[data-search="${section}"] .ui_search_field`).value.trim().toLocaleLowerCase();
            const variants = vkify.searchVariants(query);
            const panel = body.querySelector(`[data-panel="${section}"]`);
            panel.querySelectorAll('.olist_item_wrap').forEach(row => {
                const available = section !== 'services' || !options.find(option => option.dataset.menu === row.querySelector('input')?.name)?.hidden;
                const name = row.querySelector('.olist_item_name').textContent.toLocaleLowerCase();
                row.hidden = !available || (variants.length > 0 && !variants.some(variant => name.includes(variant)));
            });
        }

        body.querySelectorAll('[data-search]').forEach(search => {
            const input = search.querySelector('.ui_search_field');
            input.addEventListener('input', () => {
                search.classList.toggle('ui_search_field_empty', !input.value);
                filterRows(search.dataset.search);
                if (search.dataset.search === 'groups' && input.value.trim() && groups.querySelector('.olist_more')) loadGroups();
            });
            search.querySelector('.ui_search_reset').addEventListener('click', () => {
                input.value = '';
                input.dispatchEvent(new Event('input'));
                input.focus();
            });
        });

        function highlightRow(row) {
            if (!row) return;
            row.classList.add('olist_item_wrap_focus');
            row.scrollIntoView({ block: 'nearest' });
        }

        function highlightGroup() {
            const focused = focusedClubId && groups.querySelector(`.olist_group_row[data-club-id="${focusedClubId}"]`);
            if (!focused || groups.hidden) return false;
            highlightRow(focused);
            return true;
        }

        function addGroup(sourceRow) {
            const id = sourceRow.dataset.uniqueid?.replace(/^row-/, '');
            const link = sourceRow.querySelector('.labeled.name > a');
            if (!/^\d+$/.test(id || '') || !link) return;
            const row = groupRow.cloneNode(true);
            row.dataset.clubId = id;
            const image = sourceRow.querySelector('.img img');
            if (image) {
                row.querySelector('.olist_item_photo').replaceWith(ce('img', {
                    className: 'olist_item_photo', src: image.getAttribute('src'), alt: ''
                }));
            } else {
                setMenuIcon(row, 'menu-my-groups');
            }
            const name = row.querySelector('.olist_item_name a');
            name.href = link.getAttribute('href');
            name.textContent = link.textContent;
            const toggle = row.querySelector('.olist_checkbox');
            const sync = () => {
                const pinned = !!document.querySelector(`#_groupListPinnedGroups .pinned_club[data-club-id="${id}"]`);
                row.classList.toggle('olist_item_wrap_on', pinned);
                toggle.setAttribute('aria-pressed', pinned ? 'true' : 'false');
                toggle.setAttribute('aria-label', `${pinned ? tr('remove_from_left_menu') : tr('add_to_left_menu')}: ${name.textContent}`);
                updateCount();
            };
            toggle.addEventListener('click', async () => {
                if (toggle.disabled) return;
                toggle.disabled = true;
                status.textContent = '';
                const pinned = row.classList.contains('olist_item_wrap_on');
                try {
                    const url = `/groups_pin?club=${encodeURIComponent(id)}&hash=${encodeURIComponent(vkify.getCsrf())}`;
                    const response = await fetch(url, { credentials: 'same-origin' });
                    const result = await response.json();
                    if (!response.ok || !result.success) throw new Error();
                    const list = document.querySelector('#_groupListPinnedGroups');
                    if (pinned) {
                        const entry = list?.querySelector(`.pinned_club[data-club-id="${id}"]`);
                        if (entry?.parentElement.classList.contains('left_menu_row')) entry.parentElement.remove();
                        else entry?.remove();
                        if (!list?.querySelector('.pinned_club')) list?.querySelector('.menu_divider')?.remove();
                    } else if (list) {
                        if (!list.querySelector('.menu_divider')) {
                            const divider = document.createElement('div');
                            divider.className = 'menu_divider';
                            list.prepend(divider);
                        }
                        const entry = document.createElement('a');
                        entry.className = 'link group_link pinned_club';
                        entry.dataset.clubId = id;
                        entry.href = link.getAttribute('href');
                        entry.innerHTML = '<svg class="link_icon" viewBox="0 0 16 11" style="--icon-w:16px;--icon-h:11px"><use href="#menu-my-groups"></use></svg>';
                        const label = document.createElement('span');
                        label.textContent = name.textContent;
                        entry.append(label);
                        list.append(entry);
                        decorateSidebar();
                    }
                    document.querySelectorAll('#_pinGroup').forEach(action => {
                        if (new URL(action.href, location.href).searchParams.get('club') === id) {
                            action.textContent = pinned ? tr('add_to_left_menu') : tr('remove_from_left_menu');
                        }
                    });
                } catch (_) {
                    status.textContent = tr('error_1');
                } finally {
                    toggle.disabled = false;
                    sync();
                }
            });
            row.addEventListener('click', event => {
                if (event.target.closest('.olist_item_name a, .olist_checkbox')) return;
                toggle.click();
            });
            groups.append(row);
            sync();
            filterRows('groups');
        }

        async function loadGroups() {
            if (groupLoading) return;
            groupLoading = true;
            status.textContent = '';
            const page = nextGroupPage;
            let loaded = false;
            try {
                const userId = window.openvk?.current_id;
                if (!userId) throw new Error();
                const response = await fetch(`/groups${userId}?act=managed&p=${page}`, { credentials: 'same-origin' });
                if (!response.ok) throw new Error();
                const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
                if (!doc.querySelector('.list_view')) throw new Error();
                const rows = doc.querySelectorAll('.list_view .search_row[data-uniqueid]');
                if (page === 1) groups.replaceChildren();
                rows.forEach(addGroup);
                nextGroupPage = page + 1;
                groups.querySelector('.olist_more')?.remove();
                const totalPages = Number(doc.querySelector('.list_view .vkify-paginator')?.dataset.totalPages || 1);
                if (page < totalPages) {
                    const more = document.createElement('button');
                    more.type = 'button';
                    more.className = 'olist_more';
                    more.textContent = tr('show_more');
                    more.addEventListener('click', loadGroups);
                    groups.append(more);
                }
                if (!groups.querySelector('.olist_group_row')) {
                    const empty = document.createElement('div');
                    empty.className = 'olist_empty';
                    empty.textContent = tr('no_data_description');
                    groups.append(empty);
                }
                filterRows('groups');
                updateCount();
                loaded = true;
            } catch (_) {
                status.textContent = tr('error_1');
            } finally {
                groupLoading = false;
            }
            if (loaded && !highlightGroup() && !groups.hidden && focusedClubId && groups.querySelector('.olist_more')) {
                loadGroups();
            } else if (loaded && body.querySelector('[data-search="groups"] .ui_search_field').value.trim() && groups.querySelector('.olist_more')) {
                loadGroups();
            }
        }

        updateCount();
        const tabs = body.querySelector('.ui_tabs');
        body.querySelectorAll('[data-tab]').forEach(tab => {
            tab.addEventListener('click', () => {
                vkify.moveTabSlider?.(tabs, tab);
                body.querySelectorAll('[data-tab]').forEach(item => {
                    item.classList.toggle('ui_tab_sel', item === tab);
                    item.setAttribute('aria-selected', item === tab ? 'true' : 'false');
                });
                body.querySelectorAll('[data-search]').forEach(search => {
                    search.hidden = search.dataset.search !== tab.dataset.tab;
                });
                body.querySelectorAll('[data-panel]').forEach(panel => {
                    panel.hidden = panel.dataset.panel !== tab.dataset.tab;
                });
                if (tab.dataset.tab === 'groups' && nextGroupPage === 1) loadGroups();
                else if (tab.dataset.tab === 'groups') highlightGroup();
                updateCount();
            });
        });

        const modal = new CMessageBox({
            unique_name: 'settings_menu_box',
            title: tr('ui_settings_sidebar'),
            body: body.outerHTML,
            buttons: [tr('save'), tr('cancel')],
            close_on_buttons: false,
            callbacks: [save, () => modal.close()]
        });
        const node = modal.getNode().nodes[0];
        const editor = node.querySelector('.settings_menu_box');
        node.classList.add('settings_menu_box_layer');
        node.style.width = 'min(500px, 94vw)';
        editor.replaceWith(body);
        vkify.moveTabSlider?.(tabs, tabs.querySelector('.ui_tab_sel'), false);
        const counter = document.createElement('span');
        counter.className = 'settings_menu_box_counter';
        node.querySelector('.ovk-diag-action').prepend(counter);
        updateCount();
        const syncScroll = () => {
            const rows = body.querySelector('[data-panel]:not([hidden])');
            toggleClass(node, 'ovk-diag-top-shadow', rows.scrollTop > 0);
            toggleClass(node, 'ovk-diag-bottom-shadow', rows.scrollTop + rows.clientHeight < rows.scrollHeight);
        };
        body.querySelectorAll('[data-panel]').forEach(panel => addEvent(panel, 'scroll', syncScroll));
        body.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', syncScroll));
        syncScroll();
        if (trigger.dataset.menuSection === 'groups') body.querySelector('[data-tab="groups"]').click();
        else highlightRow(focusedService);

        async function save() {
            const button = node.querySelector('.ovk-diag-action button');
            if (button.classList.contains('lagged')) return;
            LoaderUtils.showInButton(button, { theme: 'baw' });
            button.setAttribute('aria-busy', 'true');
            button.setAttribute('aria-label', tr('save'));
            status.textContent = '';
            let saved = false;
            const data = new FormData();
            data.set('hash', vkify.getCsrf());
            services.querySelectorAll('input:checked').forEach(input => data.set(input.name, 'on'));
            try {
                const response = await fetch('/settings?act=lMenu', {
                    method: 'POST',
                    body: data,
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    credentials: 'same-origin'
                });
                const contentType = response.headers.get('content-type') || '';
                if (contentType.includes('application/json')) {
                    const result = await response.json();
                    if (!response.ok || !result.success) throw new Error(result.flash?.title || tr('error_1'));
                } else {
                    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
                    if (!response.ok || doc.querySelector('script[data-flash-type="err"]')) throw new Error(tr('error_1'));
                    if (!doc.querySelector('script[data-flash-type="succ"]')) throw new Error(tr('error_1'));
                }

                saved = true;
                const page = await fetch('/settings?act=interface', { credentials: 'same-origin' });
                if (!page.ok) throw new Error(tr('error_1'));
                const doc = new DOMParser().parseFromString(await page.text(), 'text/html');
                const fresh = doc.querySelector('#side_bar_menu');
                const current = document.querySelector('#side_bar_menu');
                if (!fresh || !current) throw new Error(tr('error_1'));
                current.replaceWith(fresh);
                decorateSidebar();
                modal.close();
            } catch (error) {
                if (saved) {
                    window.location.reload();
                    return;
                }
                status.textContent = error.message || tr('error_1');
                LoaderUtils.restoreButton(button);
                button.removeAttribute('aria-busy');
                button.removeAttribute('aria-label');
            }
        }
    }
})();
