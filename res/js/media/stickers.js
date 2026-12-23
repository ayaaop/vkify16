(function () {
    // ovk-equiv: Web/static/js/stickers.js (openStickerPackModal)
    vkify.openShopStickerPack = async function (link) {
        if (!link.isConnected || link.hasAttribute('aria-busy')) return;
        link.setAttribute('aria-busy', 'true');
        try {
            if (typeof window.openStickerPackModal !== 'function' && document.readyState === 'loading') {
                await new Promise(vkify.ready);
            }
            if (!link.isConnected) return;
            if (typeof window.openStickerPackModal !== 'function') {
                throw new Error('Sticker pack modal is unavailable');
            }
            await window.openStickerPackModal(link.dataset.stickerPack);
        } catch (error) {
            vkify.warn(error);
            if (link.isConnected) window.makeError?.(tr('error'));
        } finally {
            link.removeAttribute('aria-busy');
        }
    };

    const patternImage = '.stickers_pack_pattern img';

    function tintFromSticker(image) {
        const thumb = image.closest('.stickers_pack_thumb');
        if (!thumb || !image.complete) return;
        if (!image.naturalWidth) {
            image.style.visibility = 'hidden';
            return;
        }
        if (thumb.style.getPropertyValue('--stickers_pack_tint')) return;

        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 8;
        const context = canvas.getContext('2d');
        if (!context) return;

        const sums = [0, 0, 0];
        let weight = 0;
        try {
            context.drawImage(image, 0, 0, 8, 8);
            const { data } = context.getImageData(0, 0, 8, 8);
            for (let i = 0; i < data.length; i += 4) {
                const [r, g, b, a] = data.subarray(i, i + 4);
                // Favor opaque, colorful strokes over white edges and backgrounds.
                const sample = a / 255 * (16 + Math.max(r, g, b) - Math.min(r, g, b));
                sums[0] += r * sample;
                sums[1] += g * sample;
                sums[2] += b * sample;
                weight += sample;
            }
        } catch (error) {
            return;
        }
        if (weight) {
            thumb.style.setProperty('--stickers_pack_tint', `rgb(${sums.map(sum => Math.round(sum / weight)).join(' ')})`);
        }
    }

    vkify.bindOnce('stickerPackTint', () => {
        const updateTint = event => {
            if (event.target.matches?.(patternImage)) tintFromSticker(event.target);
        };
        document.addEventListener('load', updateTint, true);
        document.addEventListener('error', updateTint, true);
        vkify.onPage(() => document.querySelectorAll(patternImage).forEach(tintFromSticker));
    });
})();
