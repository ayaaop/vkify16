(function () {
    window.vkifyRouteFiles = root => Array.from(root.querySelectorAll('meta[name="vkify-route-files"]'))
        .flatMap(node => node.content.trim().split(/\s+/))
        .filter(file => /^js\/(?:composer|media|navigation|settings|social|ui)\/[\w-]+\.js$/.test(file));

    const files = vkifyRouteFiles(document);
    const preloads = Promise.all(files.map(file => stManager.preload(file).catch(() => {})));

    window.vkifyStaticReady = (async () => {
        if (document.readyState === 'loading') {
            await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
        }
        for (const node of document.querySelectorAll('script[src]')) {
            stManager.adopt(node).catch(() => {});
        }
        for (const node of document.querySelectorAll('link[rel="stylesheet"][href]:not([data-vkify-route-style])')) {
            const owner = node.id === 'vkify-style-square_avatars' ? 'square_avatars'
                : ['dark-mode-css', '2018-mode-css'].includes(node.id) ? node.id : 'shared';
            stManager.adopt(node, { owner }).catch(() => {});
        }
        await preloads;
        for (const file of files) {
            await stManager.add(file).catch(vkify.warn);
        }
    })();
})();
