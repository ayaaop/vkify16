// ovk-equiv: Web/static/js/al_feed.js (onFeedSettingsClick)
(function () {
'use strict';

function ignoredSourceRow(template, source, isGroup, list, status) {
    const id = Number(source?.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid ignored source ID');
    const fallback = `${isGroup ? 'club' : 'id'}${id}`;
    const screenName = /^[\w.]+$/.test(source.screen_name || '') ? source.screen_name : fallback;
    const name = source.name || [source.first_name, source.last_name].filter(Boolean).join(' ') || fallback;
    const row = template.cloneNode(true);
    const photo = row.querySelector('.olist_item_photo');
    photo.href = `/${screenName}`;
    if (typeof source.photo_50 === 'string') {
        try {
            const url = new URL(source.photo_50, location.origin);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
                photo.append(ce('img', { src: url.href, alt: '', loading: 'lazy' }));
            }
        } catch (_) {}
    }
    const link = row.querySelector('.olist_item_name');
    link.href = photo.getAttribute('href');
    link.textContent = name;
    const button = row.querySelector('button');
    button.textContent = tr('stop_ignore');
    button.addEventListener('click', async () => {
        if (button.disabled || !vkify.requireAuth()) return;
        button.disabled = true;
        status.textContent = '';
        try {
            const params = isGroup ? { group_ids: String(id) } : { user_ids: String(id) };
            if (await OVKAPI.call('newsfeed.deleteBan', params) !== 1) throw new Error();
            row.remove();
            if (!list.firstElementChild) status.textContent = tr('no_ignores_count');
        } catch (_) {
            status.textContent = tr('error_1');
            button.disabled = false;
        }
    });
    return row;
}

async function onFeedSettingsClick(event, trigger) {
    event.preventDefault();
    if (!vkify.requireAuth() || window.messagebox_stack?.some(box => box.unique_name === 'feed_settings_box')) return;

    const pageState = window.cur;
    try {
        await stManager.add('css/settings/settings.css');
    } catch (error) {
        vkify.warn(error);
        if (trigger.isConnected && window.cur === pageState) NewNotification(tr('error'), error.message, null);
        return;
    }
    if (!trigger.isConnected || window.cur !== pageState
        || window.messagebox_stack?.some(box => box.unique_name === 'feed_settings_box')) return;

    const url = new URL(location.href);
    const pages = Math.max(1, Number(trigger.dataset.pagescount) || 1);
    const page = Math.min(pages, Math.max(1, Number(url.searchParams.get('p')) || 1));
    const alien = url.searchParams.has('with_alien_wall_posts')
        ? Number(url.searchParams.get('with_alien_wall_posts')) === 1
        : feedGetBooleanCookie('with_alien_wall_posts', true);

    const modal = new CMessageBox({
        unique_name: 'feed_settings_box',
        title: tr('feed_settings'),
        buttons: [tr('apply'), tr('close')],
        callbacks: [() => form.requestSubmit(), () => modal.close()],
        close_on_buttons: false,
        body: `<div class="feed_settings_box">
            <div class="ui_tabs clear_fix" role="tablist" data-tab-slider-manual>
                <button type="button" class="ui_tab ui_tab_sel" role="tab" id="feed_settings_main_tab"
                    aria-selected="true" aria-controls="feed_settings_main" data-label="main"></button>
                <button type="button" class="ui_tab" role="tab" id="feed_settings_ignored_tab"
                    aria-selected="false" aria-controls="feed_settings_ignored" data-label="ignored_sources"></button>
                <div class="ui_tabs_slider"></div>
            </div>
            <form role="tabpanel" id="feed_settings_main" aria-labelledby="feed_settings_main_tab">
                <div class="form_group page_padding">
                    <div class="form_field">
                        <label class="form_label" for="feed_settings_page" data-label="start_from_page"></label>
                        <div class="form_data">
                            <input type="number" id="feed_settings_page" name="p" min="1" required>
                        </div>
                    </div>
                    <div class="form_separator"></div>
                    <div class="form_field">
                        <div class="form_label" data-label="content"></div>
                        <div class="form_data">
                            <label class="checkbox">
                                <input type="checkbox" name="return_banned">
                                <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                                <span data-label="show_ignored_sources"></span>
                            </label>
                            <label class="checkbox">
                                <input type="checkbox" name="with_alien_wall_posts">
                                <svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>
                                <span data-label="with_alien_wall_posts"></span>
                            </label>
                        </div>
                    </div>
                </div>
            </form>
            <div role="tabpanel" id="feed_settings_ignored" aria-labelledby="feed_settings_ignored_tab" hidden>
                <div class="olist"></div>
                <template>
                    <div class="olist_item_wrap">
                        <div class="olist_item">
                            <a class="olist_item_photo" tabindex="-1" aria-hidden="true"></a>
                            <a class="olist_item_name"></a>
                            <button class="button" type="button"></button>
                        </div>
                    </div>
                </template>
                <div class="information" role="status"></div>
            </div>
        </div>`
    });
    const dialog = modal.getNode().nodes[0];
    const body = dialog.querySelector('.feed_settings_box');
    dialog.classList.add('ovk-msg-sheet', 'feed_settings_box_layer');
    body.querySelectorAll('[data-label]').forEach(node => { node.textContent = tr(node.dataset.label); });
    const form = body.querySelector('form');
    const footerApply = dialog.querySelector('.ovk-diag-action > button');
    footerApply.classList.add('feed_settings_footer_apply');
    const ignoredPanel = body.querySelector('#feed_settings_ignored');
    const list = ignoredPanel.querySelector('.olist');
    const ignoredRow = ignoredPanel.querySelector('template').content.firstElementChild;
    const status = ignoredPanel.querySelector('[role="status"]');
    const tabs = [...body.querySelectorAll('[role="tab"]')];
    const pageField = form.elements.p;
    const returnBanned = form.elements.return_banned;
    const alienPosts = form.elements.with_alien_wall_posts;
    pageField.max = pages;
    pageField.value = page;
    returnBanned.checked = Number(url.searchParams.get('return_banned')) === 1;
    alienPosts.checked = alien;

    const apply = ce('button', { type: 'button', className: 'ovk-diag-head-apply', 'aria-label': tr('apply') });
    apply.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><use href="#done-outline-24"/></svg>';
    apply.addEventListener('click', () => form.requestSubmit());
    dialog.querySelector('.ovk-diag-head').append(apply);
    const readSettings = () => `${pageField.value}:${returnBanned.checked}:${alienPosts.checked}`;
    const initial = readSettings();
    const updateApply = () => { apply.hidden = form.hidden || readSettings() === initial; };
    form.addEventListener('input', updateApply);
    updateApply();

    form.addEventListener('submit', submitEvent => {
        submitEvent.preventDefault();
        if (Number(url.searchParams.get('posts') ?? 10) !== 10) url.searchParams.set('posts', '10');
        if (pageField.valueAsNumber !== page) url.searchParams.set('p', pageField.value);
        if (returnBanned.checked) url.searchParams.set('return_banned', '1');
        else url.searchParams.delete('return_banned');
        url.searchParams.set('with_alien_wall_posts', alienPosts.checked ? '1' : '0');
        modal.close();
        vkify.navigate(url.href);
    });

    let loading = false;
    let loaded = false;
    async function loadIgnoredSources() {
        if (loading || loaded) return;
        loading = true;
        ignoredPanel.setAttribute('aria-busy', 'true');
        status.textContent = '';
        LoaderUtils.show(status, { size: 'small' });
        try {
            const result = await OVKAPI.call('newsfeed.getBanned', {
                extended: 1, fields: 'screen_name,photo_50'
            });
            if (!Array.isArray(result?.profiles) || !Array.isArray(result.groups)) throw new Error();
            if (!body.isConnected) return;
            list.replaceChildren(
                ...result.profiles.map(source => ignoredSourceRow(ignoredRow, source, false, list, status)),
                ...result.groups.map(source => ignoredSourceRow(ignoredRow, source, true, list, status))
            );
            status.textContent = list.firstElementChild ? '' : tr('no_ignores_count');
            loaded = true;
        } catch (_) {
            const retry = ce('button', { className: 'button', type: 'button', textContent: tr('refresh') });
            retry.addEventListener('click', loadIgnoredSources);
            status.replaceChildren(tr('error_1'), retry);
        } finally {
            loading = false;
            ignoredPanel.removeAttribute('aria-busy');
        }
    }

    function selectTab(tab, animate = true) {
        const showIgnored = tab === tabs[1];
        form.hidden = showIgnored;
        ignoredPanel.hidden = !showIgnored;
        tabs.forEach(node => {
            const selected = node === tab;
            toggleClass(node, 'ui_tab_sel', selected);
            node.setAttribute('aria-selected', String(selected));
            node.tabIndex = selected ? 0 : -1;
        });
        vkify.moveTabSlider(tab.parentElement, tab, animate);
        updateApply();
        if (showIgnored) loadIgnoredSources();
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => selectTab(tab));
        tab.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            tabs[1 - index].focus();
            selectTab(tabs[1 - index]);
        });
    });
    vkify.initTabSliderSafe(body);
    selectTab(tabs[0], false);
}

vkify.bindOnce('feedSettings', () => {
    addEvent(document, 'click', event => {
        const trigger = event.target.closest?.('#__feed_settings_link');
        if (trigger && !event.defaultPrevented) onFeedSettingsClick(event, trigger);
    });
});
})();
