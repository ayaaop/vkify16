// ovk-equiv: Web/static/js/messages/components/message.js (AudioAttachment markup)
// Normalizes upstream IM audio-track markup to the site player structure so
// the shared audio styles work on it (see .devin/adapting_messages.md).

// Upstream IM renders .playIcon empty; the site player template ships SVG
// glyphs that the stylesheet toggles via .paused / .nowPlaying.
const PLAY_GLYPHS =
    '<svg class="audio_row__cover_icon" width="24" height="24" aria-hidden="true"><use href="#audio-cover"/></svg>' +
    '<svg class="playGlyph" viewBox="0 0 24 24"><use href="#play-24"/></svg>' +
    '<svg class="pauseGlyph" viewBox="0 0 24 24"><use href="#pause-24"/></svg>';

function normalizePlayer(player) {
    for (const [selector, classes] of [
        ['.audioEntry', ['audio_row']],
        ['.audioEntryWrapper', ['audio_row__inner']],
        ['.playerButton', ['audio_row__cover']],
        ['.status', ['audio_row__performer_title']],
        ['.performer', ['audio_row__performers']],
        ['.title', ['audio_row__title']],
        ['.mini_timer', ['audio_row__info']],
        ['.nobold', ['audio_row__duration']],
        ['.buttons', ['audio_acts']],
    ]) {
        player.querySelector(selector)?.classList.add(...classes);
    }
    const icon = player.querySelector('.playerButton .playIcon');
    if (icon && !icon.querySelector('.playGlyph')) {
        icon.innerHTML = PLAY_GLYPHS;
    }
    const add = player.querySelector('.buttons .add-icon');
    if (add && !add.querySelector('.audio_glyph')) {
        add.innerHTML = '<svg class="audio_glyph" aria-hidden="true"><use href="#audio-row-add"/></svg>';
    }
    const download = player.querySelector('.buttons .download-icon');
    if (download && !download.querySelector('.audio_glyph')) {
        download.innerHTML =
            '<svg class="audio_glyph audio_download_glyph_classic" viewBox="0 0 16 16" aria-hidden="true"><use href="#download-outline-16"/></svg>' +
            '<svg class="audio_glyph audio_download_glyph_2018" viewBox="0 0 24 24" aria-hidden="true"><use href="#download-24"/></svg>';
    }
    player.querySelectorAll('.selectableTrack').forEach(normalizeTrack);
}

function normalizeTrack(track) {
    let rail = track.querySelector(':scope > .selectableTrackRail');
    let played = track.querySelector(':scope > .selectableTrackPlayed');
    let slider = track.querySelector(':scope > .slider');
    let loadProgress = track.querySelector(':scope > .selectableTrackLoadProgress');
    const wrap = track.querySelector(':scope > .selectableTrackSlider');

    const hint = track.querySelector(':scope > .audio_player_hint');
    const expected = [rail, loadProgress, played, slider, hint].filter(Boolean);
    const children = [...track.children];
    if (
        !wrap
        && rail && played && slider
        && children.length === expected.length
        && children.every((el, i) => el === expected[i])
        && !rail.firstChild && !played.firstChild
        && (!loadProgress || loadProgress.querySelector(':scope > .load_bar'))
    ) {
        return;
    }

    // Repair path: gather the pieces wherever a Preact diff left them.
    if (!rail) {
        rail = document.createElement('div');
        rail.className = 'selectableTrackRail';
    }
    rail.replaceChildren();

    slider = slider || track.querySelector('.slider');
    if (!played) {
        played = document.createElement('div');
        played.className = 'selectableTrackPlayed';
        const percent = slider && /([\d.]+)%/.exec(slider.style.left || '');
        if (percent) {
            played.style.width = `${percent[1]}%`;
        }
    }
    played.replaceChildren();

    loadProgress = loadProgress || track.querySelector('.selectableTrackLoadProgress');
    if (loadProgress && !loadProgress.querySelector('.load_bar')) {
        const bar = track.querySelector('.load_bar');
        if (bar) {
            loadProgress.appendChild(bar);
        }
    }

    track.replaceChildren(...[rail, loadProgress, played, slider, hint].filter(Boolean));
}

export function installAudioNormalizer() {
    if (typeof MutationObserver === 'undefined' || !document.body) {
        return;
    }

    const collect = mutations => {
        const players = new Set();
        for (const mutation of mutations) {
            const player = mutation.target.nodeType === Node.ELEMENT_NODE
                ? mutation.target.closest('.msg-attach-audio-player')
                : null;
            if (player) {
                players.add(player);
            }
            mutation.addedNodes.forEach(node => {
                if (node.nodeType !== Node.ELEMENT_NODE) {
                    return;
                }
                if (node.matches('.msg-attach-audio-player')) {
                    players.add(node);
                }
                node.querySelectorAll('.msg-attach-audio-player').forEach(el => players.add(el));
            });
        }
        players.forEach(normalizePlayer);
    };

    new MutationObserver(collect).observe(document.body, { childList: true, subtree: true });
    document.querySelectorAll('.msg-attach-audio-player').forEach(normalizePlayer);
}
