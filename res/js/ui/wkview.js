// ovk-equiv: Web/static/js/al_wall.js (PostViewer)
vkify.once('wkview', () => {
    PostViewer.prototype.createMsgbox = function () {
        const template = u(`
        <div class="ovk-photo-view-dimmer post_popup_modal">
            <div class="ovk-photo-view-overlay ovk-photo-view-overlay-right"></div>
            <div class="ovk-modal-video-window">
                <div id="video_top_controls_wrapper">
                    <div id="video_top_controls">
                        <div id="ovk-photo-close" class="video_top_button video_top_close" role="button" tabindex="0" aria-label="${tr('close')}">
                            <div class="video_close_icon"></div>
                            <svg class="video_top_svg mobileonly" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><use href="#cancel-24"></use></svg>
                        </div>
                        <span class="video_viewer_title mobileonly">${tr('post')}</span>
                        <div class="video_top_button post_nav_btn post_nav_back" role="button" tabindex="0" aria-label="${tr('paginator_back')}">
                            <svg class="video_top_svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><use href="#chevron-left-outline-24"></use></svg>
                        </div>
                        <div class="video_top_button post_nav_btn post_nav_next" role="button" tabindex="0" aria-label="${tr('paginator_next')}">
                            <svg class="video_top_svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><use href="#chevron-right-outline-24"></use></svg>
                        </div>
                    </div>
                </div>
                <div class="page_block post_viewer_page">
                    <div class="photo_viewer_wrapper">
                        <div id="itemContent"><div class="pr pr_medium"><div class="pr_bt"></div><div class="pr_bt"></div><div class="pr_bt"></div></div></div>
                    </div>
                    <div class="ovk-post-details">
                        <div id="itemContentComments" class="ovk-modal-details"></div>
                    </div>
                </div>
            </div>
            <div id="move_back" class="post_nav post_nav_left post_nav_back"><div class="post_nav_arrow"></div></div>
            <div id="move_next" class="post_nav post_nav_right post_nav_next"><div class="post_nav_arrow"></div></div>
        </div>
        `);

        this.modal = new CMessageBox({
            title: '',
            close_on_buttons: false,
            custom_template: template,
        });

        this.modal.getNode().find('.post_viewer_page')
            .addClass('ovk-msg-all')
            .attr('data-id', this.modal.id);

        this.modal.getNode().find('#ovk-photo-close, .ovk-photo-view-overlay').on('click', () => this.close());
        this.modal.getNode().find('.post_nav_back').on('click', (e) => { e.preventDefault(); this.slide(-1); });
        this.modal.getNode().find('.post_nav_next').on('click', (e) => { e.preventDefault(); this.slide(1); });

        this.modal.getNode().on('click', (e) => {
            const link = e.target && typeof e.target.closest === 'function' ? e.target.closest('.sort_link') : null;
            if (!link) return;
            e.preventDefault();
            e.stopPropagation();

            const sort = new URL(link.href, location.href).searchParams.get('sort');
            const postId = this.currentId || this.context.id;
            if (!sort || !postId) return;

            CMessageBox.toggleLoader(true);
            this._downloadPage(postId, new URLSearchParams({ sort }))
                .then((htmls) => {
                    const it = this.items[postId];
                    if (it) {
                        it.html = htmls[0];
                        it.cached = htmls[1];
                    }
                    this._updFrame({ html: htmls[0], cached: htmls[1] });
                })
                .catch((err) => console.error(err))
                .finally(() => CMessageBox.toggleLoader(false));
        });
    };

    PostViewer.prototype._updFrame = function (item, details_only = false) {
        this.modal.getNode().removeClass('viewer-deleted');
        if (item && item.deleted == true) {
            this.modal.getNode().addClass('viewer-deleted');
        }

        if (details_only || item != null) {
            this.modal.getNode().find('#itemContentComments').html(item.cached);
        }

        const idx = item && item.id ? this.itemsOrder.indexOf(item.id) : this.currentIndex;
        const loadable = this._isLoadable();
        const canPrev = idx > 0 || (loadable && this.context.offset > 0);
        const canNext = (idx > -1 && idx < this.count - 1)
            || (loadable && this.context.offset + this.context.perPage < (this.totalItemsCount || 0));
        this.modal.getNode().find('.post_nav_back').nodes.forEach((el) => el.classList.toggle('shown', canPrev));
        this.modal.getNode().find('.post_nav_next').nodes.forEach((el) => el.classList.toggle('shown', canNext));

        if (item && (this.currentId != item.id)) {
            this.modal.getNode().find('#itemContent').html(item.html);

            const post = this.modal.getNode().find('#itemContent > .post').first();
            if (!post.length) {
                setClickableHeightForEls(this.modal.getNode(), this.modal.getNode().find('.ovk-photo-view-overlay').nodes, '.photo_viewer_wrapper', -50);
                return;
            }

            post.addClass('in-window');

            const authorLink = post.find('.post_author .author').first();
            const authorName = authorLink.length ? authorLink.textContent : '';
            const authorUrl = authorLink.length ? authorLink.attr('href') : '';
            const authorAva = post.find('.post-avatar').first();
            const authorAvaSrc = authorAva.length ? authorAva.src : null;
            const dateLink = post.find('.post_date .post_link').first();
            const dates = dateLink.length ? dateLink.textContent : '';
            const postUrl = dateLink.length ? dateLink.attr('href') : '';

            if (authorAvaSrc) {
                this.modal.getNode().find('.itemAuthorAva').attr('src', authorAvaSrc).attr('style', '');
            } else {
                this.modal.getNode().find('.itemAuthorAva').attr('src', null).attr('style', 'display:none');
            }
            this.modal.getNode().find('.itemAuthorName a').html(escapeHtml(authorName));
            this.modal.getNode().find('.itemAuthorName a').attr('href', authorUrl);
            this.modal.getNode().find('.itemPostTime').html(escapeHtml(dates));
            this.modal.getNode().find('.itemPostTime').attr('href', postUrl);

            const likeWrap = post.find('.post_full_like_wrap').last();
            this.modal.getNode().find('#itemContentActions').html(likeWrap.length ? likeWrap.outerHTML : '');
        }

        setClickableHeightForEls(this.modal.getNode(), this.modal.getNode().find('.ovk-photo-view-overlay').nodes, '.photo_viewer_wrapper', -50);
    };

    PostViewer.openById = async function (event, id) {
        if (event != null) {
            event.preventDefault();
            event.stopPropagation();
        }

        CMessageBox.toggleLoader(true);

        try {
            const msg = new PostViewer();
            msg.setContext({
                type: 'wall',
                offset: 0,
                id: id,
            });
            const offset = await msg._resolveOffset(id.split('_')[0], id.split('_')[1], 'wall.get');
            msg.context.offset = offset;

            const [htmls] = await Promise.all([
                msg._downloadPage(id),
                msg.loadWallContext(),
            ]);

            CMessageBox.toggleLoader(false);

            msg.open();

            const it = msg.items[id];
            if (it == null) {
                msg._updFrame({
                    id: id,
                    html: htmls[0],
                    cached: htmls[1],
                });
                makeError(tr('post_display_error_switching_unavailable'));
            } else {
                it.html = htmls[0];
                it.cached = htmls[1];
                await msg.selectItemByApiId(id);
            }
        } catch (e) {
            CMessageBox.toggleLoader(false);
            console.error(e);
        }
    };

});
