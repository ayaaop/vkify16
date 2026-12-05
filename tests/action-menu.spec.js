const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '../res/js/ui/ui_common.js'), 'utf8');
const menuStyles = fs.readFileSync(path.join(__dirname, '../res/css/ui/ui_common.css'), 'utf8');
const corePath = path.join(__dirname, '../res/js/core/common.js');

test.beforeEach(async ({ page }) => {
    await page.setContent(`
        <style>
            .ui_actions_menu { display: none; }
            .ui_actions_menu_wrap { width: 100px; height: 40px; }
        </style>
        <div id="portal" class="ui_actions_menu_wrap">
            <button>Portal</button><div class="ui_actions_menu">Menu</div>
        </div>
        <div id="local" class="ui_actions_menu_wrap" data-action-menu-inline>
            <button>Local</button><div class="ui_actions_menu">Menu</div>
        </div>
    `);
    await page.addScriptTag({ path: corePath });
    await page.evaluate(() => {
        window.isMobile = () => false;
        document.querySelector('#portal .ui_actions_menu').showPopover = undefined;
    });
    await page.addScriptTag({ content: script });
});

test('blocks portaled hover and toggle while dimmed, but permits local menus', async ({ page }) => {
    await page.evaluate(() => {
        document.body.classList.add('dimmed');
        const portal = document.querySelector('#portal');
        uiActionsMenu.show(portal, null, { appendParentCls: 'body' });
        uiActionsMenu.toggle(portal, true, { appendParentCls: 'body' });
        uiActionsMenu.show(document.querySelector('#local'));
    });
    await expect(page.locator('.ui_actions_menu_dummy_wrap')).toHaveCount(0);
    await expect(page.locator('#portal')).not.toHaveClass(/shown/);
    await expect(page.locator('#local')).toHaveClass(/shown/);
});

test('does not open a delayed portal if a message box becomes active', async ({ page }) => {
    await page.evaluate(() => {
        uiActionsMenu.show(document.querySelector('#portal'), null, { appendParentCls: 'body', delay: 100 });
        document.body.classList.add('dimmed');
    });
    await page.waitForTimeout(150);
    await expect(page.locator('.ui_actions_menu_dummy_wrap')).toHaveCount(0);
    await expect(page.locator('#portal')).not.toHaveClass(/shown/);
});

test('blocks reopening an existing portal and permits closing and reopening after dimming', async ({ page }) => {
    await page.evaluate(() => {
        const portal = document.querySelector('#portal');
        uiActionsMenu.show(portal, null, { appendParentCls: 'body' });
        document.body.classList.add('dimmed');
        uiActionsMenu.toggle(portal, false, { immediate: true });
    });
    const dummy = page.locator('.ui_actions_menu_dummy_wrap');
    await expect(dummy).not.toHaveClass(/shown/);

    await page.evaluate(() => {
        uiActionsMenu.show(document.querySelector('#portal'));
        uiActionsMenu.show(document.querySelector('.ui_actions_menu_dummy_wrap'));
        uiActionsMenu.toggle(document.querySelector('#portal'), true);
        uiActionsMenu.toggle(document.querySelector('.ui_actions_menu_dummy_wrap'), true);
    });
    await expect(dummy).not.toHaveClass(/shown/);
    await expect(page.locator('#portal')).not.toHaveClass(/shown/);

    await page.evaluate(() => {
        document.body.classList.remove('dimmed');
        uiActionsMenu.show(document.querySelector('#portal'));
    });
    await expect(dummy).toHaveClass(/shown/);
});

test('blocks mobile click-to-open for a portaled menu while dimmed', async ({ page }) => {
    await page.evaluate(() => {
        window.isMobile = () => true;
        document.body.classList.add('dimmed');
        document.querySelector('#portal').dataset.appendParentCls = 'body';
    });
    await page.locator('#portal button').dispatchEvent('click');
    await expect(page.locator('.ui_actions_menu_dummy_wrap')).toHaveCount(0);
    await expect(page.locator('#portal')).not.toHaveClass(/shown/);
});

test('rapid hover keeps both menus above their cards without moving form controls', async ({ page }) => {
    await page.addStyleTag({ content: menuStyles + '\n.ui_actions_menu { transition: none !important; }' });
    await page.evaluate(() => {
        document.body.innerHTML = `
            <form style="position:relative; z-index:0; height:44px; overflow:hidden">
                <div id="first" class="ui_actions_menu_wrap">
                    <button type="button">First</button>
                    <div class="ui_actions_menu"><input name="as_group" value="on"></div>
                </div>
            </form>
            <div style="position:relative; z-index:10; min-height:100px">
                <div id="second" style="margin-left:300px" class="ui_actions_menu_wrap">
                    <button type="button">Second</button>
                    <div class="ui_actions_menu">Second menu</div>
                </div>
            </div>`;
    });

    const state = await page.evaluate(() => {
        const first = document.querySelector('#first');
        const second = document.querySelector('#second');
        uiActionsMenu.show(first, null, { align: 'left' });
        uiActionsMenu.hide(first);
        uiActionsMenu.show(second, null, { align: 'left' });
        const menu = first.querySelector('.ui_actions_menu');
        const rect = menu.getBoundingClientRect();
        return {
            bothOpen: document.querySelectorAll(':popover-open').length === 2,
            firstIsOnTop: menu.contains(document.elementFromPoint(rect.left + 10, rect.bottom - 5)),
            groupValue: new FormData(first.closest('form')).get('as_group'),
        };
    });
    expect(state).toEqual({ bothOpen: true, firstIsOnTop: true, groupValue: 'on' });
    await expect(page.locator('#first .ui_actions_menu')).toBeHidden();
    await expect(page.locator('#second .ui_actions_menu:popover-open')).toHaveCount(1);
});

test('dismisses background popovers when a modal takes over, and permits menus inside it', async ({ page }) => {
    await page.addStyleTag({ content: menuStyles });
    await page.evaluate(() => {
        const wrap = document.querySelector('#local');
        delete wrap.dataset.actionMenuInline;
        uiActionsMenu.toggle(wrap, true);
        document.body.classList.add('dimmed');
    });
    await expect(page.locator('#local')).not.toHaveClass(/shown/);
    await page.evaluate(() => {
        const modal = document.createElement('div');
        modal.className = 'ovk-msg-all';
        document.body.append(modal);
        const wrap = document.querySelector('#local');
        modal.append(wrap);
        uiActionsMenu.toggle(wrap, true);
    });
    await expect(page.locator('#local .ui_actions_menu:popover-open')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('#local .ui_actions_menu:popover-open')).toHaveCount(0);
});

test('uses the inline fallback when popovers are unavailable', async ({ page }) => {
    await page.evaluate(() => {
        const wrap = document.querySelector('#local');
        delete wrap.dataset.actionMenuInline;
        wrap.querySelector('.ui_actions_menu').showPopover = undefined;
        uiActionsMenu.toggle(wrap, true);
    });
    await expect(page.locator('#local')).toHaveClass(/shown/);
    await expect(page.locator('#local')).not.toHaveClass(/ui_actions_menu_top_layer/);
});

test('opens a cloned menu in the top layer instead of using the requested portal', async ({ page }) => {
    await page.addStyleTag({ content: menuStyles });
    await page.evaluate(() => {
        const wrap = document.querySelector('#portal');
        const template = wrap.querySelector('.ui_actions_menu');
        template.id = 'menu-template';
        document.body.append(template);
        uiActionsMenu.show(wrap, null, { menuId: template.id, appendParentCls: 'body' });
    });
    await expect(page.locator('#portal > .ui_actions_menu:popover-open')).toBeVisible();
    await expect(page.locator('.ui_actions_menu_dummy_wrap')).toHaveCount(0);
    await expect(page.locator('#menu-template')).toBeHidden();
});

test('keeps expanding controls inline even with popover support', async ({ page }) => {
    await page.evaluate(() => uiActionsMenu.toggle(document.querySelector('#local'), true));
    await expect(page.locator('#local')).toHaveClass(/shown/);
    await expect(page.locator('#local > .ui_actions_menu')).not.toHaveAttribute('popover');
});

test('preserves intentional upward placement and zero spacing', async ({ page }) => {
    await page.addStyleTag({ content: menuStyles });
    const placement = await page.evaluate(() => {
        const wrap = document.querySelector('#local');
        delete wrap.dataset.actionMenuInline;
        wrap.classList.add('ui_actions_menu_top');
        wrap.style.marginTop = '250px';
        wrap.style.setProperty('--ui-actions-menu-distance', '0px');
        uiActionsMenu.toggle(wrap, true, { align: 'left' });
        return wrap.querySelector('button').getBoundingClientRect().top
            - wrap.querySelector('.ui_actions_menu').getBoundingClientRect().bottom;
    });
    expect(Math.abs(placement)).toBeLessThan(1);
});
