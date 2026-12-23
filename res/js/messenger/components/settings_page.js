// ovk-equiv: Web/static/js/messages/im.js (SettingsPage.render)
const settingsSelector = '#im_container .messenger-settings';

function decorateSettings() {
    document.querySelectorAll(`${settingsSelector} label > input[type="checkbox"]:first-child:last-child`).forEach(input => {
        const label = input.parentElement;
        const caption = document.createElement('span');
        while (input.nextSibling) caption.append(input.nextSibling);
        label.classList.add('checkbox');
        input.insertAdjacentHTML('afterend', '<svg class="choice_icon" aria-hidden="true" focusable="false"><use href="#choice-checkbox-15"/></svg>');
        label.append(caption);
    });
}

export function installSettingsChoices() {
    window.vkify?.observeDOM?.(decorateSettings, {
        filter: ({ target, addedNodes }) => addedNodes.length > 0 && (
            target.closest?.('#im_container') || Array.from(addedNodes).some(node =>
                node.id === 'im_container' || node.querySelector?.('#im_container'))
        )
    });
    decorateSettings();
}
