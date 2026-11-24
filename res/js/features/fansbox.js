// ovk-equiv: Web/static/js/al_wall.js (LikersWindow)
(function () {
    const Hb = window.Handlebars;

    const likersEmptyTpl = Hb.compile(
        `<div class="content_page_error">
            <img class="icon" src="{{icon_src}}" alt="{{description}}" loading="lazy"/>
            <span class="text">
                <div class="description">{{description}}</div>
            </span>
        </div>`
    );

    function renderLikersEmptyState() {
        const description = tr('liked_by_x_people', 0)
            || tr('no_data_description')
            || tr('no_data')
            || 'No data';
        return likersEmptyTpl({
            icon_src: vkify.resourceUrl('icons/no_posts.svg'),
            description,
        });
    }

    function normalizeAvatarUrl(url) {
        if (!url) return window.vkify?.resourceUrl?.('camera_200.png') || '';
        if (url.includes('camera_200.png') && window.vkify?.resourceUrl) {
            return window.vkify.resourceUrl('camera_200.png');
        }
        return url;
    }

    class VkifyLikersWindow {
        constructor() {
            this.modal = null;
            this.type = null;
            this.id = null;
            this.totalCount = 0;
            this.loadedCount = 0;
            this.offset = 0;
            this.perPage = 25;
            this.loadingMore = false;
        }

        async _loadLikers(offset = 0) {
            const apiType = this.type === 'wall' ? 'post' : this.type;
            const [owner_id, item_id] = String(this.id || '').split('_');
            return await window.OVKAPI.call('likes.getList', {
                type: apiType,
                owner_id,
                item_id,
                extended: 1,
                offset,
                count: this.perPage,
            });
        }

        _renderFanRow(item) {
            const rawName = `${item.first_name || ''} ${item.last_name || ''}`.trim();
            const displayName = escapeHtml(typeof ovk_proc_strtr === 'function' ? ovk_proc_strtr(rawName, 50) : rawName);
            const fullName = escapeHtml(rawName);
            const ava = escapeHtml(normalizeAvatarUrl(item.photo_100 || item.photo_50));
            const onlineCls = item.online ? ' online' : '';
            return `<div class="fans_fan_row inl_bl" id="fans_fan_row${item.id}">`
                + `<div class="fans_fanph_wrap">`
                + `<a class="fans_fan_ph${onlineCls}" href="/id${item.id}">`
                + `<img class="fans_fan_img" src="${ava}" alt="${fullName}" loading="lazy">`
                + `</a>`
                + `</div>`
                + `<div class="fans_fan_name">`
                + `<a class="fans_fan_lnk" href="/id${item.id}" title="${fullName}">${displayName}</a>`
                + `</div>`
                + `</div>`;
        }

        _appendItems(resp) {
            const items = Array.isArray(resp?.items) ? resp.items : [];
            this.offset += items.length;
            this.loadedCount += items.length;
            this.totalCount = Number(resp?.count) || 0;

            const node = this.modal?.getNode();
            if (!node?.length) return;

            const countNode = node.find('.ui_tab_count').first();
            if (countNode) countNode.textContent = this.totalCount || '';

            const rowsEl = node.find('#wk_likes_rows').first();
            if (rowsEl && items.length) {
                rowsEl.insertAdjacentHTML('beforeend', items.map(item => this._renderFanRow(item)).join(''));
            } else if (this.totalCount === 0 && this.loadedCount === 0) {
                const contentEl = node.find('#wk_likes_content').first();
                if (contentEl && !contentEl.querySelector('.content_page_error')) {
                    contentEl.insertAdjacentHTML('beforeend', renderLikersEmptyState());
                }
            }

            node.find('#wk_likes_more_link').remove();
            if (this.loadedCount < this.totalCount && items.length > 0) {
                node.find('#wk_likes_content').append(
                    `<a id="wk_likes_more_link" class="button button_gray button_wide show_more">${escapeHtml(tr('show_more'))}</a>`
                );
            }
        }

        async _loadMore() {
            if (this.loadingMore || this.loadedCount >= this.totalCount) return;
            this.loadingMore = true;
            const moreBtn = this.modal?.getNode()?.find('#wk_likes_more_link').first();
            if (moreBtn) moreBtn.classList.add('lagged');
            try {
                const res = await this._loadLikers(this.offset);
                this._appendItems(res);
            } catch {
                if (moreBtn) moreBtn.classList.remove('lagged');
            } finally {
                this.loadingMore = false;
            }
        }

        static async byTypeAndId(event, type, id) {
            if (event) event.preventDefault();
            if (!vkify.requireAuth()) return;

            window.tooltips?.hideAll?.();
            CMessageBox.toggleLoader(true);

            const win = new VkifyLikersWindow();
            win.type = type;
            win.id = id;

            try {
                const res = await win._loadLikers(0);
                const count = Number(res?.count) || 0;
                const titleHtml = `<ul class="ui_tabs clear_fix ui_tabs_header ui_tabs_box">`
                    + `<li id="likes_tab_likes">`
                    + `<div class="ui_tab ui_tab_sel">${escapeHtml(tr('liked_verb'))}<span class="ui_tab_count">${count || ''}</span></div>`
                    + `</li>`
                    + `</ul>`;
                const bodyHtml = `<div id="wk_likes_content" class="wk_likes_content">`
                    + `<div id="wk_likes_rows" class="fans_rows clear_fix"></div>`
                    + `</div>`;

                win.modal = new CMessageBox({
                    title: titleHtml,
                    body: bodyHtml,
                    unique_name: 'likeAsWin',
                });

                const modalNode = win.modal.getNode();
                if (!modalNode?.length) return;
                modalNode.addClass('vkify_likes_box');

                modalNode.on('click', '#wk_likes_more_link', (e) => {
                    e.preventDefault();
                    win._loadMore();
                });

                const diagBody = modalNode.find('.ovk-diag-body').first();
                if (diagBody) {
                    diagBody.addEventListener('scroll', () => {
                        if (win.loadingMore || win.loadedCount >= win.totalCount) return;
                        if (diagBody.scrollTop + diagBody.clientHeight >= diagBody.scrollHeight - 120) {
                            win._loadMore();
                        }
                    }, { passive: true });
                }

                win._appendItems(res);
            } catch {
                fastError?.(tr('error'));
            } finally {
                CMessageBox.toggleLoader(false);
            }
        }
    }

    LikersWindow.byTypeAndId = VkifyLikersWindow.byTypeAndId;
})();
