// Вкладка «Пароль»: пароли и фразы-пароли (passgen.js). Всё считается на телефоне, пароли не сохраняются и не отправляются.
(function () {
    'use strict';
    var App = window.App, el = App.el, G = window.PassGen;
    var DEFAULTS = { mode: 'password', length: 16, upper: true, lower: true, digits: true, symbols: true, minDigits: 1, minSymbols: 1, ambiguous: false, words: 5, separator: '-', capitalize: true, number: false };
    var opts = Object.assign({}, DEFAULTS);
    try { Object.assign(opts, JSON.parse(localStorage.getItem('app.pass') || '{}')); } catch (e) { /* без хранилища */ }
    var history = []; // только в памяти этой сессии

    function save() {
        try { localStorage.setItem('app.pass', JSON.stringify(opts)); } catch (e) { /* без хранилища */ }
    }

    function current() {
        if (opts.mode === 'phrase') {
            return { value: G.generatePassphrase(opts, window.PassWords), bits: G.passphraseBits(opts, window.PassWords.length) };
        }
        return { value: G.generatePassword(opts), bits: G.passwordBits(opts) };
    }

    // цифры и символы подсвечены, как в менеджерах паролей
    function paint(out, value) {
        App.clear(out);
        value.split('').forEach(function (ch) {
            var kind = /\d/.test(ch) ? 'c-d' : /[A-Za-z]/.test(ch) ? '' : 'c-s';
            if (kind) out.appendChild(el('span', kind, ch)); else out.appendChild(document.createTextNode(ch));
        });
    }

    function stepper(label, value, min, max, onChange) {
        var row = el('div', 'stepper');
        row.appendChild(el('span', '', label));
        var box = el('div', 'step-box');
        var num = el('b', '', String(value));
        var make = function (text, delta) {
            var b = el('button', 'step', text);
            b.type = 'button';
            b.setAttribute('aria-label', delta < 0 ? 'Меньше' : 'Больше');
            b.addEventListener('click', function () {
                var next = Math.min(max, Math.max(min, Number(num.textContent) + delta));
                num.textContent = String(next);
                App.haptic();
                onChange(next);
            });
            return b;
        };
        box.appendChild(make('−', -1));
        box.appendChild(num);
        box.appendChild(make('+', 1));
        row.appendChild(box);
        return row;
    }

    function slider(label, value, min, max, onInput) {
        var wrap = el('label', 'field slider');
        var head = el('div', 'slider-head');
        head.appendChild(el('span', '', label));
        var num = el('b', '', String(value));
        head.appendChild(num);
        var input = el('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.value = value;
        input.addEventListener('input', function () { num.textContent = input.value; onInput(Number(input.value)); });
        wrap.appendChild(head);
        wrap.appendChild(input);
        return wrap;
    }

    App.tabs.password = {
        title: 'Пароль',
        render: function (root) {
            var card = el('div', 'card pw-card');
            var out = el('output', 'pw-value');
            var meter = el('div', 'meter');
            for (var i = 0; i < 5; i++) meter.appendChild(el('i'));
            var label = el('div', 'pw-label');
            var crack = el('small', 'muted');
            var leak = el('div', 'leak');
            card.appendChild(out);
            card.appendChild(meter);
            card.appendChild(label);
            card.appendChild(crack);
            var actions = el('div', 'row-actions');
            var again = el('button', 'btn', 'Новый');
            again.type = 'button';
            var copy = el('button', 'btn primary', 'Копировать');
            copy.type = 'button';
            actions.appendChild(again);
            actions.appendChild(copy);
            card.appendChild(actions);
            var check = el('button', 'link-btn', 'Проверить по базе утечек');
            check.type = 'button';
            card.appendChild(check);
            card.appendChild(leak);
            root.appendChild(card);

            var value = '';
            var historyBox = el('details', 'card history');
            var draw = function (remember) {
                var made = current();
                value = made.value;
                paint(out, value);
                var s = G.strength(made.bits);
                meter.className = 'meter ' + s.cls;
                Array.prototype.forEach.call(meter.children, function (bar, index) { bar.className = index <= s.level ? 'on' : ''; });
                label.textContent = s.label + ' · ' + Math.round(made.bits) + ' бит';
                crack.textContent = 'Взлом перебором: ' + G.crackTime(made.bits);
                App.clear(leak);
                if (remember === true) {
                    history.unshift(value);
                    history = history.slice(0, 8);
                    fillHistory();
                }
            };
            var fillHistory = function () {
                App.clear(historyBox);
                historyBox.appendChild(el('summary', '', 'Недавние в этой сессии (' + history.length + ')'));
                history.forEach(function (item) {
                    var row = el('button', 'history-item', item);
                    row.type = 'button';
                    row.addEventListener('click', function () { App.copy(item).then(function (ok) { App.haptic('ok'); App.toast(ok ? 'Скопировано' : 'Выделите и скопируйте вручную', !ok); }); });
                    historyBox.appendChild(row);
                });
                historyBox.appendChild(el('small', 'muted', 'Хранятся только пока открыто приложение. Нажмите, чтобы скопировать.'));
            };
            again.addEventListener('click', function () { App.haptic(); draw(true); });
            copy.addEventListener('click', function () { App.copy(value).then(function (ok) { App.haptic('ok'); App.toast(ok ? 'Скопировано' : 'Выделите и скопируйте вручную', !ok); }); });
            check.addEventListener('click', function () {
                var asked = value;
                leak.className = 'leak';
                leak.textContent = 'Проверяю...';
                G.pwnedCount(asked).then(function (count) {
                    if (asked !== value) return;
                    leak.className = 'leak ' + (count ? 'bad' : 'ok');
                    leak.textContent = count ? 'Встречается в утечках ' + count + ' раз. Не используйте.' : 'В известных утечках не найден.';
                }, function () {
                    leak.className = 'leak bad';
                    leak.textContent = 'Не удалось проверить: нет связи с сервисом.';
                });
            });

            var mode = App.segmented([['password', 'Пароль'], ['phrase', 'Фраза из слов']], opts.mode, function (picked) {
                opts.mode = picked;
                save();
                App.show('password');
            });
            root.appendChild(mode);

            var box = el('div', 'card block');
            var change = function (key) {
                return function (v) { opts[key] = v; save(); draw(); };
            };
            if (opts.mode === 'phrase') {
                box.appendChild(slider('Слов', opts.words, 3, 20, change('words')));
                var seps = el('div', 'chip-row');
                [['-', 'дефис'], ['.', 'точка'], ['_', 'нижнее'], [' ', 'пробел'], ['', 'без']].forEach(function (s) {
                    var pill = el('button', 'pill' + (opts.separator === s[0] ? ' on' : ''), s[1]);
                    pill.type = 'button';
                    pill.addEventListener('click', function () {
                        opts.separator = s[0];
                        save();
                        Array.prototype.forEach.call(seps.children, function (p) { p.classList.toggle('on', p === pill); });
                        draw();
                    });
                    seps.appendChild(pill);
                });
                box.appendChild(el('div', 'muted small', 'Разделитель'));
                box.appendChild(seps);
                box.appendChild(App.switchRow('С заглавной буквы', '', opts.capitalize, function (on) { change('capitalize')(on); }));
                box.appendChild(App.switchRow('Добавить цифру', 'К одному из слов', opts.number, function (on) { change('number')(on); }));
                box.appendChild(el('p', 'hint', 'Слова из списка EFF на 7776 слов: каждое даёт около 13 бит. Пять слов с разделителем запомнить проще, чем 16 случайных знаков, а стойкость сопоставима.'));
            } else {
                box.appendChild(slider('Длина', opts.length, 5, 128, change('length')));
                box.appendChild(App.switchRow('Заглавные буквы', 'A–Z', opts.upper, function (on) { change('upper')(on); }));
                box.appendChild(App.switchRow('Строчные буквы', 'a–z', opts.lower, function (on) { change('lower')(on); }));
                box.appendChild(App.switchRow('Цифры', '0–9', opts.digits, function (on) { change('digits')(on); }));
                box.appendChild(App.switchRow('Символы', G.SYMBOLS, opts.symbols, function (on) { change('symbols')(on); }));
                if (opts.digits) box.appendChild(stepper('Цифр не меньше', opts.minDigits, 0, 10, change('minDigits')));
                if (opts.symbols) box.appendChild(stepper('Символов не меньше', opts.minSymbols, 0, 10, change('minSymbols')));
                box.appendChild(App.switchRow('Разрешить похожие знаки', 'I l 1 O 0', opts.ambiguous, function (on) { change('ambiguous')(on); }));
            }
            root.appendChild(box);
            root.appendChild(historyBox);
            root.appendChild(el('p', 'hint', 'Пароль создаётся на вашем телефоне и нигде не сохраняется, в чат бота он не попадает. В сеть уходит только проверка по базе утечек, и то лишь 5 знаков хеша.'));
            draw(true);
        }
    };
}());
