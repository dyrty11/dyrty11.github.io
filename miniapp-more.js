// Вкладки «Пароль» и «Связь»: генератор паролей, сообщение автору, ссылки.
(function () {
    'use strict';
    var App = window.App, el = App.el;
    var pw = { length: 16, upper: true, digits: true, symbols: true, clear: true, value: '' };

    function random(n) {
        // без перекоса: отбрасываем значения, которые не делятся ровно
        var limit = Math.floor(0x100000000 / n) * n, buffer = new Uint32Array(1);
        do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
        return buffer[0] % n;
    }

    function generate() {
        var drop = pw.clear ? /[0OIl1o]/g : /$^/;
        var sets = ['abcdefghijkmnpqrstuvwxyz'.replace(drop, '')];
        if (pw.upper) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ'.replace(drop, ''));
        if (pw.digits) sets.push('23456789');
        if (pw.symbols) sets.push('!@#$%^&*()-_=+?');
        var all = sets.join('');
        var chars = sets.map(function (s) { return s[random(s.length)]; });
        while (chars.length < pw.length) chars.push(all[random(all.length)]);
        for (var i = chars.length - 1; i > 0; i--) { var j = random(i + 1); var t = chars[i]; chars[i] = chars[j]; chars[j] = t; }
        pw.value = chars.slice(0, pw.length).join('');
        return all.length;
    }

    function strength(poolSize) {
        var bits = Math.round(pw.length * Math.log2(poolSize));
        return bits < 50 ? ['слабый', 'weak'] : bits < 80 ? ['средний', 'mid'] : ['надёжный', 'good'];
    }

    App.tabs.password = {
        title: 'Пароль',
        render: function (root) {
            var card = el('div', 'card pw-card');
            var out = el('output', 'pw-value');
            var meter = el('div', 'meter');
            var label = el('small', 'muted');
            var draw = function () {
                var pool = generate();
                out.textContent = pw.value;
                var s = strength(pool);
                meter.className = 'meter ' + s[1];
                label.textContent = s[0] + ' · ' + pw.length + ' символов · около ' + Math.round(pw.length * Math.log2(pool)) + ' бит';
            };
            card.appendChild(out);
            card.appendChild(meter);
            card.appendChild(label);
            var actions = el('div', 'row-actions');
            var again = el('button', 'btn', 'Новый');
            again.type = 'button';
            again.addEventListener('click', function () { App.haptic(); draw(); });
            var copy = el('button', 'btn primary', 'Копировать');
            copy.type = 'button';
            copy.addEventListener('click', function () { App.copy(pw.value).then(function (ok) { App.haptic('ok'); App.toast(ok ? 'Скопировано' : 'Выделите и скопируйте вручную', !ok); }); });
            actions.appendChild(again);
            actions.appendChild(copy);
            card.appendChild(actions);
            root.appendChild(card);

            var opts = el('div', 'card block');
            var range = el('label', 'field');
            var value = el('span', '', 'Длина: ' + pw.length);
            var slider = el('input');
            slider.type = 'range';
            slider.min = 8;
            slider.max = 40;
            slider.value = pw.length;
            slider.addEventListener('input', function () { pw.length = Number(slider.value); value.textContent = 'Длина: ' + pw.length; draw(); });
            range.appendChild(value);
            range.appendChild(slider);
            opts.appendChild(range);
            [['upper', 'Заглавные буквы', ''], ['digits', 'Цифры', ''], ['symbols', 'Символы', '! @ # $ …'], ['clear', 'Без похожих знаков', '0 O 1 l I']].forEach(function (o) {
                opts.appendChild(App.switchRow(o[1], o[2], pw[o[0]], function (on) { pw[o[0]] = on; draw(); }));
            });
            root.appendChild(opts);
            root.appendChild(el('p', 'hint', 'Пароль создаётся на вашем телефоне и нигде не сохраняется.'));
            draw();
        }
    };

    App.tabs.more = {
        title: 'Связь',
        render: function (root) {
            var form = el('div', 'card block');
            form.appendChild(el('h2', 'sub', 'Написать автору'));
            form.appendChild(el('p', 'muted', 'Идея, ошибка или вопрос. Ответ придёт в чат с ботом.'));
            var area = el('textarea');
            area.rows = 5;
            area.maxLength = 2000;
            area.placeholder = 'Ваше сообщение';
            form.appendChild(area);
            var send = el('button', 'btn primary', 'Отправить');
            send.type = 'button';
            send.disabled = !App.initData;
            send.addEventListener('click', function () {
                var text = area.value.trim();
                if (!text) { App.toast('Напишите сообщение', true); return; }
                send.disabled = true;
                App.call('feedback', { text: text }).then(function () {
                    area.value = '';
                    App.haptic('ok');
                    App.toast('Отправлено. Ответ придёт в бота');
                }, function (e) {
                    App.toast(e.code === 'rate' ? 'Подождите минуту перед следующим сообщением' : 'Не получилось отправить', true);
                }).then(function () { send.disabled = false; });
            });
            form.appendChild(send);
            if (!App.initData) form.appendChild(el('p', 'hint', 'Откройте приложение из бота, чтобы отправить сообщение.'));
            root.appendChild(form);

            var links = el('div', 'card block links');
            links.appendChild(App.link(App.SITE, 'Сайт dyrty11'));
            links.appendChild(App.link(App.SITE + 'raspisanie.html', 'Виджеты расписания для телефона'));
            links.appendChild(App.link(App.SITE + 'contacts.html', 'Другие контакты'));
            root.appendChild(links);

            root.appendChild(App.link('https://boosty.to/dyrty_11/donate', 'Поддержать проект', 'btn primary wide'));
        }
    };
}());
