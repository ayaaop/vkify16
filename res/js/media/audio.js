// ovk-equiv: Web/static/js/al_music.js (.musicIcon audio actions)
(function () {
'use strict';

u(document).on("click", ".musicIcon.edit-icon", async (e) => {
    const edit = e.currentTarget;
    const row = edit.closest(".audioEmbed");
    const id = Number(row?.dataset.realid);
    if (!Number.isSafeInteger(id) || id <= 0 || !vkify.isLoggedIn()) return;

    const page = window.cur;
    try {
        await stManager.add("css/settings/settings.css");
    } catch (error) {
        vkify.warn(error);
        if (edit.isConnected && window.cur === page) NewNotification(tr("error"), error.message, null);
        return;
    }
    if (!edit.isConnected || window.cur !== page) return;

    const field = (id, label, control) => `<div class="form_field">
        ${id ? `<label class="form_label" for="${id}">${escapeHtml(label)}:</label>` : '<div class="form_label" aria-hidden="true"></div>'}
        <div class="form_data">${control}</div>
    </div>`;
    const checkbox = (name, label) => field(null, null, `<label class="checkbox">
        <input type="checkbox" name="${name}"><span>${escapeHtml(tr(label))}</span>
    </label>`);
    const msg = new CMessageBox({
        title: tr("edit_audio"),
        unique_name: "audio_edit_box",
        body: `<form id="audio_edit" class="form_group label_end">
            ${field("audio_performer_edit", tr("performer"), '<input id="audio_performer_edit" class="text dark" name="performer" type="text" maxlength="256" required>')}
            ${field("audio_title_edit", tr("title"), '<input id="audio_title_edit" class="text dark" name="name" type="text" maxlength="256" required>')}
            <div class="clear_fix"><a id="audio_extra_link" href="#" class="fl_r" aria-controls="audio_extra_edit">${tr("show_more")}</a></div>
            <div id="audio_extra_edit" tabindex="-1" hidden>
                ${field("audio_genre_edit", tr("genre"), '<select id="audio_genre_edit" name="genre" data-vkify-dropdown></select>')}
                ${checkbox("unlisted", "audios_unlisted")}
                ${field("audio_album_edit", tr("album"), '<select id="audio_album_edit" name="album_id" data-vkify-dropdown disabled></select><div class="audio_edit_album_status" role="status"></div>')}
                ${field("audio_lyrics_edit", tr("lyrics"), '<textarea id="audio_lyrics_edit" class="text dark" name="lyrics" maxlength="5000"></textarea>')}
                ${checkbox("explicit", "audios_explicit")}
            </div>
            <div class="audio_edit_status" role="alert" hidden></div>
            <footer class="audio_button_save_wrap clear_fix">
                <button type="button" class="audio_edit_delete button button_light fl_l">${tr("fully_delete_audio")}</button>
                <button id="audio_save_btn" class="button fl_r" type="submit">${tr("save")}</button>
            </footer>
        </form>`
    });
    const node = msg.getNode()?.first();
    if (!node) return;
    node.classList.add("audio_edit_layer");
    const form = node.querySelector("#audio_edit");
    const fields = form.elements;
    const save = form.querySelector("#audio_save_btn");
    const remove = form.querySelector(".audio_edit_delete");
    const status = form.querySelector(".audio_edit_status");
    const album = fields.album_id;
    const currentAlbum = edit.dataset.albumId || "0";
    const currentGenre = row.dataset.genre || "undefined";
    fields.performer.value = edit.dataset.performer || "";
    fields.name.value = edit.dataset.title || "";
    fields.lyrics.value = edit.dataset.lyrics || "";
    fields.explicit.checked = edit.dataset.explicit === "1";
    fields.unlisted.checked = edit.dataset.searchable === "0";
    for (const genre of new Set([...(window.openvk.audio_genres || []), currentGenre])) {
        fields.genre.add(new Option(genre, genre, false, genre === currentGenre));
    }
    album.add(new Option(tr("none"), "0"));
    if (currentAlbum !== "0") album.add(new Option(currentAlbum, currentAlbum, false, true));

    async function loadAlbums() {
        const albumStatus = form.querySelector(".audio_edit_album_status");
        try {
            const result = await window.OVKAPI.call("audio.getAlbums", { count: 100, owner_id: edit.dataset.ownerId });
            if (!Array.isArray(result?.items)) throw new Error();
            if (!node.isConnected) return;
            for (const item of result.items) {
                const value = String(item.id);
                if (value === currentAlbum) album.options[album.selectedIndex].text = item.title;
                else album.add(new Option(item.title, value));
            }
            album.disabled = false;
        } catch {
            albumStatus.textContent = `${tr("album")}: ${tr("error")}`;
        }
    }
    loadAlbums();

    let confirmation;
    const close = () => {
        if (confirmation?.getNode().first()?.isConnected) confirmation.close();
        if (node.isConnected) msg.close();
    };
    window.cur?.destroy?.push(close);

    const more = form.querySelector("#audio_extra_link");
    const extra = form.querySelector("#audio_extra_edit");
    more.addEventListener("click", (event) => {
        event.preventDefault();
        more.hidden = true;
        extra.hidden = false;
        extra.focus({ preventScroll: true });
    });
    form.addEventListener("keydown", (event) => {
        if (event.target.matches('input[type="text"]:not(.selector_input)') && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    async function submit(action, data) {
        if (save.disabled || !node.isConnected) return;
        save.disabled = status.hidden = true;
        remove.disabled = true;
        try {
            const response = await $.ajax({
                type: "POST",
                url: `/audio${id}/action?act=${action}`,
                dataType: "json",
                data: { ...data, hash: vkify.getCsrf() }
            });
            if (!response?.success || (action === "edit" && !response.new_info)) {
                throw new Error(response?.flash?.message || tr("error"));
            }
            const rows = document.querySelectorAll(`.audioEmbed[data-realid="${id}"]`);
            for (const item of rows) {
                if (action === "delete") (item.closest('[data-audio-sort="queue"] > .scroll_node') || item).remove();
                else applyAudioEdit(item, data, response.new_info);
            }
            close();
        } catch (error) {
            status.textContent = error.responseJSON?.flash?.message || error.message || tr("error");
            status.hidden = false;
        } finally {
            save.disabled = false;
            remove.disabled = false;
        }
    }

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        submit("edit", {
            performer: fields.performer.value,
            name: fields.name.value,
            genre: fields.genre.value,
            album_id: album.value,
            lyrics: fields.lyrics.value,
            explicit: Number(fields.explicit.checked),
            unlisted: Number(fields.unlisted.checked)
        });
    });
    remove.addEventListener("click", (event) => {
        event.preventDefault();
        if (save.disabled) return;
        confirmation = new CMessageBox({
            title: tr("confirm"),
            body: tr("confirm_deleting_audio"),
            buttons: [tr("yes"), tr("no")],
            callbacks: [() => submit("delete"), Function.noop]
        });
    });
})

function applyAudioEdit(row, data, info) {
    const lyrics = info.lyrics_unformatted ? data.lyrics : "";
    const explicit = Number(info.explicit);
    const edit = row.querySelector(".musicIcon.edit-icon");
    if (edit) Object.assign(edit.dataset, {
        performer: data.performer, title: data.name, lyrics, explicit,
        searchable: Number(!info.unlisted), albumId: data.album_id
    });
    row.dataset.genre = info.genre;
    row.dataset.name = `${data.performer} \u2014 ${data.name}`;
    const performer = row.querySelector(".performer");
    if (performer) {
        performer.replaceChildren();
        data.performer.split(", ").forEach((artist, index) => {
            if (index) performer.append(", ");
            performer.append(ce("a", {
                draggable: false,
                href: `/search?section=audios&order=listens&only_performers=on&q=${encodeURIComponent(artist)}`,
                textContent: artist
            }));
        });
    }
    const title = row.querySelector(".title");
    if (title) {
        title.textContent = data.name;
        title.classList.toggle("withLyrics", !!lyrics);
    }
    const lyricsAction = row.querySelector('[data-audio-action="lyrics"]');
    if (lyricsAction) lyricsAction.hidden = !lyrics;
    let lyricsNode = row.querySelector(".lyrics");
    if (!lyrics) lyricsNode?.remove();
    else {
        if (!lyricsNode) row.append(lyricsNode = ce("div", { className: "lyrics" }));
        lyricsNode.replaceChildren();
        lyrics.split("\n").forEach((line, index) => {
            if (index) lyricsNode.append(ce("br"));
            lyricsNode.append(line);
        });
    }
    const media = row.querySelector(".mediaInfo");
    const mark = media?.querySelector(".explicitMark");
    if (!explicit) mark?.remove();
    else if (!mark) media?.insertAdjacentHTML("beforeend", '<svg class="explicitMark" width="11" height="11" aria-hidden="true"><use href="#audio-explicit-11"/></svg>');
    vkify.musicPopup?.refreshArtwork?.();
}

u(document).on("click", ".title.withLyrics", (e) => {
    const parent = e.currentTarget.closest(".audioEmbed")

    parent.querySelector(".lyrics").classList.toggle("showed")
})

$(document).on("click", ".musicIcon.remove-icon", (e) => {
    e.stopImmediatePropagation()

    const id = e.currentTarget.dataset.id
    if(e.detail > 1 || e.altKey) {
        const player = e.target.closest('.audioEmbed')
        player.querySelector('.add-icon-group').click()
        return
    }

    let formdata = new FormData()
    formdata.append("hash", u("meta[name=csrf]").attr("value"))

    ky.post(`/audio${id}/action?act=remove`, {
        hooks: {
            beforeRequest: [
                (_request) => {
                    e.target.classList.add("lagged")
                }
            ],
            afterResponse: [
                async (_request, _options, response) => {
                    let json = await response.json()

                    if(json.success) {
                        e.target.classList.remove("remove-icon")
                        e.target.classList.add("add-icon")
                        e.target.classList.remove("lagged")

                        let withd = e.target.closest(".audioEmbed.withdrawn")

                        if(withd != null)
                            u(withd).remove()
                    } else
                        fastError(json.flash.message)
                }
            ]
        }, body: formdata
    })
})

$(document).on("click", ".musicIcon.remove-icon-group", (e) => {
    e.stopImmediatePropagation()

    let id = e.currentTarget.dataset.id

    let formdata = new FormData()
    formdata.append("hash", u("meta[name=csrf]").attr("value"))
    formdata.append("club", e.currentTarget.dataset.club)

    ky.post(`/audio${id}/action?act=remove_club`, {
        hooks: {
            beforeRequest: [
                (_request) => {
                    e.currentTarget.classList.add("lagged")
                }
            ],
            afterResponse: [
                async (_request, _options, response) => {
                    let json = await response.json()

                    if(json.success)
                        $(e.currentTarget.closest(".audioEmbed")).remove()
                    else
                        fastError(json.flash.message)
                }
            ]
        }, body: formdata
    })
})

$(document).on("click", ".musicIcon.add-icon-group", async (ev) => {
    const icon = ev.currentTarget
    const menu = icon.closest('.audioEmbed')?.querySelector('.audio_row__action_menu')
    const action = menu?.querySelector('[data-audio-action="add-group"]')
    if (action) {
        if (!menu.classList.contains('shown')) menu.querySelector('.audio_row__action_more')?.click()
        if (action.getAttribute('aria-expanded') !== 'true') action.click()
    } else {
        __showAudioAddDialog(Number(icon.dataset.id))
    }
})

$(document).on("click", ".musicIcon.add-icon", (e) => {
    const id = e.currentTarget.dataset.id
    if(e.detail > 1 || e.altKey) {
        const player = e.target.closest('.audioEmbed')
        player.querySelector('.add-icon-group')?.click()
        return
    }

    let formdata = new FormData()
    formdata.append("hash", u("meta[name=csrf]").attr("value"))

    ky.post(`/audio${id}/action?act=add`, {
        hooks: {
            beforeRequest: [
                (_request) => {
                    e.target.classList.add("lagged")
                }
            ],
            afterResponse: [
                async (_request, _options, response) => {
                    let json = await response.json()

                    if(json.success) {
                        e.target.classList.remove("add-icon")
                        e.target.classList.add("remove-icon")
                        e.target.classList.remove("lagged")
                    } else
                       fastError(json.flash.message)
                }
            ]
        }, body: formdata
    })
})
$(document).on("click", ".audioEmbed.processed .playerButton", (e) => {
    const msg = new CMessageBox({
        title: tr('error'),
        body: tr('audio_embed_processing'),
        unique_name: 'processing_notify',
        buttons: [tr("audio_embed_processing_bait"), tr('ok')],
        callbacks: [() => {
            const pl = u(e.target).closest(".audioEmbed")
            pl.removeClass("processed")
            pl.find(".playIcon").trigger("click")
        }, Function.noop]
    })
})

$(document).on("click", ".audioEmbed.withdrawn", (e) => {
    const msg = new CMessageBox({
        title: tr('error'),
        body: tr('audio_embed_withdrawn'),
        unique_name: 'withdrawn_notify',
        buttons: [tr('ok')],
        callbacks: [Function.noop]
    })
})

$(document).on("click", ".musicIcon.report-icon", (e) => {
    MessageBox(tr("report_question"), `
        ${tr("going_to_report_audio")}
        <br/>${tr("report_question_text")}
        <br/><br/><b> ${tr("report_reason")}</b>: <input type='text' id='uReportMsgInput' placeholder='${tr("reason")}' />`, [tr("confirm_m"), tr("cancel")], [(function() {

        const reason = document.querySelector("#uReportMsgInput").value;
        const xhr = new XMLHttpRequest();
        xhr.open("GET", "/report/" + e.currentTarget.dataset.id + "?reason=" + encodeURIComponent(reason) + "&type=audio", true);
        xhr.onload = (function() {
        if(xhr.responseText.indexOf("reason") === -1)
            MessageBox(tr("error"), tr("error_sending_report"), ["OK"], [Function.noop]);
        else
           MessageBox(tr("action_successfully"), tr("will_be_watched"), ["OK"], [Function.noop]);
        });
        xhr.send(null)
    }),

    Function.noop])
})

})();
