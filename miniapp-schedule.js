// Вкладка «Уроки»: сегодня, завтра, неделя и редактор с чтением PDF.
(function () {
    'use strict';
    var App = window.App, R = window.Raspisanie, el = App.el;
    var word = function (n) { return n % 10 === 1 && n % 100 !== 11 ? 'урок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'урока' : 'уроков'; };
    var DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
    var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    var mode = 'today';
    var draft = {};
    var dirty = false;

    var toMin = function (t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3)); };
    var dayIndex = function (date) { return (date.getDay() + 6) % 7; };
    var dayDate = function (shift) { var d = new Date(); d.setDate(d.getDate() + shift); return d; };
    var lessonsFor = function (date) { return App.state.days[dayIndex(date)] || []; };
    var nowMin = function () { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); };

    function span(minutes) {
        var h = Math.floor(minutes / 60), m = minutes % 60;
        return h ? h + ' ч' + (m ? ' ' + m + ' мин' : '') : m + ' мин';
    }

    // ближайший урок для главной: идущий сейчас или следующий
    App.sched = {
        nextLesson: function () {
            var now = nowMin();
            for (var shift = 0; shift < 8; shift++) {
                var list = lessonsFor(dayDate(shift));
                for (var i = 0; i < list.length; i++) {
                    if (shift === 0 && toMin(list[i].end) <= now) continue;
                    return { lesson: list[i], after: list[i + 1] || null, left: list.length - i, total: list.length, last: list[list.length - 1], shift: shift, live: shift === 0 && toMin(list[i].start) <= now };
                }
            }
            return null;
        }
    };

    function notice(text) { return el('p', 'notice', text); }

    function lessonCard(lesson, shift, now) {
        var look = R.style(lesson.name);
        var start = toMin(lesson.start), end = toMin(lesson.end);
        var past = shift === 0 && end <= now;
        var live = shift === 0 && start <= now && now < end;
        var card = el('div', 'card lesson-card' + (live ? ' live' : '') + (past ? ' past' : ''));
        var bar = el('i', 'bar');
        bar.style.backgroundColor = look.color;
        card.appendChild(bar);
        var time = el('div', 'time');
        time.appendChild(el('b', '', lesson.start));
        time.appendChild(el('span', '', lesson.end));
        card.appendChild(time);
        var body = el('div', 'body');
        body.appendChild(el('strong', '', lesson.name));
        var note = live ? 'идёт, осталось ' + span(end - now) : past ? 'закончился' : shift === 0 ? 'через ' + span(start - now) : '';
        if (lesson.room || note) body.appendChild(el('small', '', [lesson.room ? 'кабинет ' + lesson.room : '', note].filter(Boolean).join(' · ')));
        if (live) {
            var track = el('div', 'track');
            var fill = el('i');
            fill.style.width = Math.round(((now - start) / (end - start)) * 100) + '%';
            track.appendChild(fill);
            body.appendChild(track);
        }
        card.appendChild(body);
        return card;
    }

    function dayView(shift) {
        var box = el('div', 'sched-body');
        var date = dayDate(shift);
        var list = lessonsFor(date);
        var now = nowMin();
        box.appendChild(el('h2', 'sub', (shift ? 'Завтра' : 'Сегодня') + ' · ' + DAYS[dayIndex(date)].toLowerCase() + ', ' + date.getDate() + ' ' + MONTHS[date.getMonth()]));
        if (!list.length) {
            box.appendChild(notice('В этот день уроков нет.'));
            return box;
        }
        var last = toMin(list[list.length - 1].end);
        var left = shift === 0 ? (now >= last ? 'уроки закончились' : now >= toMin(list[0].start) ? 'до конца ' + span(last - now) : 'начало в ' + list[0].start) : 'начало в ' + list[0].start;
        var inSchool = last - toMin(list[0].start), lessonsTotal = 0, gaps = 0;
        list.forEach(function (l, i) { lessonsTotal += toMin(l.end) - toMin(l.start); if (i) gaps += Math.max(0, toMin(l.start) - toMin(list[i - 1].end)); });
        box.appendChild(el('p', 'muted', list.length + ' ' + word(list.length) + ' · ' + list[0].start + '–' + list[list.length - 1].end + ' · ' + left));
        box.appendChild(el('p', 'muted', 'В школе ' + span(inSchool) + ', из них уроки ' + span(lessonsTotal) + (gaps ? ', перемены и окна ' + span(gaps) : '')));
        list.forEach(function (lesson, i) {
            if (i) {
                var gap = toMin(lesson.start) - toMin(list[i - 1].end);
                if (gap > 0) box.appendChild(el('p', 'gap', (gap >= 25 ? 'Окно ' : 'Перемена ') + span(gap)));
            }
            box.appendChild(lessonCard(lesson, shift, now));
        });
        return box;
    }

    function weekView() {
        var box = el('div', 'sched-body');
        var today = dayIndex(new Date());
        var any = false, total = 0, days = 0;
        var summary = el('p', 'muted');
        box.appendChild(summary);
        for (var d = 0; d < 7; d++) {
            var list = App.state.days[d];
            if (!list || !list.length) continue;
            any = true;
            var card = el('div', 'card week-day' + (d === today ? ' today' : ''));
            var head = el('div', 'head');
            head.appendChild(el('strong', '', DAYS[d]));
            head.appendChild(el('span', 'muted', list.length + ' ур. · ' + list[0].start + '–' + list[list.length - 1].end));
            total += list.length;
            days += 1;
            card.appendChild(head);
            var chips = el('div', 'chips');
            list.forEach(function (lesson) {
                var look = R.style(lesson.name);
                var chip = el('span', 'chip');
                var dot = el('i');
                dot.style.backgroundColor = look.color;
                chip.appendChild(dot);
                chip.appendChild(document.createTextNode(look.short));
                chips.appendChild(chip);
            });
            card.appendChild(chips);
            box.appendChild(card);
        }
        if (!any) box.appendChild(notice('Расписание пока пустое.'));
        else summary.textContent = total + ' ' + word(total) + ' за неделю, учебных дней: ' + days;
        return box;
    }

    function renderView(root) {
        var has = Object.keys(App.state.days).some(function (d) { return App.state.days[d].length; });
        if (!has) {
            var empty = el('div', 'card empty');
            empty.appendChild(el('h2', '', 'Расписания пока нет'));
            empty.appendChild(el('p', 'muted', 'Добавьте PDF или текст из «Моей школы»: уроки сохранятся в боте, и он сможет присылать их по утрам.'));
            var add = el('button', 'btn primary', 'Добавить расписание');
            add.type = 'button';
            add.addEventListener('click', function () { mode = 'edit'; App.show('schedule'); });
            empty.appendChild(add);
            root.appendChild(empty);
            return;
        }
        root.appendChild(App.segmented([['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['week', 'Неделя']], mode, function (m) { mode = m; App.show('schedule'); }));
        root.appendChild(mode === 'week' ? weekView() : dayView(mode === 'tomorrow' ? 1 : 0));

        var tools = el('div', 'card block');
        tools.appendChild(App.switchRow('Утром в 7:00', 'Бот пришлёт уроки на день по будням', App.state.morning, function (on, input) {
            App.call('morning', { on: on }).then(function (j) {
                App.state.morning = j.morning;
                App.toast(j.morning ? 'Буду присылать уроки в 7:00' : 'Утренние сообщения выключены');
            }, function () { input.checked = !on; App.toast('Не получилось сохранить', true); });
        }));
        root.appendChild(tools);

        var actions = el('div', 'row-actions');
        var edit = el('button', 'btn', 'Изменить расписание');
        edit.type = 'button';
        edit.addEventListener('click', function () { mode = 'edit'; App.show('schedule'); });
        actions.appendChild(edit);
        actions.appendChild(App.link(App.SITE + 'raspisanie.html', 'Виджет для телефона', 'btn'));
        root.appendChild(actions);
    }

    // ---------- редактор ----------
    function readPdf(file) {
        if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('big'));
        return Promise.all([import('./raspisanie/vendor/pdf.min.mjs'), file.arrayBuffer()]).then(function (loaded) {
            loaded[0].GlobalWorkerOptions.workerSrc = 'raspisanie/vendor/pdf.worker.min.mjs';
            return loaded[0].getDocument({ data: loaded[1], isEvalSupported: false }).promise;
        }).then(function (doc) {
            var pages = [];
            for (var n = 1; n <= Math.min(doc.numPages, 10); n++) {
                pages.push(doc.getPage(n).then(function (page) {
                    var height = page.getViewport({ scale: 1 }).height;
                    return page.getTextContent().then(function (content) {
                        return content.items.map(function (i) { return { str: i.str, x: i.transform[4], top: height - i.transform[5], width: i.width }; });
                    });
                }));
            }
            return Promise.all(pages);
        }).then(R.parsePdfPages);
    }

    function field(lesson, name, label, onChange) {
        var input = el('input', name);
        input.value = lesson[name];
        input.placeholder = name === 'room' ? 'кабинет' : '';
        input.setAttribute('aria-label', label);
        input.addEventListener('change', function () {
            lesson[name] = input.value.trim() || (name === 'name' ? lesson[name] : '');
            input.value = lesson[name];
            onChange();
        });
        return input;
    }

    function renderEditor(root) {
        draft = JSON.parse(JSON.stringify(App.state.days));
        dirty = false;
        var status = el('p', 'status');
        var save = el('button', 'btn primary', 'Сохранить в бота');
        save.type = 'button';
        var days = el('div', 'edit-days');

        var changed = function () { dirty = true; save.disabled = false; save.textContent = 'Сохранить в бота'; };

        var drawDays = function () {
            App.clear(days);
            Object.keys(draft).filter(function (d) { return draft[d].length; }).sort().forEach(function (d) {
                var card = el('div', 'card edit-day');
                card.appendChild(el('h3', '', DAYS[d]));
                draft[d].forEach(function (lesson, index) {
                    var row = el('div', 'edit-lesson');
                    row.appendChild(el('span', 'time', lesson.start + '\n' + lesson.end));
                    row.appendChild(field(lesson, 'name', 'Предмет', changed));
                    row.appendChild(field(lesson, 'room', 'Кабинет', changed));
                    var remove = el('button', 'remove', '×');
                    remove.type = 'button';
                    remove.setAttribute('aria-label', 'Убрать урок ' + lesson.name);
                    remove.addEventListener('click', function () {
                        draft[d].splice(index, 1);
                        if (!draft[d].length) delete draft[d];
                        changed();
                        drawDays();
                    });
                    row.appendChild(remove);
                    card.appendChild(row);
                });
                days.appendChild(card);
            });
        };

        var add = function (incoming) {
            var count = 0;
            Object.keys(incoming).forEach(function (d) { count += incoming[d].length; });
            if (!count) { status.textContent = 'Уроков не нашлось. Нужен PDF из МЭШ / «Моей школы» или текст с днём и временем уроков.'; status.classList.add('bad'); return; }
            draft = R.merge(draft, incoming);
            status.classList.remove('bad');
            status.textContent = 'Добавлено уроков: ' + count + '. Проверьте и сохраните.';
            changed();
            drawDays();
        };

        var back = el('button', 'link-btn', '‹ Назад');
        back.type = 'button';
        back.addEventListener('click', function () {
            (dirty ? App.confirm('Выйти без сохранения?') : Promise.resolve(true)).then(function (ok) { if (ok) { mode = 'today'; App.show('schedule'); } });
        });
        root.appendChild(back);

        var form = el('div', 'card block');
        var pick = el('label', 'btn primary file', 'Выбрать PDF');
        var file = el('input');
        file.type = 'file';
        file.accept = 'application/pdf,.pdf';
        file.addEventListener('change', function () {
            var chosen = file.files[0];
            file.value = '';
            if (!chosen) return;
            status.classList.remove('bad');
            status.textContent = 'Читаю файл…';
            readPdf(chosen).then(add).catch(function () { status.textContent = 'Не получилось прочитать PDF. Попробуйте другой файл или вставьте текст.'; status.classList.add('bad'); });
        });
        pick.appendChild(file);
        form.appendChild(pick);
        form.appendChild(el('p', 'hint', 'Файл читается на вашем телефоне и никуда не отправляется. Альбомный PDF лучше: названия в нём обрезаются реже.'));
        var area = el('textarea');
        area.rows = 4;
        area.spellcheck = false;
        area.placeholder = 'Или вставьте текст из «Поделиться»:\nРасписание на пт 11 декабря\n08:15-08:55 Биология (к201)';
        form.appendChild(area);
        var addText = el('button', 'btn', 'Добавить из текста');
        addText.type = 'button';
        addText.addEventListener('click', function () { add(R.parseText(area.value)); });
        form.appendChild(addText);
        form.appendChild(status);
        form.appendChild(el('p', 'hint', 'В PDF кабинетов нет: добавьте нужные дни текстом, и они появятся.'));
        root.appendChild(form);

        root.appendChild(days);
        drawDays();

        var wipe = el('button', 'btn danger', 'Очистить всё расписание');
        wipe.type = 'button';
        wipe.addEventListener('click', function () {
            App.confirm('Удалить сохранённое расписание?').then(function (ok) {
                if (!ok) return;
                App.saveDays({}).then(function () { App.state.days = {}; mode = 'today'; App.toast('Расписание удалено'); App.show('schedule'); }, function () { App.toast('Не получилось', true); });
            });
        });
        root.appendChild(wipe);

        var bar = el('div', 'savebar');
        save.addEventListener('click', function () {
            save.disabled = true;
            save.textContent = 'Сохраняю…';
            App.saveDays(draft).then(function (saved) {
                App.state.days = saved;
                dirty = false;
                App.haptic('ok');
                App.toast('Сохранено в боте');
                mode = 'today';
                App.show('schedule');
            }, function () { changed(); App.toast('Не получилось сохранить. Откройте приложение из бота ещё раз.', true); });
        });
        bar.appendChild(save);
        root.appendChild(bar);
    }

    App.tabs.schedule = {
        title: 'Уроки',
        render: function (root) {
            if (!App.initData) {
                root.appendChild(notice('Откройте приложение кнопкой в Telegram-боте: так расписание привяжется к вашему аккаунту.'));
                root.appendChild(App.link(App.SITE + 'raspisanie.html', 'Страница с виджетами', 'btn'));
                return;
            }
            if (!App.state.ready) {
                root.appendChild(el('p', 'muted', 'Загружаю…'));
                return App.loadState().then(function () { if (App.current() === 'schedule') App.show('schedule'); }, function () {
                    App.clear(root);
                    root.appendChild(notice('Не удалось загрузить расписание. Проверьте интернет и откройте приложение ещё раз.'));
                });
            }
            if (mode === 'edit') renderEditor(root); else renderView(root);
        },
        tick: function (root) {
            if (mode === 'edit' || !App.state.ready) return;
            var body = root.querySelector('.sched-body');
            if (!body || mode === 'week') return;
            var fresh = dayView(mode === 'tomorrow' ? 1 : 0);
            body.replaceWith(fresh);
        }
    };
}());
