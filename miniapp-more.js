// Вкладка «Связь»: сообщение автору, ссылки.
(function () {
    'use strict';
    var App = window.App, el = App.el;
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
