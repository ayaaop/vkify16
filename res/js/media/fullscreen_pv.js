(function () {
    vkify.attachFullscreenPhotoControls = function (viewer) {
        const node = viewer.modal.getNode().nodes[0];
        const win = node.querySelector('.ovk-photo-view-window');
        const controls = win?.querySelector('#pv_fs_controls');
        if (!controls || !win.requestFullscreen) {
            win?.querySelector('.photo_top_fullscreen')?.remove();
            return null;
        }
        const speed = controls.querySelector('input[type="range"]');
        const speedLine = controls.querySelector('#pv_fs_slide_speed_line');
        const about = controls.querySelector('#pv_fs_slide_about');
        const info = controls.querySelector('#pv_fs_num');
        let active = false;
        let playing = false;
        let destroyed = false;
        let hideTimer = null;
        let slideTimer = null;
        let suppressEscapeUntil = 0;
        const savedSpeed = Number(localStorage.getItem('vkify.photo.slideSpeed'));
        speed.value = String(savedSpeed >= 1 && savedSpeed <= 15 ? savedSpeed : 5);

        const clearTimers = () => {
            clearTimeout(hideTimer);
            clearTimeout(slideTimer);
            hideTimer = slideTimer = null;
        };
        const schedule = () => {
            clearTimeout(slideTimer);
            if (!active || !playing || viewer.count <= 1) return;
            slideTimer = setTimeout(async () => {
                if (!active || destroyed) return;
                await viewer.slide(1);
                schedule();
            }, Number(speed.value) * 1000);
        };
        const reveal = () => {
            if (!active) return;
            win.classList.add('pv_fs_shown');
            win.classList.remove('pv_fs_nocursor');
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
                if (!active || controls.querySelector('.pv_fs_controls:hover')) return;
                win.classList.remove('pv_fs_shown');
                win.classList.add('pv_fs_nocursor');
            }, 3000);
        };
        const update = () => {
            const multiple = viewer.count > 1;
            info.textContent = multiple ? `${viewer.currentIndex + 1} / ${viewer.totalItemsCount || viewer.count}` : '';
            win.classList.toggle('pv_fs_one', !multiple);
            controls.querySelector('#pv_fs_bottomleft').classList.toggle('pv_fs_slide_on', playing);
            speedLine.style.width = `${(Number(speed.value) - 1) * 100 / 14}%`;
            about.textContent = `${speed.value} s`;
            schedule();
        };
        const onFullscreenChange = () => {
            if (document.fullscreenElement === win) {
                active = true;
                viewer.setMode('pptx');
                win.classList.add('vkify-fs-photo');
                controls.hidden = false;
                update();
                reveal();
            } else if (active) {
                suppressEscapeUntil = performance.now() + 400;
                active = false;
                playing = false;
                clearTimers();
                win.classList.remove('vkify-fs-photo', 'pv_fs_shown', 'pv_fs_nocursor');
                controls.hidden = true;
                if (!destroyed && viewer.modal) viewer.setMode('vk');
            }
        };
        const onKeydown = (e) => {
            if (active && e.key === 'Escape') {
                suppressEscapeUntil = performance.now() + 400;
                e.preventDefault();
                e.stopImmediatePropagation();
                document.exitFullscreen();
                return;
            }
            if (!active || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            if (e.target.closest?.('input, textarea, [contenteditable]')) return;
            e.preventDefault();
            if (viewer.count > 1) viewer.slide(e.key === 'ArrowLeft' ? -1 : 1);
        };
        const onKeyup = (e) => {
            if (e.key === 'Escape' && (active || performance.now() < suppressEscapeUntil)) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        };
        const onMove = (e) => {
            reveal();
            const left = e.clientX < win.getBoundingClientRect().width / 2;
            controls.querySelector('#pv_fs_left').classList.toggle('pv_fs_over', left);
            controls.querySelector('#pv_fs_right').classList.toggle('pv_fs_over', !left);
        };
        document.addEventListener('fullscreenchange', onFullscreenChange);
        document.addEventListener('keydown', onKeydown);
        document.addEventListener('keyup', onKeyup, true);
        win.addEventListener('pointermove', onMove);
        win.querySelector('.pv_photo').addEventListener('click', (e) => {
            if (!active || viewer.count <= 1) return;
            const left = e.clientX < win.getBoundingClientRect().width / 2;
            viewer.slide(left ? -1 : 1);
        });
        controls.addEventListener('pointerleave', reveal);
        win.querySelector('.photo_top_fullscreen').addEventListener('click', async () => {
            try {
                await win.requestFullscreen();
            } catch (err) {
                console.warn('Photo fullscreen unavailable:', err);
            }
        });
        controls.querySelector('#pv_fs_close').addEventListener('click', () => document.exitFullscreen());
        controls.querySelector('#pv_fs_left_wrap').addEventListener('click', () => viewer.slide(-1));
        controls.querySelector('#pv_fs_right_wrap').addEventListener('click', () => viewer.slide(1));
        controls.querySelector('#pv_fs_slide_check').addEventListener('click', () => {
            playing = !playing;
            update();
            reveal();
        });
        speed.addEventListener('input', () => {
            localStorage.setItem('vkify.photo.slideSpeed', speed.value);
            update();
            about.classList.add('highlighted');
            clearTimeout(about._highlightTimer);
            about._highlightTimer = setTimeout(() => about.classList.remove('highlighted'), 3000);
        });
        return {
            update,
            destroy() {
                destroyed = true;
                clearTimers();
                clearTimeout(about._highlightTimer);
                document.removeEventListener('fullscreenchange', onFullscreenChange);
                document.removeEventListener('keydown', onKeydown);
                document.removeEventListener('keyup', onKeyup, true);
                win.removeEventListener('pointermove', onMove);
                controls.removeEventListener('pointerleave', reveal);
                if (document.fullscreenElement === win) document.exitFullscreen();
            }
        };
    };
})();
