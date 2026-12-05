const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const routerScript = fs.readFileSync(path.join(__dirname, '../res/js/core/router.js'), 'utf8');
const vkifyScript = fs.readFileSync(path.join(__dirname, '../res/js/core/common.js'), 'utf8');
const bootstrapScript = fs.readFileSync(path.join(__dirname, '../res/js/core/static_bootstrap.js'), 'utf8');
const interactionEntry = fs.readFileSync(path.join(__dirname, '../res/js/core/interaction_entry.js'), 'utf8');
const origin = 'http://router.test';
const assets = '/themepack/vkify16/test/resource';

function pageHtml(body, assets = '') {
    return `<!doctype html><html><head><title>Test</title>
        <meta name="vkify-router" content="vkify16"><meta name="csrf" value="token">${assets}
        </head><body><div class="page_header"></div><div class="appbar"></div>
        <div class="page_body">${body}</div><div class="upLeftErrors"></div></body></html>`;
}

function headerHtml(userId, name = '', count = 0) {
    return `<div class="page_header"><div class="page_header_inner">
        <a class="home_button" href="/">Home</a>
        <div class="home_search" id="search_box"><input type="search"></div>
        <div class="home_navigation">${userId ? `
            <div id="top_notify_btn_div"><span class="top_notify_count">${count}</span></div>
            <div class="top_nav_audio" id="headerMusicLinkDiv">
                <a id="headerMusicBtn"></a>
                <div id="top_audio_player"><button class="top_audio_player_play"></button><span class="top_audio_player_title"></span></div>
            </div>` : ''}</div>
        <div class="end_navigation">${userId ? `<span id="userMenuName">${name}</span>` : '<a href="/login">Log in</a>'}</div>
    </div></div>`;
}

function pageWithHeader(body, userId, name = '', count = 0) {
    return pageHtml(body)
        .replace('<div class="page_header"></div>', headerHtml(userId, name, count))
        .replace('</body>', `<script id="_js_ep_script">window.openvk = { current_id: ${userId} };</script></body>`);
}

test.beforeEach(async ({ page }) => {
    await page.route(`${origin}/start`, route => route.fulfill({ contentType: 'text/html', body: pageHtml('old page') }));
    await page.route(`${origin}${assets}/js/core/common.js`, route => route.fulfill({ contentType: 'application/javascript', body: vkifyScript }));
    await page.goto(`${origin}/start`);
    await page.addScriptTag({ url: `${origin}${assets}/js/core/common.js` });
    await page.evaluate(() => {
        Object.assign(window.vkify, { ready: () => {}, onPageLifecycle: () => {}, runPageLifecycle: async () => {} });
        window.setBaseTitle = title => { document.title = title; };
        window.makeError = message => {
            const error = document.createElement('div');
            error.textContent = message;
            document.querySelector('.upLeftErrors').appendChild(error);
        };
        window.u = target => {
            const nodes = typeof target === 'string' ? Array.from(document.querySelectorAll(target)) : (target ? [target] : []);
            return {
                nodes, length: nodes.length,
                on: () => {},
                html(value) {
                    if (value === undefined) return nodes[0]?.innerHTML;
                    nodes.forEach(node => { node.innerHTML = value; });
                },
                attr(name, value) {
                    if (value === undefined) return nodes[0]?.getAttribute(name);
                    nodes.forEach(node => node.setAttribute(name, value));
                },
                addClass: name => nodes.forEach(node => node.classList.add(name)),
                removeClass: name => nodes.forEach(node => node.classList.remove(name)),
                remove: () => nodes.forEach(node => node.remove()),
                append: html => nodes.forEach(node => node.insertAdjacentHTML('beforeend', html)),
            };
        };
    });
    await page.addScriptTag({ content: routerScript });
});

test('router Back targets only a known page entry and restores it through popstate', async ({ page }) => {
    expect(await page.evaluate(() => router.canNavigateBack())).toBe(false);
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('next page')
    }));
    await page.evaluate(() => router.route({ url: '/next' }));
    expect(await page.evaluate(() => ({
        canGoBack: router.canNavigateBack(),
        target: history.state.vkify.back.url,
        kind: history.state.vkify.kind
    }))).toEqual({ canGoBack: true, target: `${origin}/start`, kind: 'page' });
    expect(await page.evaluate(() => router.navigateBack())).toBe(true);
    await expect(page).toHaveURL(`${origin}/start`);
    await expect(page.locator('.page_body')).toContainText('old page');
    expect(await page.evaluate(() => router.canNavigateBack())).toBe(false);
});

test('the group action menu opens Statistics through the AJAX router', async ({ page }) => {
    const template = fs.readFileSync(path.join(__dirname, '../tpl/Group/View.latte'), 'utf8');
    const markup = template.match(/<a href="\/club\{\$club->getId\(\)\}\/stats"[^>]*>\{_statistics\}<\/a>/)[0]
        .replace('{$club->getId()}', '1').replace('{_statistics}', 'Statistics');
    await page.route(`${origin}/club1/stats`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('Group statistics')
    }));
    await page.addScriptTag({ path: path.resolve(__dirname, '../../../Web/static/js/node_modules/umbrellajs/umbrella.min.js') });
    await page.addScriptTag({ content: routerScript });
    await page.evaluate(link => {
        window.statsNavigationMarker = true;
        document.querySelector('.page_body').innerHTML = `<div id="profile_actions_tooltip">${link}</div>`;
    }, markup);
    await page.getByRole('link', { name: 'Statistics' }).dispatchEvent('click');
    await expect(page).toHaveURL(`${origin}/club1/stats`);
    await expect(page.locator('.page_body')).toContainText('Group statistics');
    expect(await page.evaluate(() => window.statsNavigationMarker)).toBe(true);
});

test('router Back skips UI history entries instead of reopening a modal URL', async ({ page }) => {
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('next page')
    }));
    await page.evaluate(() => {
        router.updateHistory('/start?w=photo1', { kind: 'ui' });
        router.updateHistory('/start?w=photo2', { kind: 'ui' });
    });
    await page.evaluate(() => router.route('/next'));
    expect(await page.evaluate(() => history.state.vkify.back)).toMatchObject({
        url: `${origin}/start`, steps: 3
    });
    expect(await page.evaluate(() => router.navigateBack())).toBe(true);
    await expect(page).toHaveURL(`${origin}/start`);
    await expect(page.locator('.page_body')).toContainText('old page');
});

test('waits for styles and scripts before swapping and executes scripts against the new page', async ({ page }) => {
    let releaseScript;
    let releaseStyle;
    const scriptGate = new Promise(resolve => { releaseScript = resolve; });
    const styleGate = new Promise(resolve => { releaseStyle = resolve; });
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('new page<script src="/assets/packages/static/next.js"></script>', '<link rel="stylesheet" data-vkify-route-style="next" href="/assets/packages/static/next.css">'),
    }));
    await page.route(`${origin}/assets/packages/static/next.js`, async route => {
        await scriptGate;
        await route.fulfill({ contentType: 'application/javascript', body: 'window.scriptPage = document.querySelector(".page_body").textContent;' });
    });
    await page.route(`${origin}/assets/packages/static/next.css`, async route => {
        await styleGate;
        await route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' });
    });

    await page.evaluate(() => { window.routeResult = router.route({ url: '/next' }); });
    await expect.poll(() => page.locator('link[rel="preload"]').count()).toBe(2);
    await expect(page.locator('.page_body')).toHaveText('old page');
    expect(page.url()).toBe(`${origin}/start`);
    releaseScript();
    await expect.poll(() => page.locator('link[rel="preload"]').count()).toBe(1);
    await expect(page.locator('.page_body')).toHaveText('old page');
    releaseStyle();
    expect(await page.evaluate(() => window.routeResult)).toMatchObject({ committed: true });
    await expect(page.locator('.page_body')).toContainText('new page');
    expect(await page.evaluate(() => window.scriptPage)).toContain('new page');
});

test('reports failed assets and loads new versions on a later visit', async ({ page }) => {
    let fail = true;
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml(`new page<script src="/assets/packages/static/next.js${fail ? '' : '?v=2'}"></script>`, `<link rel="stylesheet" data-vkify-route-style="next" href="/assets/packages/static/next.css${fail ? '' : '?v=2'}">`),
    }));
    await page.route(`${origin}/assets/packages/static/next.js**`, route => fail ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: 'window.scriptLoaded = true;' }));
    await page.route(`${origin}/assets/packages/static/next.css**`, route => fail ? route.abort() : route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' }));
    await page.route(`${origin}/other`, route => route.fulfill({ contentType: 'text/html', body: pageHtml('other page') }));

    expect(await page.evaluate(() => router.route({ url: '/next' }))).toMatchObject({ committed: true });
    await expect(page.locator('.upLeftErrors div')).toHaveCount(2);
    await expect(page.locator('.upLeftErrors')).toContainText('Failed to load script:');
    await expect(page.locator('.upLeftErrors')).toContainText('Failed to load style:');
    expect(await page.evaluate(() => router.managedStyleLinks.has('next'))).toBe(false);
    expect(await page.evaluate(() => stManager.has('/assets/packages/static/next.js'))).toBe(false);
    fail = false;
    await page.evaluate(() => router.route({ url: '/other' }));
    await page.evaluate(() => router.route({ url: '/next' }));
    expect(await page.evaluate(() => window.scriptLoaded)).toBe(true);
    await expect(page.locator('link[data-vkify-route-style="next"]')).toHaveCount(1);
});

test('waits for assets when restoring a cached page', async ({ page }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(`${origin}/assets/packages/static/cached.css`, async route => {
        await gate;
        await route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' });
    });
    await page.evaluate(html => {
        router._pageCacheSet(`${location.origin}/cached`, html);
        window.routeResult = router.route({ url: '/cached', history: 'none' });
    }, pageHtml('cached page', '<link rel="stylesheet" data-vkify-route-style="cached" href="/assets/packages/static/cached.css">'));
    await expect(page.locator('link[rel="preload"]')).toHaveCount(1);
    await expect(page.locator('.page_body')).toHaveText('old page');
    release();
    expect(await page.evaluate(() => window.routeResult)).toMatchObject({ committed: true });
    await expect(page.locator('.page_body')).toHaveText('cached page');
});

test('restores content-editable composers once with their current text on back navigation', async ({ page }) => {
    const contentEditableScript = fs.readFileSync(path.join(__dirname, '../../../Web/static/js/content-editable.js'), 'utf8');
    await page.evaluate(() => {
        document.querySelector('.page_body').innerHTML = `
            <form id="composer"><div class="content-editable-wrap">
                <textarea id="first" name="text" class="small-textarea content-editable-fallback" placeholder="Write"></textarea>
            </div></form>
            <div class="content-editable-wrap">
                <textarea id="second" class="content-editable-fallback"></textarea>
            </div>
            <div id="standalone" class="content-editable" contenteditable="true">Standalone</div>`;
    });
    await page.addScriptTag({ content: contentEditableScript });
    await expect(page.locator('#composer .content-editable')).toHaveCount(1);
    await page.evaluate(() => {
        document.querySelector('#first')._contentEditable.setText('Draft <&>\n[id1|Name]');
        document.querySelector('#second')._contentEditable.setText('Second draft');
    });
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('next page'),
    }));

    expect(await page.evaluate(() => router.route({ url: '/next' }))).toMatchObject({ committed: true });
    await page.goBack();
    await expect(page.locator('#composer .content-editable')).toHaveCount(1);
    await expect(page.locator('.page_body .content-editable')).toHaveCount(3);
    await expect.poll(() => page.evaluate(() => document.querySelector('#first')?._contentEditable?.getText()))
        .toBe('Draft <&>\n[id1|Name]');
    expect(await page.evaluate(() => document.querySelector('#second').value)).toBe('Second draft');
    expect(await page.evaluate(() => new FormData(document.querySelector('#composer')).get('text')))
        .toBe('Draft <&>\n[id1|Name]');
    await expect(page.locator('#standalone')).toHaveText('Standalone');

    await page.locator('#composer .content-editable').fill('Updated draft');
    await page.goForward();
    await expect(page.locator('.page_body')).toHaveText('next page');
    await page.goBack();
    await expect(page.locator('#composer .content-editable')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.querySelector('#first')?._contentEditable?.getText()))
        .toBe('Updated draft');
    expect(await page.evaluate(() => new FormData(document.querySelector('#composer')).get('text')))
        .toBe('Updated draft');
});

test('waits for module scripts and executes them after the swap', async ({ page }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('module page<script type="module" src="/assets/packages/static/module.js"></script>'),
    }));
    await page.route(`${origin}/assets/packages/static/module.js`, async route => {
        await gate;
        await route.fulfill({ contentType: 'application/javascript', body: 'window.modulePage = document.querySelector(".page_body").textContent;' });
    });
    await page.evaluate(() => { window.routeResult = router.route({ url: '/next' }); });
    await expect(page.locator('link[rel="modulepreload"]')).toHaveCount(1);
    await expect(page.locator('.page_body')).toHaveText('old page');
    release();
    expect(await page.evaluate(() => window.routeResult)).toMatchObject({ committed: true });
    expect(await page.evaluate(() => window.modulePage)).toContain('module page');
});

test('replaces a managed stylesheet when its URL changes', async ({ page }) => {
    await page.route(`${origin}/first`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('first', '<link rel="stylesheet" data-vkify-route-style="shared" href="/assets/packages/static/first.css">'),
    }));
    await page.route(`${origin}/second`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('second', '<link rel="stylesheet" data-vkify-route-style="shared" href="/assets/packages/static/second.css">'),
    }));
    await page.route(`${origin}/assets/packages/static/*.css`, route => route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' }));
    await page.evaluate(() => router.route({ url: '/first' }));
    await page.evaluate(() => router.route({ url: '/second' }));
    await expect(page.locator('link[data-vkify-route-style="shared"]')).toHaveAttribute('href', `${origin}/assets/packages/static/second.css`);
});

test('loads declared source files on the destination page and preserves the declaration on Back', async ({ page }) => {
    await page.addScriptTag({ content: bootstrapScript });
    const file = `${assets}/js/social/route-test.js`;
    await page.route(`${origin}${file}`, route => route.fulfill({
        contentType: 'application/javascript',
        body: `window.routeInitializations = (window.routeInitializations || 0) + 1;
            window.routeBootText = document.querySelector('.page_body').textContent;`,
    }));
    await page.route(`${origin}/feature`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('feature page', '<meta name="vkify-route-files" content="js/social/route-test.js">'),
    }));
    await page.route(`${origin}/other`, route => route.fulfill({ contentType: 'text/html', body: pageHtml('other page') }));
    expect(await page.evaluate(() => stManager.has('js/social/route-test.js'))).toBe(false);
    await page.evaluate(() => router.route('/feature'));
    expect(await page.evaluate(() => window.routeBootText)).toBe('feature page');
    await page.evaluate(() => router.route('/other'));
    await page.goBack();
    await expect(page.locator('.page_body')).toHaveText('feature page');
    expect(await page.evaluate(() => window.routeInitializations)).toBe(1);
    expect(await page.evaluate(() => router._routeFiles)).toEqual(['js/social/route-test.js']);
});

test('shares one stylesheet between route and dialog owners', async ({ page }) => {
    const href = '/assets/packages/static/shared.css';
    await page.route(`${origin}${href}`, route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.route(`${origin}/feature`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('feature page', `<link rel="stylesheet" data-vkify-route-style="shared" href="${href}">`),
    }));
    await page.evaluate(href => stManager.add({ url: href, owner: 'dialog' }), href);
    await page.evaluate(() => router.route('/feature'));
    const link = page.locator('link[href$="/shared.css"]');
    await expect(link).toHaveCount(1);
    await page.evaluate(() => router.route('/start'));
    await expect(link).toHaveCount(1);
    await page.evaluate(() => stManager.release('dialog'));
    await expect(link).toHaveCount(0);
});

test('does not report a failed preload if the stylesheet mounts successfully', async ({ page }) => {
    const href = '/assets/packages/static/profile.css';
    let requests = 0;
    await page.route(`${origin}${href}`, route => {
        requests++;
        return route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' });
    });
    for (const path of ['/profile', '/groups']) {
        await page.route(`${origin}${path}`, route => route.fulfill({
            contentType: 'text/html',
            body: pageHtml(path, `<link rel="stylesheet" data-vkify-route-style="profile" href="${href}">`),
        }));
    }
    await page.evaluate(() => {
        localStorage.setItem('vkify_debug', '1');
        stManager.preload = async () => { throw new Error('preload failed'); };
        return router.route('/profile');
    });
    await expect(page.locator('.page_body')).toHaveCSS('color', 'rgb(255, 0, 0)');
    const sameLink = await page.evaluate(async () => {
        const before = document.querySelector('[data-vkify-route-style="profile"]');
        await router.route('/groups');
        return before === document.querySelector('[data-vkify-route-style="profile"]');
    });
    expect(sameLink).toBe(true);
    expect(requests).toBe(1);
    await expect(page.locator('.upLeftErrors')).toBeEmpty();
});

test('requests a full load when navigation changes the asset scope', async ({ page }) => {
    await page.evaluate(() => { document.body.dataset.vkifyAssetScope = 'guest'; });
    await page.route(`${origin}/member`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('Member').replace('<body>', '<body data-vkify-asset-scope="member">'),
    }));
    expect(await page.evaluate(() => router.route('/member'))).toMatchObject({ fullLoad: true });
    await expect(page.locator('.page_body')).toHaveText('old page');
});

test('marks a cold picker busy immediately and does not open it twice', async ({ page }) => {
    await page.evaluate(() => {
        document.querySelector('.page_body').innerHTML = '<form><button type="button" id="__photoAttachment">Attach</button></form>';
        window.openCount = 0;
        window.PhotoPicker = class { open() { window.openCount++; } };
        window.u = node => ({ closest: selector => node.closest(selector) });
        stManager.add = () => new Promise(resolve => { window.finishPickerLoad = resolve; });
    });
    await page.addScriptTag({ content: interactionEntry });
    const trigger = page.getByRole('button', { name: 'Attach' });
    await trigger.dispatchEvent('click');
    await expect(trigger).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('body')).toHaveClass(/vkify-interaction-loading/);
    await trigger.dispatchEvent('click');
    await page.evaluate(() => window.finishPickerLoad());
    await expect(trigger).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('body')).not.toHaveClass(/vkify-interaction-loading/);
    expect(await page.evaluate(() => window.openCount)).toBe(1);
});

test('runs grouped scripts in order and reuses their readiness for callbacks', async ({ page }) => {
    const first = `${assets}/js/first.js`;
    const second = `${assets}/js/second.js`;
    await page.route(`${origin}${first}`, route => route.fulfill({
        contentType: 'application/javascript', body: `window.order = ['first'];`,
    }));
    await page.route(`${origin}${second}`, route => route.fulfill({
        contentType: 'application/javascript', body: `window.order.push('second');`,
    }));
    const results = await page.evaluate(async urls => {
        await stManager.add(urls, () => window.order.push('initial'));
        const later = stManager.add(urls, () => window.order.push('async'), true);
        stManager.add(urls, () => window.order.push('cached'));
        await later;
        return window.order;
    }, [first, second]);
    expect(results).toEqual(['first', 'second', 'initial', 'cached', 'async']);
});

test('does not rerun a source module that threw during evaluation', async ({ page }) => {
    const url = `${assets}/js/broken.js`;
    await page.route(`${origin}${url}`, route => route.fulfill({
        contentType: 'application/javascript',
        body: `window.moduleAttempts = (window.moduleAttempts || 0) + 1; throw new Error('broken module');`,
    }));
    const result = await page.evaluate(async url => {
        const add = () => stManager.add({ url, module: true }).then(() => true, () => false);
        return { first: await add(), second: await add(), attempts: window.moduleAttempts };
    }, url);
    expect(result).toEqual({ first: false, second: false, attempts: 1 });
});

test('keeps deferred styles in cascade order across navigation', async ({ page }) => {
    await page.evaluate(() => {
        document.head.insertAdjacentHTML('beforeend', `
            <meta id="vkify-css-slot-feed">
            <meta id="vkify-css-slot-likes">
            <style>.page_body { color: green; }</style>`);
    });

    let failed = true;
    let requests = 0;
    await page.route(`${origin}/assets/packages/static/css/likes.css`, route => {
        requests++;
        return failed ? route.abort() : route.fulfill({ contentType: 'text/css', body: '.page_body { color: red; }' });
    });
    expect(await page.evaluate(() => stManager.add({ url: '/assets/packages/static/css/likes.css', id: 'vkify-style-likes' }).then(() => false, () => true))).toBe(true);
    await expect(page.locator('#vkify-style-likes')).toHaveCount(0);
    failed = false;
    expect(await page.evaluate(async () => {
        const first = stManager.add({ url: '/assets/packages/static/css/likes.css', id: 'vkify-style-likes' });
        const second = stManager.add({ url: '/assets/packages/static/css/likes.css', id: 'vkify-style-likes' });
        const shared = first === second;
        await Promise.all([first, second]);
        return shared;
    })).toBe(true);
    expect(requests).toBe(2);

    await page.route(`${origin}/feed`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('feed', '<link rel="stylesheet" data-vkify-route-style="feed" href="/assets/packages/static/feed.css">'),
    }));
    await page.route(`${origin}/assets/packages/static/feed.css`, route => route.fulfill({ contentType: 'text/css', body: '.page_body { color: blue; }' }));
    expect(await page.evaluate(() => router.route('/feed'))).toMatchObject({ committed: true });
    await expect(page.locator('link[data-vkify-route-style="feed"] + #vkify-css-slot-feed')).toHaveCount(1);
    await expect(page.locator('#vkify-style-likes + #vkify-css-slot-likes')).toHaveCount(1);
    await expect(page.locator('.page_body')).toHaveCSS('color', 'rgb(0, 128, 0)');

    expect(await page.evaluate(() => router.route('/start'))).toMatchObject({ committed: true });
    await expect(page.locator('link[data-vkify-route-style="feed"]')).toHaveCount(0);
    await expect(page.locator('#vkify-style-likes')).toHaveCount(1);
    expect(requests).toBe(2);
});

test('keeps component CSS below mobile, iOS, and theme overrides regardless of load order', async ({ page }) => {
    const colors = { 'dialog-example': 'red', 'route-example': 'orange', ios: 'blue', dark_mode: 'purple', 2018: 'green' };
    await page.route(`${origin}${assets}/css/**`, route => {
        const name = new URL(route.request().url()).pathname.split('/').pop().slice(0, -4);
        return route.fulfill({ contentType: 'text/css', body: `.page_body { color: ${colors[name]}; }` });
    });
    await page.evaluate(() => {
        document.head.insertAdjacentHTML('beforeend', `
            <meta id="vkify-css-slot-components">
            <style id="vkify-mobile-css">.page_body { color: black; }</style>
            <meta id="vkify-css-slot-ios">
            <meta id="vkify-css-slot-dark_mode">
            <meta id="vkify-css-slot-2018">`);
    });
    await page.evaluate(async () => {
        await stManager.add({ url: 'css/core/2018.css', id: '2018-mode-css', owner: '2018-mode-css' });
        await stManager.add({ url: 'css/core/dark_mode.css', id: 'dark-mode-css', owner: 'dark-mode-css' });
        await stManager.add({ url: 'css/core/ios.css', id: 'ios-css' });
        await stManager.add({ url: 'css/dialog-example.css', id: 'dialog-example' });
    });
    await page.route(`${origin}/styled`, route => route.fulfill({
        contentType: 'text/html',
        body: pageHtml('styled', `<link rel="stylesheet" data-vkify-route-style="route-example" href="${assets}/css/route-example.css">`),
    }));
    expect(await page.evaluate(() => router.route('/styled'))).toMatchObject({ committed: true });
    await expect(page.locator('head > #dialog-example + [data-vkify-route-style="route-example"] + #vkify-css-slot-components')).toHaveCount(1);
    await expect(page.locator('.page_body')).toHaveCSS('color', 'rgb(0, 128, 0)');

    await page.evaluate(() => stManager.release('2018-mode-css'));
    await expect(page.locator('.page_body')).toHaveCSS('color', 'rgb(128, 0, 128)');
    await page.evaluate(() => stManager.release('dark-mode-css'));
    await expect(page.locator('.page_body')).toHaveCSS('color', 'rgb(0, 0, 255)');
});

test('keeps the music control attached while refreshing the rest of the header', async ({ page }) => {
    await page.evaluate(header => {
        document.querySelector('.page_header').outerHTML = header;
        window.openvk = { current_id: 1 };
        document.querySelector('#search_box input').value = 'current search';
        const music = document.querySelector('#headerMusicLinkDiv');
        const player = document.querySelector('#top_audio_player');
        player.dataset.currentTrackId = '42';
        player.querySelector('.top_audio_player_title').textContent = 'Playing';
        player.querySelector('button').addEventListener('click', () => { window.playerClicks = (window.playerClicks || 0) + 1; });
        window.originalMusic = music;
        window.originalPlayer = player;
        window.headerRemovals = [];
        new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.removedNodes) {
                    if (node === music || node.contains(music)) window.headerRemovals.push(node);
                }
            }
        }).observe(document.querySelector('.page_header'), { childList: true, subtree: true });
    }, headerHtml(1, 'Old name', 1));
    await page.route(`${origin}/next`, route => route.fulfill({
        contentType: 'text/html', body: pageWithHeader('new page', 1, 'New name', 5),
    }));

    expect(await page.evaluate(() => router.route({ url: '/next' }))).toMatchObject({ committed: true });
    expect(await page.evaluate(() => document.querySelector('#headerMusicLinkDiv') === window.originalMusic)).toBe(true);
    expect(await page.evaluate(() => document.querySelector('#top_audio_player') === window.originalPlayer)).toBe(true);
    expect(await page.evaluate(() => window.headerRemovals.length)).toBe(0);
    await expect(page.locator('.top_audio_player_title')).toHaveText('Playing');
    await expect(page.locator('#userMenuName')).toHaveText('New name');
    await expect(page.locator('.top_notify_count')).toHaveText('5');
    await expect(page.locator('#search_box input')).toHaveValue('current search');
    await page.locator('.top_audio_player_play').dispatchEvent('click');
    expect(await page.evaluate(() => window.playerClicks)).toBe(1);

    expect(await page.evaluate(() => router.route({ url: '/start', history: 'none' }))).toMatchObject({ committed: true });
    expect(await page.evaluate(() => document.querySelector('#top_audio_player') === window.originalPlayer)).toBe(true);
    expect(await page.evaluate(() => window.headerRemovals.length)).toBe(0);
});

test('replaces the header when the account or available controls change', async ({ page }) => {
    await page.evaluate(header => {
        document.querySelector('.page_header').outerHTML = header;
        window.openvk = { current_id: 1 };
        window.originalPlayer = document.querySelector('#top_audio_player');
    }, headerHtml(1, 'First account'));
    await page.route(`${origin}/second`, route => route.fulfill({
        contentType: 'text/html', body: pageWithHeader('second account', 2, 'Second account'),
    }));
    await page.route(`${origin}/logged-out`, route => route.fulfill({
        contentType: 'text/html', body: pageWithHeader('logged out', 0),
    }));
    await page.route(`${origin}/logged-in`, route => route.fulfill({
        contentType: 'text/html', body: pageWithHeader('logged in', 1, 'First account'),
    }));
    await page.route(`${origin}/restricted`, route => route.fulfill({
        contentType: 'text/html',
        body: pageWithHeader('restricted', 1).replace(headerHtml(1), headerHtml(0)),
    }));

    await page.evaluate(() => router.route({ url: '/second' }));
    await expect(page.locator('#userMenuName')).toHaveText('Second account');
    expect(await page.evaluate(() => document.querySelector('#top_audio_player') === window.originalPlayer)).toBe(false);
    await page.evaluate(() => router.route({ url: '/logged-out' }));
    await expect(page.locator('#top_audio_player')).toHaveCount(0);
    await expect(page.locator('.end_navigation')).toContainText('Log in');
    await page.evaluate(() => router.route({ url: '/logged-in' }));
    await expect(page.locator('#top_audio_player')).toHaveCount(1);
    await expect(page.locator('#userMenuName')).toHaveText('First account');
    await page.evaluate(() => router.route({ url: '/restricted' }));
    await expect(page.locator('#top_audio_player')).toHaveCount(0);
});

test('a superseded navigation cannot swap the page after its assets load', async ({ page }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(`${origin}/slow`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('slow page<script src="/assets/packages/static/slow.js"></script>'),
    }));
    await page.route(`${origin}/assets/packages/static/slow.js`, async route => {
        await gate;
        await route.fulfill({ contentType: 'application/javascript', body: 'window.slowScript = true;' }).catch(() => {});
    });
    await page.route(`${origin}/fast`, route => route.fulfill({ contentType: 'text/html', body: pageHtml('fast page') }));

    await page.evaluate(() => { window.slowResult = router.route({ url: '/slow' }); });
    await expect(page.locator('link[rel="preload"]')).toHaveCount(1);
    expect(await page.evaluate(() => router.route({ url: '/fast' }))).toMatchObject({ committed: true });
    release();
    expect(await page.evaluate(() => window.slowResult)).toMatchObject({ aborted: true });
    await expect(page.locator('.page_body')).toHaveText('fast page');
    expect(page.url()).toBe(`${origin}/fast`);
    expect(await page.evaluate(() => window.slowScript)).toBeUndefined();
});

test('apps stylesheet is reused between list and play routes and released elsewhere', async ({ page }) => {
    const href = '/themepack/vkify16/test/resource/css/social/apps.css';
    const link = `<link rel="stylesheet" href="${href}" data-vkify-route-style="apps">`;
    await page.route(`${origin}${href}`, route => route.fulfill({ contentType: 'text/css', body: '.apps_page { color: red; }' }));
    await page.route(`${origin}/apps**`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('apps list', link),
    }));
    await page.route(`${origin}/app1`, route => route.fulfill({
        contentType: 'text/html', body: pageHtml('app play', link),
    }));

    expect(await page.evaluate(() => router.route({ url: '/apps?act=list' }))).toMatchObject({ committed: true });
    await expect(page.locator('link[data-vkify-route-style="apps"]')).toHaveCount(1);
    expect(await page.evaluate(() => router.route({ url: '/app1' }))).toMatchObject({ committed: true });
    await expect(page.locator('link[data-vkify-route-style="apps"]')).toHaveCount(1);
    await expect(page.locator('.page_body')).toContainText('app play');
    expect(await page.evaluate(() => router.route({ url: '/start' }))).toMatchObject({ committed: true });
    await expect(page.locator('link[data-vkify-route-style="apps"]')).toHaveCount(0);
});
