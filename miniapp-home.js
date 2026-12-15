// Вкладка «Главная»: ближайший урок, FilePilot с новостями и проекты сайта.
(function () {
    'use strict';
    var App = window.App, el = App.el;
    var cut = function (text, n) { text = String(text || ''); return text.length > n ? text.slice(0, n - 1).trimEnd() + '…' : text; };
    var abs = function (path) { return new URL(path, App.SITE).href; };

    function nextCard(root) {
        var card = el('button', 'card next');
        card.type = 'button';
        var found = App.state.ready ? App.sched.nextLesson() : null;
        if (found) {
            var day = found.shift === 0 ? '' : found.shift === 1 ? 'Завтра, ' : 'Позже, ';
            card.appendChild(el('small', '', found.live ? 'Идёт сейчас' : 'Следующий урок'));
            card.appendChild(el('strong', '', found.lesson.name));
            card.appendChild(el('span', 'muted', day + found.lesson.start + '–' + found.lesson.end + (found.lesson.room ? ' · кабинет ' + found.lesson.room : '')));
            var plan = [];
            if (found.after) plan.push('Дальше: ' + found.after.name + ' в ' + found.after.start);
            if (found.shift === 0) plan.push('осталось уроков: ' + found.left + ' из ' + found.total + ', конец в ' + found.last.end);
            else plan.push('в этот день уроков: ' + found.total + ', конец в ' + found.last.end);
            card.appendChild(el('span', 'muted', plan.join(' · ')));
        } else {
            card.appendChild(el('small', '', 'Расписание'));
            card.appendChild(el('strong', '', App.initData ? 'Добавьте уроки' : 'Откройте из бота'));
            card.appendChild(el('span', 'muted', App.initData ? 'PDF или текст из «Моей школы»' : 'Так расписание сохранится у вас'));
        }
        card.addEventListener('click', function () { App.haptic(); App.show('schedule'); });
        root.insertBefore(card, root.firstChild);
    }

    function filepilot(p) {
        var card = el('section', 'card project featured');
        var head = el('div', 'p-head');
        var img = el('img', 'p-icon');
        img.src = 'img/filepilot-icon.png';
        img.alt = '';
        img.width = 48;
        img.height = 48;
        head.appendChild(img);
        var title = el('div');
        var version = p.changelog && p.changelog[0] ? ' ' + p.changelog[0].version : '';
        title.appendChild(el('strong', '', 'FilePilot' + version));
        var released = p.changelog && p.changelog[0] && p.changelog[0].date ? p.changelog[0].date.split('-').reverse().join('.') : '';
        if (released) title.appendChild(el('small', 'muted', 'Вышла ' + released));
        title.appendChild(el('small', 'muted', (p.tags || []).slice(0, 3).join(' · ')));
        head.appendChild(title);
        card.appendChild(head);
        card.appendChild(el('p', '', cut(p.description, 220)));

        var actions = el('div', 'row-actions');
        (p.downloads || [{ label: p.buttonText, url: p.link }]).forEach(function (d, i) {
            actions.appendChild(App.link(d.url, d.label, 'btn' + (i ? '' : ' primary')));
        });
        card.appendChild(actions);

        if (p.changelog && p.changelog.length) {
            var news = el('details', 'news');
            news.appendChild(el('summary', '', 'Что нового'));
            p.changelog.slice(0, 3).forEach(function (release) {
                news.appendChild(el('h4', '', 'Версия ' + release.version));
                var list = el('ul');
                release.items.slice(0, 6).forEach(function (item) { list.appendChild(el('li', '', cut(item, 220))); });
                news.appendChild(list);
            });
            news.appendChild(App.link(abs(p.page), 'Все изменения', 'more'));
            card.appendChild(news);
        }
        var tools = el('div', 'links');
        tools.appendChild(App.link(abs(p.page), 'Подробнее'));
        card.appendChild(tools);

        if (App.initData) {
            card.appendChild(App.switchRow('Сообщать о новых версиях', 'Бот напишет, когда выйдет обновление', App.state.sub, function (on, input) {
                App.call('sub', { on: on }).then(function (j) { App.state.sub = j.sub; App.toast(j.sub ? 'Сообщу о новой версии' : 'Больше не сообщаю'); },
                    function () { input.checked = !on; App.toast('Не получилось сохранить', true); });
            }));
        }
        return card;
    }

    function project(p) {
        var card = el('section', 'card project');
        if (p.image) {
            var img = el('img', 'p-cover');
            img.src = p.image;
            img.alt = '';
            img.loading = 'lazy';
            card.appendChild(img);
        }
        card.appendChild(el('strong', '', p.title));
        card.appendChild(el('p', 'muted', cut(p.description, 150)));
        var actions = el('div', 'row-actions');
        actions.appendChild(App.link(p.link, p.buttonText || 'Открыть', 'btn primary'));
        if (p.page) actions.appendChild(App.link(abs(p.page), 'Подробнее', 'btn'));
        card.appendChild(actions);
        return card;
    }

    App.tabs.home = {
        title: 'Главная',
        render: function (root) {
            var list = el('div', 'stack');
            root.appendChild(list);
            nextCard(list);
            if (App.initData && !App.state.ready) App.loadState().then(function () { if (App.current() === 'home') { var old = list.querySelector('.next'); if (old) old.remove(); nextCard(list); } }, function () {});

            return fetch('projects.json').then(function (r) { return r.json(); }).then(function (projects) {
                if (App.current() !== 'home') return;
                var fp = projects.find(function (p) { return p.title === 'FilePilot'; });
                if (fp) list.appendChild(filepilot(fp));
                list.appendChild(el('h2', 'sub', 'Проекты'));
                if (App.initData) {
                    var updates = el('div', 'card block');
                    updates.appendChild(App.switchRow('Об обновлениях проектов', 'Бот напишет, когда обновится любой проект', App.state.upd, function (on, input) {
                        App.call('upd', { on: on }).then(function (j) { App.state.upd = j.upd; App.toast(j.upd ? 'Буду сообщать об обновлениях' : 'Больше не сообщаю'); },
                            function () { input.checked = !on; App.toast('Не получилось сохранить', true); });
                    }));
                    list.appendChild(updates);
                }
                projects.filter(function (p) { return p !== fp; }).forEach(function (p) { list.appendChild(project(p)); });
            }).catch(function () {
                list.appendChild(el('p', 'notice', 'Не удалось загрузить проекты. Проверьте интернет.'));
            });
        }
    };
}());
