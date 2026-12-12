// Мини-приложение бота: общие помощники, связь с воркером и переключение вкладок.
(function () {
    'use strict';
    var tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    var API = 'https://tight-hat-fd58.vig5750.workers.dev/api/';
    var SITE = 'https://dyrty11.github.io/';
    var App = window.App = { tg: tg, tabs: {}, SITE: SITE, state: { days: {}, morning: false, sub: false, ready: false } };

    // подписанные данные пользователя: SDK или адрес после #
    App.initData = (tg && tg.initData) || new URLSearchParams(location.hash.slice(1)).get('tgWebAppData') || '';

    App.el = function (tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    App.clear = function (node) { node.textContent = ''; };

    // ссылка: в Telegram открывается встроенным способом, иначе обычным переходом
    App.link = function (href, text, className) {
        var a = App.el('a', className || '', text);
        a.href = href;
        if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        a.addEventListener('click', function (event) {
            if (tg && tg.openLink && /^https?:/.test(href)) { event.preventDefault(); tg.openLink(href); }
        });
        return a;
    };

    function post(path, body) {
        var payload = Object.assign({ initData: App.initData }, body);
        return fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
            .then(function (r) { return r.json(); }, function () { return { ok: false, error: 'network' }; })
            .then(function (j) {
                if (!j || !j.ok) { var e = new Error((j && j.error) || 'fail'); e.code = j && j.error; throw e; }
                return j;
            });
    }

    App.call = function (action, body) { return post('app', Object.assign({ action: action }, body)); };
    App.saveDays = function (days) { return post('schedule', { days: days }).then(function (j) { return j.days; }); };

    App.loadState = function () {
        if (!App.initData) return Promise.resolve(App.state);
        return App.call('state').then(function (j) {
            App.state.days = j.days || {};
            App.state.morning = Boolean(j.morning);
            App.state.sub = Boolean(j.sub);
            App.state.ready = true;
            return App.state;
        });
    };

    var toastTimer = 0;
    App.toast = function (message, bad) {
        var node = document.getElementById('toast');
        node.textContent = message;
        node.classList.toggle('bad', Boolean(bad));
        node.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { node.hidden = true; }, 2600);
    };

    App.haptic = function (kind) {
        try { if (tg && tg.HapticFeedback) kind === 'ok' ? tg.HapticFeedback.notificationOccurred('success') : tg.HapticFeedback.impactOccurred('light'); } catch (e) { /* старый клиент */ }
    };

    App.copy = function (text) {
        var fallback = function () {
            var area = App.el('textarea');
            area.value = text;
            document.body.appendChild(area);
            area.select();
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            area.remove();
            return ok;
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
        }
        return Promise.resolve(fallback());
    };

    App.confirm = function (message) {
        return new Promise(function (resolve) {
            if (tg && tg.showConfirm) tg.showConfirm(message, resolve);
            else resolve(window.confirm(message));
        });
    };

    // переключатель из двух-трёх вариантов: «линза» плавно переезжает к выбранному
    App.segmented = function (options, current, onPick) {
        var box = App.el('div', 'segmented');
        var selected = Math.max(0, options.findIndex(function (o) { return o[0] === current; }));
        box.style.setProperty('--n', options.length);
        box.style.setProperty('--i', selected);
        options.forEach(function (option, index) {
            var button = App.el('button', index === selected ? 'on' : '', option[1]);
            button.type = 'button';
            button.addEventListener('click', function () {
                App.haptic();
                box.style.setProperty('--i', index);
                setTimeout(function () { onPick(option[0]); }, 200);
            });
            box.appendChild(button);
        });
        return box;
    };

    App.switchRow = function (label, hint, on, onChange) {
        var row = App.el('label', 'switch');
        var text = App.el('span', 'switch-text');
        text.appendChild(App.el('strong', '', label));
        if (hint) text.appendChild(App.el('small', '', hint));
        var input = App.el('input');
        input.type = 'checkbox';
        input.checked = on;
        input.addEventListener('change', function () { App.haptic(); onChange(input.checked, input); });
        row.appendChild(text);
        row.appendChild(input);
        row.appendChild(App.el('span', 'knob'));
        return row;
    };

    var current = '';
    var ticker = 0;
    App.show = function (name) {
        var tab = App.tabs[name];
        if (!tab) return;
        current = name;
        clearInterval(ticker);
        ticker = 0;
        document.querySelectorAll('.tab').forEach(function (button) {
            button.classList.toggle('on', button.dataset.tab === name);
            button.setAttribute('aria-current', button.dataset.tab === name ? 'page' : 'false');
        });
        App.moveLens();
        document.getElementById('screenTitle').textContent = tab.title;
        var view = document.getElementById('view');
        App.clear(view);
        window.scrollTo(0, 0);
        try { localStorage.setItem('app.tab', name); } catch (e) { /* без хранилища */ }
        var result = tab.render(view);
        if (tab.tick) ticker = setInterval(function () { if (current === name) tab.tick(view); }, 30000);
        return result;
    };
    App.current = function () { return current; };

    // стеклянная «линза» под выбранной вкладкой
    App.moveLens = function () {
        var lens = document.querySelector('.lens');
        var active = document.querySelector('.tab.on');
        if (!lens || !active) return;
        lens.style.width = active.offsetWidth + 'px';
        lens.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    };
}());
