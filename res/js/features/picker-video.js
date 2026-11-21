// ovk-equiv: Web/static/js/al_wall.js (__videoAttachment)
import { videoPlatformLabel } from './composer-attachments.js';
import { DEFAULT_PER_PAGE, getPreRenderedHTML, buildVideoUploadButtons, buildSearchUI } from './picker-core.js';

const tr = window.tr;
const formatRelativeTime = (timestamp) => {
    if (!timestamp) return '';
    const now = Math.floor(Date.now() / 1000), diff = now - timestamp;
    if (diff < 60) return tr('time_just_now');
    if (diff < 3600) return tr('time_minutes_ago', Math.floor(diff / 60));
    const d = new Date(timestamp * 1000), today = new Date(), yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return tr('time_today');
    if (d.toDateString() === yesterday.toDateString()) return tr('time_yesterday');
    try { return d.toLocaleDateString(document.documentElement.lang, { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch { return d.toLocaleDateString(); }
};

export const VideoAdapter = {
    title: tr('selecting_video'),
    width: '631px',
    supportsClubToggle: true,
    perPage: DEFAULT_PER_PAGE,
    emptyMessage: tr('no_videos'),
    rowsClass: 'video_items_list',

    buildBody(preRendered) {
        const { itemsHTML, emptyHTML } = getPreRenderedHTML(preRendered, VideoAdapter.emptyMessage, VideoAdapter.rowsClass, 'video');
        return `<div id="video_choose_box" class="attachment_selector">
            ${buildVideoUploadButtons()}
            <div class="video_subtab_pane video_subtab_pane_all">
                <div class="videos_choose_search">
                    ${buildSearchUI('search_for_videos')}
                </div>
                <div class="picker-content video_choose_content">
                    <div class="picker-items">${itemsHTML || emptyHTML}</div>
                </div>
            </div>
        </div>`;
    },

    setupHandlers(picker) {
        const node = picker.msgbox.getNode();

        node.on('click', '.picker-upload-btn, .picker-upload-external-btn', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const tab = u(e.currentTarget).attr('data-upload-tab') || 'file';
            const clubId = picker.club !== 0 && !picker.viewingUser ? Math.abs(picker.club) : 0;
            if (tab === 'file') {
                const child = window.openVideoUploadDialog?.(picker.form, e, clubId, 'select-file', null, {
                    returnToPicker: true,
                    onReturn: () => picker.resume(),
                    onComplete: () => picker.complete()
                });
                if (child) picker.suspendUnderChild(child);
            } else {
                const child = window.openVideoUploadDialog?.(picker.form, e, clubId, tab, null, {
                    returnToPicker: true,
                    onReturn: () => picker.resume(),
                    onComplete: () => picker.complete()
                });
                picker.suspendUnderChild(child);
            }
        });

        node.on('click', '.picker-items .video_item', (e) => {
            if (!window.isMobile?.() || u(e.target).closest('.picker-item-attach, .picker-item-select').length) return;
            e.preventDefault();
            e.stopPropagation();
            const row = u(e.target).closest('[data-picker-id]');
            picker.handleItemSelect(row, row.attr('data-picker-id'), e);
        });
    },

    // biome-ignore lint/correctness/noUnusedFunctionParameters: interface
    async fetch(picker, signal) {
        const params = {
            extended: 1,
            count: VideoAdapter.perPage,
            offset: picker.page * VideoAdapter.perPage
        };

        const videos = picker.query
            ? await window.OVKAPI.call('video.search', { ...params, q: picker.query })
            : await window.OVKAPI.call('video.get', { ...params, owner_id: picker.getOwnerId() });

        if (!videos) return null;

        return {
            items: (videos.items || []).map(v => ({ ...v, _profiles: videos.profiles, _groups: videos.groups })),
            hasMore: (picker.page + 1) * VideoAdapter.perPage < videos.count
        };
    },

    renderItem(picker, video) {
        const baseId = `${video.owner_id}_${video.id}`;
        const key = video.access_key || '';
        const fullId = baseId + (key ? `_${key}` : '');
        const pageUrl = baseId + (key ? `?key=${key}` : '');
        const selected = picker.ensureSelected(fullId);
        const thumb = video.image?.[0]?.url || '';
        const author = window.find_author?.(video.owner_id, video._profiles, video._groups);
        const authorName = author ? (author.first_name ? `${author.first_name} ${author.last_name}` : author.name) : 'Unknown';
        const authorUrl = author ? (video.owner_id > 0 ? `/${author.id}` : `/club${Math.abs(video.owner_id)}`) : '#';
        const platform = video.platform || (video.type && video.type !== 0 && video.type !== 'video' ? 'External' : '');
        const durationStr = !platform && video.duration ? fmtTime(video.duration) : '';
        const vw = video.width || video.image?.[0]?.width || 640;
        const vh = video.height || video.image?.[0]?.height || 360;

        return `<div class="video_item ${selected ? 'selected' : ''}" data-picker-id="${fullId}" data-key="${key}" data-page-url="${pageUrl}" data-preview="${thumb}" data-url="${video.player || `/video${baseId}`}" data-title="${escapeHtml(video.title || '')}" data-duration="${escapeHtml(durationStr)}" data-platform="${escapeHtml(platform)}" data-width="${vw}" data-height="${vh}">
            <a class="video_item__thumb_link picker-item-attach" href="javascript:void(0)">
                <div class="video_item_thumb_wrap">
                    <div class="video_item_thumb" style="background-image: url('${thumb}')"></div>
                    <div class="video_item_controls">
                        <div class="video_thumb_label">
                            ${platform ? `<span class="video_thumb_label_item video_thumb_label_platform">${escapeHtml(videoPlatformLabel(platform))}</span>` : ''}
                            ${durationStr ? `<span class="video_thumb_label_item video_thumb_label_duration">${durationStr}</span>` : ''}
                        </div>
                        <div class="media_check_btn_wrap picker-item-select"><div class="media_check_btn"></div></div>
                    </div>
                </div>
            </a>
            <div class="video_item_info">
                <a class="video_item_title picker-item-attach" href="javascript:void(0)" title="${escapeHtml(video.title || '')}">${escapeHtml(video.title || '')}</a>
                <div class="video_item_author"><a class="mem_link" href="${authorUrl}" target="_blank">${escapeHtml(authorName)}</a></div>
                ${video.date ? `<div class="video_item_add_info"><span class="video_item_date_info"><span class="video_item_updated">${formatRelativeTime(video.date)}</span></span></div>` : ''}
            </div>
        </div>`;
    },

    getItemData(row, id) {
        const key = row.attr('data-key') || '';
        return {
            type: 'video',
            id,
            page_url: row.attr('data-page-url') || id,
            key,
            preview: row.attr('data-preview'),
            fullsize_url: row.attr('data-url'),
            title: row.attr('data-title') || '',
            duration: row.attr('data-duration') || '',
            platform: row.attr('data-platform') || '',
            width: Number(row.attr('data-width')) || 640,
            height: Number(row.attr('data-height')) || 360
        };
    }
};
