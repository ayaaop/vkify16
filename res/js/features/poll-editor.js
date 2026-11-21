// ovk-equiv: Web/static/js/al_polls.js (initPoll)
(function () {
    const maxAnswers = 10;

    function xmlFor(editor) {
        const title = editor.querySelector('.medadd_c_pollq').value.trim();
        const answers = [...editor.querySelectorAll('.medadd_c_polla')]
            .map(input => input.value.trim()).filter(Boolean);
        if (!title || answers.length < 1) return null;

        const doc = document.implementation.createDocument(null, 'Poll');
        const poll = doc.documentElement;
        poll.setAttribute('title', title);
        poll.setAttribute('anonymous', editor.querySelector('[name="anon"]').checked ? 'yes' : 'no');
        poll.setAttribute('multiple', editor.querySelector('[name="multi"]').checked ? 'yes' : 'no');
        poll.setAttribute('locked', editor.querySelector('[name="locked"]').checked ? 'yes' : 'no');
        poll.setAttribute('duration', editor.querySelector('[name="expires"]').checked
            ? editor.querySelector('[name="expires_in"]').value : 'infinite');
        const options = doc.createElement('options');
        for (const answer of answers) {
            const option = doc.createElement('option');
            option.textContent = answer;
            options.append(option);
        }
        poll.append(options);
        return new XMLSerializer().serializeToString(doc);
    }

    function slidePoll(editor, from, to, onFinish) {
        if (!editor.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            onFinish();
            return null;
        }
        editor.style.overflow = 'hidden';
        const animation = editor.animate([{ height: `${from}px` }, { height: `${to}px` }], {
            duration: 200,
            easing: 'ease-in-out'
        });
        animation.finished.then(onFinish, () => {});
        return animation;
    }

    function openPoll(form) {
        const input = form.querySelector('input[name="poll"]');
        const buttons = form.querySelector('.post-buttons');
        if (!input || !buttons) return false;
        const existing = buttons.querySelector('.medadd_c_poll');
        if (existing) {
            if (existing.classList.contains('medadd_poll_closing')) {
                existing.remove();
            } else {
                existing.querySelector('.medadd_c_pollq').focus();
                return true;
            }
        }

        const editor = document.createElement('section');
        editor.className = 'medadd_c medadd_c_poll medadd_poll';
        const header = document.createElement('div');
        header.className = 'medadd_h medadd_h_poll';
        header.textContent = tr('poll');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'page_media_x_wrap medadd_poll_remove';
        remove.setAttribute('aria-label', tr('delete'));
        const removeIcon = document.createElement('span');
        removeIcon.className = 'page_media_x';
        remove.append(removeIcon);

        const question = document.createElement('input');
        question.type = 'text';
        question.className = 'text dark medadd_c_pollq medadd_poll_question';
        question.placeholder = tr('poll_title');
        question.maxLength = 255;
        const label = document.createElement('div');
        label.className = 'medadd_h medadd_c_pollh';
        label.textContent = tr('poll_add_option');
        const answers = document.createElement('div');
        answers.className = 'medadd_c_pollans';
        const addWrap = document.createElement('div');
        addWrap.className = 'medadd_poll_answer_add_wrap';
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'medadd_c_polladd medadd_poll_answer_add fakeinput dark';
        add.textContent = tr('poll_add_option');
        addWrap.append(add);
        const settings = document.createElement('div');
        settings.className = 'medadd_c_pollsettings';
        function setting(name, text) {
            const wrap = document.createElement('label');
            wrap.className = 'medadd_c_pollcb medadd_poll_cb';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.name = name;
            wrap.append(checkbox, document.createTextNode(` ${text}`));
            settings.append(wrap);
            return checkbox;
        }
        setting('anon', tr('poll_anonymous'));
        setting('multi', tr('poll_multiple'));
        setting('locked', tr('poll_locked'));
        const expires = setting('expires', tr('poll_edit_expires'));
        const durationRow = document.createElement('div');
        durationRow.className = 'medadd_poll_duration';
        settings.append(durationRow);
        durationRow.append(expires.parentElement);
        const days = document.createElement('select');
        days.name = 'expires_in';
        days.dataset.vkifyDropdown = 'inline';
        days.setAttribute('aria-label', tr('poll_edit_expires'));
        for (let day = 1; day <= 31; day++) {
            const option = document.createElement('option');
            option.value = String(day);
            option.textContent = `${day} ${tr('poll_edit_expires_days')}`;
            days.append(option);
        }
        durationRow.append(days);
        const error = document.createElement('div');
        error.className = 'medadd_c_pollerror';
        error.setAttribute('role', 'alert');
        editor.append(header, remove, question, label, answers, addWrap, settings, error);

        function updateAnswerControls() {
            add.hidden = answers.childElementCount >= maxAnswers;
            answers.querySelectorAll('.medadd_c_pollanswer_remove').forEach(button => {
                button.disabled = answers.childElementCount <= 1;
            });
        }
        function addAnswer(value = '') {
            if (answers.childElementCount >= maxAnswers) return;
            const wrap = document.createElement('div');
            wrap.className = 'medadd_c_polla_wr medadd_poll_answer_wrap';
            const answer = document.createElement('input');
            answer.type = 'text';
            answer.className = 'text dark medadd_c_polla medadd_poll_answer';
            answer.placeholder = tr('text');
            answer.maxLength = 255;
            answer.value = value;
            const removeAnswer = document.createElement('button');
            removeAnswer.type = 'button';
            removeAnswer.className = 'page_media_x_wrap medadd_poll_answer_remove medadd_c_pollanswer_remove';
            removeAnswer.setAttribute('aria-label', tr('delete'));
            const cross = document.createElement('span');
            cross.className = 'page_media_x';
            removeAnswer.append(cross);
            removeAnswer.addEventListener('click', () => {
                if (answers.childElementCount <= 1) return;
                wrap.remove();
                updateAnswerControls();
                sync();
            });
            wrap.append(answer, removeAnswer);
            answers.append(wrap);
            updateAnswerControls();
            return answer;
        }
        function sync() {
            input.value = xmlFor(editor) || 'none';
            error.textContent = '';
        }
        let previous;
        if (input.value && input.value !== 'none') {
            const parsed = new DOMParser().parseFromString(input.value, 'application/xml');
            if (parsed.documentElement.tagName === 'Poll') previous = parsed.documentElement;
        }
        if (previous) {
            question.value = previous.getAttribute('title') || '';
            for (const name of ['anon', 'multi', 'locked']) {
                settings.querySelector(`[name="${name}"]`).checked =
                    previous.getAttribute({ anon: 'anonymous', multi: 'multiple', locked: 'locked' }[name]) === 'yes';
            }
            const duration = previous.getAttribute('duration');
            expires.checked = duration !== 'infinite' && /^\d+$/.test(duration || '');
            if (expires.checked) days.value = duration;
            [...previous.querySelectorAll('options > option')].forEach(option => addAnswer(option.textContent));
        }
        while (answers.childElementCount < 2) addAnswer();
        add.addEventListener('click', () => addAnswer()?.focus());
        editor.addEventListener('input', sync);
        editor.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || !event.target.matches('.medadd_c_pollq, .medadd_c_polla')) return;
            event.preventDefault();
            const next = event.target === question ? answers.querySelector('input') :
                event.target.closest('.medadd_c_polla_wr').nextElementSibling?.querySelector('input');
            (next || addAnswer())?.focus();
        });
        const lifecycle = new AbortController();
        let openingAnimation;
        remove.addEventListener('click', () => {
            const height = editor.getBoundingClientRect().height;
            openingAnimation?.cancel();
            editor.classList.add('medadd_poll_closing');
            input.value = 'none';
            lifecycle.abort();
            slidePoll(editor, height, 1, () => editor.remove());
        });
        form.addEventListener('reset', () => {
            editor.remove();
            lifecycle.abort();
        }, { signal: lifecycle.signal });
        form.addEventListener('submit', event => {
            if (!editor.isConnected) return;
            if (xmlFor(editor)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            error.textContent = tr('poll_editor_tips');
            (question.value.trim()
                ? [...answers.querySelectorAll('input')].find(field => !field.value.trim()) || question
                : question).focus();
        }, { capture: true, signal: lifecycle.signal });
        const preview = buttons.querySelector('.post-has-poll');
        preview?.before(editor);
        if (preview) preview.style.display = 'none';
        window.vkify?.updateDropdowns?.(editor);
        sync();
        openingAnimation = slidePoll(editor, 1, editor.scrollHeight, () => {
            editor.style.overflow = '';
            if (editor.isConnected && !editor.classList.contains('medadd_poll_closing')) question.focus();
        });
        return true;
    }

    document.addEventListener('click', async event => {
        const trigger = event.target.closest('.attach_poll');
        const form = trigger?.closest('.post-buttons')?.closest('form');
        if (!form || !form.querySelector('input[name="poll"]')) return;
        event.preventDefault();
        event.stopPropagation();
        await vkify.ensureStyle('poll-editor');
        if (form.isConnected) openPoll(form);
    }, true);
})();
