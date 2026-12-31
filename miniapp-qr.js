// Вкладка «QR»: ссылка, текст или Wi-Fi, формы, цвета, рамка. Готовый код можно отправить в чат с ботом.
(function () {
    'use strict';
    var App = window.App, Q = window.QRRender, el = App.el;
    var COLORS = [['#111111', '#4b5563'], ['#6d28d9', '#ec4899'], ['#2563eb', '#06b6d4'], ['#059669', '#84cc16'], ['#e11d48', '#f59e0b'], ['#d97706', '#ef4444']];
    var state = { mode: 'text', text: 'https://dyrty11.github.io/', ssid: '', pass: '', sec: 'WPA', body: 'rounded', color: 0, grad: false, frame: 'none' };
    var timer = 0;

    function content() {
        if (state.mode === 'wifi') {
            var esc = function (s) { return String(s).replace(/([\;,:"])/g, '\\$1'); };
            if (!state.ssid.trim()) return '';
            return 'WIFI:T:' + state.sec + ';S:' + esc(state.ssid) + ';' + (state.sec === 'nopass' ? '' : 'P:' + esc(state.pass) + ';') + ';';
        }
        return state.text.trim();
    }

    function options() {
        var pair = COLORS[state.color];
        var square = state.body === 'square';
        return {
            body: state.body, margin: 2,
            eyeFrame: square ? 'square' : 'rounded', eyeBall: state.body === 'dots' ? 'circle' : square ? 'square' : 'rounded',
            fg: pair[0], fg2: pair[1], grad: state.grad ? 'linear' : 'none', angle: 45,
            frame: state.frame, frameColor: pair[0], frameText: 'СКАНИРУЙ МЕНЯ'
        };
    }

    function blobToBase64(blob) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(String(reader.result).split(',')[1]); };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    function chips(list, current, onPick) {
        var row = el('div', 'chip-row');
        list.forEach(function (item) {
            var button = el('button', 'pill' + (item[0] === current ? ' on' : ''), item[1]);
            button.type = 'button';
            button.addEventListener('click', function () { App.haptic(); onPick(item[0]); });
            row.appendChild(button);
        });
        return row;
    }

    function input(label, value, onInput, type, placeholder) {
        var wrap = el('label', 'field');
        wrap.appendChild(el('span', '', label));
        var node = el('input');
        node.type = type || 'text';
        node.value = value;
        node.maxLength = 300;
        node.autocomplete = 'off';
        if (placeholder) node.placeholder = placeholder;
        node.addEventListener('input', function () { onInput(node.value); });
        wrap.appendChild(node);
        return wrap;
    }

    App.tabs.qr = {
        title: 'QR-код',
        render: function (root) {
            if (!Q || !window.qrcode) { root.appendChild(el('p', 'notice', 'Не загрузился генератор QR-кодов. Обновите страницу.')); return; }
            var preview = el('div', 'card qr-preview');
            var holder = el('div', 'qr-holder');
            var message = el('p', 'status');
            preview.appendChild(holder);
            preview.appendChild(message);

            var current = null;
            var redraw = function () {
                var text = content();
                current = null;
                App.clear(holder);
                if (!text) { message.textContent = state.mode === 'wifi' ? 'Введите название сети.' : 'Введите ссылку или текст.'; message.classList.remove('bad'); return; }
                if (text.length > 600) { message.textContent = 'Слишком длинный текст, сократите до 600 символов.'; message.classList.add('bad'); return; }
                var res = Q.build(text, options());
                if (res.error) { message.textContent = res.error; message.classList.add('bad'); return; }
                var kind = state.mode === 'wifi' ? 'сеть Wi-Fi' : /^https?:\/\//i.test(text) ? 'ссылка' : /^mailto:/i.test(text) ? 'почта' : /^tel:/i.test(text) ? 'телефон' : 'текст';
                message.textContent = kind + ' · ' + text.length + ' зн. · сетка ' + res.n + '×' + res.n + (res.contrast < 99 ? ' · контраст ' + res.contrast.toFixed(1) + ':1' : '');
                message.classList.remove('bad');
                current = res;
                holder.innerHTML = res.svg;
                var svg = holder.querySelector('svg');
                if (svg) { svg.removeAttribute('width'); svg.removeAttribute('height'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR-код'); }
            };
            var later = function () { clearTimeout(timer); timer = setTimeout(redraw, 120); };

            root.appendChild(App.segmented([['text', 'Ссылка / текст'], ['wifi', 'Wi-Fi']], state.mode, function (m) { state.mode = m; App.show('qr'); }));

            var form = el('div', 'card block');
            if (state.mode === 'wifi') {
                form.appendChild(input('Название сети', state.ssid, function (v) { state.ssid = v; later(); }));
                form.appendChild(input('Пароль', state.pass, function (v) { state.pass = v; later(); }, 'text'));
                form.appendChild(chips([['WPA', 'WPA/WPA2'], ['WEP', 'WEP'], ['nopass', 'Без пароля']], state.sec, function (v) { state.sec = v; App.show('qr'); }));
            } else {
                var area = el('textarea');
                area.rows = 3;
                area.maxLength = 600;
                area.value = state.text;
                area.placeholder = 'Ссылка, текст, телефон…';
                area.addEventListener('input', function () { state.text = area.value; later(); });
                form.appendChild(area);
            }
            root.appendChild(form);
            root.appendChild(preview);

            var style = el('div', 'card block');
            style.appendChild(el('h3', '', 'Форма точек'));
            style.appendChild(chips(Q.BODY, state.body, function (v) { state.body = v; App.show('qr'); }));
            style.appendChild(el('h3', '', 'Цвет'));
            var swatches = el('div', 'swatches');
            COLORS.forEach(function (pair, i) {
                var button = el('button', 'swatch' + (i === state.color ? ' on' : ''));
                button.type = 'button';
                button.setAttribute('aria-label', 'Цвет ' + (i + 1));
                button.style.background = 'linear-gradient(135deg, ' + pair[0] + ', ' + pair[1] + ')';
                button.addEventListener('click', function () { App.haptic(); state.color = i; App.show('qr'); });
                swatches.appendChild(button);
            });
            style.appendChild(swatches);
            style.appendChild(App.switchRow('Градиент', '', state.grad, function (on) { state.grad = on; redraw(); }));
            style.appendChild(el('h3', '', 'Рамка'));
            style.appendChild(chips(Q.FRAMES, state.frame, function (v) { state.frame = v; App.show('qr'); }));
            root.appendChild(style);

            var actions = el('div', 'row-actions');
            var send = el('button', 'btn primary', 'Отправить в чат с ботом');
            send.type = 'button';
            send.disabled = !App.initData;
            send.addEventListener('click', function () {
                if (!current) { App.toast('Сначала введите данные', true); return; }
                send.disabled = true;
                Q.raster(current, 640, 'image/png').then(blobToBase64).then(function (png) { return App.call('qr', { png: png }); }).then(function () {
                    App.haptic('ok');
                    App.toast('QR-код отправлен в чат');
                }).catch(function () { App.toast('Не получилось отправить', true); }).then(function () { send.disabled = false; });
            });
            actions.appendChild(send);
            if (!App.tg) {
                var save = el('button', 'btn', 'Скачать PNG');
                save.type = 'button';
                save.addEventListener('click', function () {
                    if (!current) return;
                    Q.raster(current, 1024, 'image/png').then(function (blob) {
                        var a = el('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = 'qr.png';
                        a.click();
                        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
                    });
                });
                actions.appendChild(save);
            }
            root.appendChild(actions);
            if (!App.initData) root.appendChild(el('p', 'hint', 'Отправка в чат работает, когда приложение открыто из бота.'));
            var more = el('div', 'card block links');
            more.appendChild(App.link(App.SITE + 'qr.html', 'Ещё 14 типов, свои цвета и логотип, анимация, сканер: полный генератор на сайте'));
            root.appendChild(more);
            redraw();
        }
    };
}());
