(function () {
'use strict';

// ovk-equiv: Web/static/js/al_wall.js (#_pinGroup click handler)

vkify.bindOnce('pinGroupHandler', () => {

    document.addEventListener('click', async function (e) {
        const target = e.target.closest('#_pinGroup');
        if (!target) return;

        if (window.cancelEvent) cancelEvent(e);
        else { e.preventDefault(); e.stopPropagation(); }
        e.stopImmediatePropagation();

        const thisButton = u(target);
        const link = thisButton.attr('href');
        const groupName = thisButton.attr('data-group-name');
        const groupUrl = thisButton.attr('data-group-url');
        const list = u('#_groupListPinnedGroups');

        thisButton.addClass('loading').addClass('disable');

        try {
            const req = await ky(link);
            if (!req.ok) {
                NewNotification(tr('error'), tr('error_1'), null);
                thisButton.removeClass('loading').removeClass('disable');
                return false;
            }

            if (!parseAjaxResponse(await req.text())) {
                thisButton.removeClass('loading').removeClass('disable');
                return false;
            }

            const listNode = list.nodes[0];
            if (thisButton.html().trim() === tr('remove_from_left_menu')) {
                thisButton.html(tr('add_to_left_menu'));
                const existing = [...listNode.querySelectorAll('.pinned_club')].find(item =>
                    item.getAttribute('href') === groupUrl || item.pathname === groupUrl);
                if (existing?.parentElement.classList.contains('left_menu_row')) {
                    existing.parentElement.remove();
                } else {
                    existing?.remove();
                }
            } else {
                thisButton.html(tr('remove_from_left_menu'));
                const newLink = u(`
                    <a class="link group_link pinned_club">
                        <svg class="link_icon" viewBox="0 0 16 11" style="--icon-w:16px;--icon-h:11px"><use href="#menu-my-groups"/></svg>
                        <span></span>
                    </a>
                `).first();
                newLink.href = groupUrl;
                newLink.dataset.clubId = new URL(link, location.href).searchParams.get('club');
                newLink.querySelector('span').textContent = groupName;
                listNode.append(newLink);
            }

            const divider = listNode.querySelector(':scope > .menu_divider');
            if (listNode.querySelector('.pinned_club')) {
                if (!divider) listNode.prepend(window.ce ? ce('div', { className: 'menu_divider' }) : u('<div class="menu_divider"></div>').first());
            } else {
                window.re ? re(divider) : divider?.remove();
            }
        } catch (err) {
            NewNotification(tr('error'), tr('error_1'), null);
        }

        thisButton.removeClass('loading').removeClass('disable');
        return false;
    }, true);
});

})();
