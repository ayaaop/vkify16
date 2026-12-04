// ovk-equiv: Web/static/js/al_music.js (playersSearcher)
vkify.fetchAudioContext = async function (context, entity, page, { signal, actions, query, type } = {}) {
    const params = new FormData();
    for (const [key, value] of Object.entries({ context, context_entity: entity, page, returnPlayers: 1 })) {
        params.set(key, value);
    }
    if (actions) params.set('vkifyTrackActions', '1');
    if (query) {
        params.set('query', query);
        params.set('type', type || 'by_name');
    }
    return ContentFetcher.postForm('/audios/context', params, {
        signal, responseType: 'document', skipRedirectError: true, validate: response => !response.redirected,
    });
};
