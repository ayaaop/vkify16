(function () {
    const audio = document.querySelector('audio[data-manifest]');
    if (!audio || !window.dashjs) return;
    const player = dashjs.MediaPlayer().create();
    player.initialize(audio, audio.dataset.manifest, false);
    player.setProtectionData({ 'org.w3.clearkey': { clearkeys: JSON.parse(audio.dataset.keys) } });
})();
