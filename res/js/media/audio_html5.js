// ovk-equiv: Web/static/js/al_music.js (HTML5/DASH playback engine)
(function () {
'use strict';

class AudioPlayerHTML5 {
    constructor(callbacks = {}, { initialVolume = 1 } = {}) {
        this.callbacks = callbacks;
        this.audio = document.createElement('audio');
        this.dashPlayer = window.dashjs?.MediaPlayer?.().create?.() || null;
        this._fading = false;
        this._pausing = false;
        this._fadeTimer = null;
        this._fadeGen = 0;
        this._targetVolume = clampVolume(initialVolume);
        this._pendingSeek = null;

        this.audio.volume = this._targetVolume;
        this._bindEvents();
    }

    _bindEvents() {
        const audio = this.audio;
        audio.addEventListener('timeupdate', () => this.callbacks.onTimeUpdate?.());
        audio.addEventListener('loadedmetadata', () => {
            if (this._pendingSeek !== null) {
                const target = this._pendingSeek;
                this._pendingSeek = null;
                try {
                    audio.currentTime = target;
                } catch {}
            }
            this.callbacks.onLoadedMetadata?.();
        });
        audio.addEventListener('progress', () => this.callbacks.onProgress?.());
        audio.addEventListener('volumechange', () => {
            if (this._fading) return;
            if (!audio.muted) this._targetVolume = clampVolume(audio.volume);
            this.callbacks.onVolumeChange?.();
        });
        audio.addEventListener('play', () => this.callbacks.onPlay?.());
        audio.addEventListener('pause', () => this.callbacks.onPause?.());
        audio.addEventListener('ended', (event) => this.callbacks.onEnded?.(event));
        audio.addEventListener('error', (event) => this.callbacks.onError?.(event));
    }

    load(url, keys = {}) {
        this._cancelFade(true);
        this._pendingSeek = null;
        if (this.dashPlayer) {
            this.dashPlayer.initialize(this.audio, url, false);
            this.dashPlayer.setProtectionData({
                'org.w3.clearkey': { clearkeys: keys || {} }
            });
        } else if (url) {
            this.audio.src = url;
            this.audio.load?.();
        }
    }

    async play() {
        this._pausing = false;
        this._cancelFade(true);
        for (const el of document.querySelectorAll('audio')) {
            if (el !== this.audio && !el.paused) el.pause();
        }
        const target = this._targetVolume;
        if (!this.audio.muted && target > 0) {
            this._fadeVolume(false, target);
        }
        await this.audio.play();
    }

    pause() {
        this._cancelFade(true);
        if (this.audio.paused) {
            this._pausing = false;
            return;
        }
        const target = this._targetVolume;
        if (this.audio.muted || target <= 0) {
            this._pausing = false;
            this.audio.pause();
            this.callbacks.onPause?.();
            return;
        }
        this._pausing = true;
        this._fadeVolume(true, target, () => {
            this._pausing = false;
            this.audio.pause();
            this.callbacks.onPause?.();
        });
    }

    stop() {
        this._pausing = false;
        this._cancelFade(true);
        this._pendingSeek = null;
        this.audio.pause();
        try {
            this.audio.currentTime = 0;
        } catch {}
    }

    seek(seconds) {
        const target = Math.max(0, Number(seconds) || 0);
        if (this.audio.readyState >= 1) {
            this._pendingSeek = null;
            try {
                this.audio.currentTime = target;
            } catch {}
        } else {
            this._pendingSeek = target;
            try {
                this.audio.currentTime = target;
            } catch {}
        }
    }

    setVolume(value) {
        this._cancelFade(false);
        const clamped = clampVolume(value);
        this._targetVolume = clamped;
        this.audio.volume = clamped;
    }

    getVolume() {
        return this.audio.muted ? 0 : this._targetVolume;
    }

    setMuted(muted) {
        this.audio.muted = Boolean(muted);
    }

    isMuted() {
        return Boolean(this.audio.muted);
    }

    setLoop(loop) {
        this.audio.loop = Boolean(loop);
    }

    isLoop() {
        return Boolean(this.audio.loop);
    }

    isPaused() {
        return Boolean(this.audio.paused || this._pausing);
    }

    getCurrentTime() {
        return Number(this.audio.currentTime) || 0;
    }

    getDuration() {
        const duration = Number(this.audio.duration);
        return Number.isFinite(duration) && duration > 0 ? duration : 0;
    }

    getBufferedEnd() {
        const buffered = this.audio.buffered;
        if (!buffered || buffered.length === 0) return 0;
        try {
            return buffered.end(buffered.length - 1);
        } catch {
            return 0;
        }
    }

    _cancelFade(restoreVolume) {
        this._fadeGen++;
        if (this._fadeTimer) {
            clearInterval(this._fadeTimer);
            this._fadeTimer = null;
        }
        if (this._fading) {
            this._fading = false;
            if (restoreVolume) {
                this.audio.volume = this._targetVolume;
            }
        }
    }

    _fadeVolume(down, targetVolume, onDone) {
        const gen = ++this._fadeGen;
        const step = 0.03;
        const interval = 15;
        this._fading = true;
        this.audio.volume = down ? targetVolume : 0;

        this._fadeTimer = setInterval(() => {
            if (gen !== this._fadeGen) {
                clearInterval(this._fadeTimer);
                this._fadeTimer = null;
                return;
            }
            let done = false;
            if (down) {
                const next = Math.max(0, this.audio.volume - step);
                this.audio.volume = next;
                done = next <= 0;
            } else {
                const next = Math.min(targetVolume, this.audio.volume + step);
                this.audio.volume = next;
                done = next >= targetVolume;
            }
            if (done) {
                clearInterval(this._fadeTimer);
                this._fadeTimer = null;
                this._fading = false;
                this.audio.volume = targetVolume;
                onDone?.();
            }
        }, interval);
    }
}

function clampVolume(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 1;
    return Math.max(0, Math.min(1, num));
}

window.AudioPlayerHTML5 = AudioPlayerHTML5;

})();
