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
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var keyOf = function (date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); };
    var keyDate = function (key) { var p = key.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); };
    var overOf = function (date) { var over = App.state.days.over; return (over && over[keyOf(date)]) || null; };
    var lessonsFor = function (date) { var o = overOf(date); return o ? o.lessons : (App.state.days[dayIndex(date)] || []); };
    var clone = function (value) { return JSON.parse(JSON.stringify(value)); };
    var editKey = '';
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
        var details = [lesson.room ? 'кабинет ' + lesson.room : '', lesson.teacher || '', lesson.ch ? 'замена' : '', note].filter(Boolean).join(' · ');
        if (details) body.appendChild(el('small', '', details));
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
        var over = overOf(date);
        if (over) box.appendChild(el('p', 'notice change', 'Изменения на этот день' + (over.note ? ': ' + over.note : '')));
        var editDay = function () {
            var button = el('button', 'btn', over ? 'Изменить замены' : 'Изменить этот день');
            button.type = 'button';
            button.addEventListener('click', function () { editKey = keyOf(date); mode = 'dayedit'; App.show('schedule'); });
            return button;
        };
        if (!list.length) {
            box.appendChild(notice(over ? 'Уроков в этот день нет.' : 'В этот день уроков нет.'));
            box.appendChild(editDay());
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
        box.appendChild(editDay());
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

        var sync = el('div', 'card block');
        sync.appendChild(el('strong', '', 'Виджеты обновляются сами'));
        sync.appendChild(el('p', 'hint', 'Вставьте ссылку в виджет один раз: после этого любые замены и правки расписания попадают в него без нового кода.'));
        var copyLink = el('button', 'btn', 'Скопировать ссылку для виджетов');
        copyLink.type = 'button';
        copyLink.addEventListener('click', function () {
            App.call('widget').then(function (j) {
                return App.copy(j.url).then(function (ok) { App.toast(ok ? 'Ссылка скопирована' : 'Не удалось скопировать', !ok); });
            }, function () { App.toast('Не получилось. Откройте приложение из бота ещё раз.', true); });
        });
        sync.appendChild(copyLink);
        var resetLink = el('button', 'link-btn', 'Сбросить ссылку');
        resetLink.type = 'button';
        resetLink.addEventListener('click', function () {
            App.confirm('Старая ссылка перестанет работать, виджеты придётся настроить заново. Сбросить?').then(function (ok) {
                if (ok) App.call('widget', { reset: true }).then(function (j) { return App.copy(j.url).then(function (ok) { App.toast(ok ? 'Новая ссылка скопирована' : 'Не удалось скопировать', !ok); }); }, function () { App.toast('Не получилось', true); });
            });
        });
        sync.appendChild(resetLink);
        root.appendChild(sync);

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
        input.placeholder = name === 'room' ? 'кабинет' : name === 'teacher' ? 'учитель' : '';
        input.setAttribute('aria-label', label);
        input.addEventListener('change', function () {
            lesson[name] = input.value.trim() || (name === 'name' ? lesson[name] : '');
            input.value = lesson[name];
            onChange();
        });
        return input;
    }

    function renderEditor(root) {
        draft = clone(App.state.days);
        delete draft.over;
        dirty = false;
        var status = el('p', 'status');
        var save = el('button', 'btn primary', 'Сохранить в бота');
        save.type = 'button';
        var days = el('div', 'edit-days');
        window.DragSort.attach(days, '.edit-lesson', function (from, to, node) {
            var d = node.closest('.edit-day').dataset.day;
            window.DragSort.moveContent(draft[d], from, to);
            changed();
            drawDays();
        });

        var changed = function () { dirty = true; save.disabled = false; save.textContent = 'Сохранить в бота'; };

        var drawDays = function () {
            App.clear(days);
            Object.keys(draft).filter(function (d) { return draft[d].length; }).sort().forEach(function (d) {
                var card = el('div', 'card edit-day');
                card.dataset.day = d;
                card.appendChild(el('h3', '', DAYS[d]));
                draft[d].forEach(function (lesson, index) {
                    var row = el('div', 'edit-lesson');
                    row.appendChild(el('span', 'time', lesson.start + '\n' + lesson.end));
                    row.appendChild(field(lesson, 'name', 'Предмет', changed));
                    row.appendChild(field(lesson, 'room', 'Кабинет', changed));
                    lesson.teacher = lesson.teacher || '';
                    row.appendChild(field(lesson, 'teacher', 'Учитель', changed));
                    var tools = el('div', 'lesson-tools');
                    var tool = function (label, run) {
                        var b = el('button', 'btn small', label);
                        b.type = 'button';
                        b.addEventListener('click', run);
                        tools.appendChild(b);
                    };
                    var swapWith = function (to) {
                        var other = draft[d][to];
                        ['name', 'room', 'teacher'].forEach(function (k) { var t = lesson[k]; lesson[k] = other[k]; other[k] = t; });
                        changed();
                        drawDays();
                    };
                    var grip = el('span', 'grip', '≡ Перетащить');
                    grip.setAttribute('aria-label', 'Перетащить урок на другое место');
                    tools.appendChild(grip);
                    if (index > 0) tool('Выше', function () { swapWith(index - 1); });
                    if (index < draft[d].length - 1) tool('Ниже', function () { swapWith(index + 1); });
                    var where = el('select', 'move-day');
                    where.setAttribute('aria-label', 'Перенести урок на другой день недели');
                    where.appendChild(new Option('Перенести на…', ''));
                    DAYS.slice(0, 6).forEach(function (name, n) { if (String(n) !== String(d)) where.appendChild(new Option(name, String(n))); });
                    where.addEventListener('change', function () {
                        if (where.value === '') return;
                        var target = where.value;
                        var moved = draft[d].splice(index, 1)[0];
                        if (!draft[d].length) delete draft[d];
                        draft[target] = (draft[target] || []).concat([moved]).sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
                        changed();
                        drawDays();
                    });
                    tools.appendChild(where);
                    row.appendChild(tools);
                    var remove = el('button', 'remove', '×');
                    remove.type = 'button';
                    remove.setAttribute('aria-label', 'Убрать урок ' + lesson.name);
                    remove.addEventListener('click', function () {
                        window.Ask.deleteLesson({ name: lesson.name, dateLabel: '', weekday: Number(d) }).then(function (answer) {
                            if (!answer) return;
                            if (answer.scope === 'forever') {
                                window.DragSort.removeLesson(draft[d], index, answer.mode);
                                if (!draft[d].length) delete draft[d];
                                changed();
                                return drawDays();
                            }
                            // на один день: спрашиваем дату и кладём замену, обычное расписание не трогаем
                            var next = new Date();
                            while (dayIndex(next) !== Number(d)) next.setDate(next.getDate() + 1);
                            window.Ask.date({ title: 'На какой день?', text: DAYS[d] + ': урок «' + lesson.name + '» уберём только в этот день.', value: keyOf(next), button: 'Убрать в этот день' }).then(function (picked) {
                                if (!picked) return;
                                if (dayIndex(keyDate(picked)) !== Number(d)) return App.toast('Эта дата выпадает на другой день недели', true);
                                var days = clone(App.state.days);
                                var over = clone(days.over || {});
                                var one = over[picked] ? clone(over[picked]) : { note: '', lessons: clone(days[d] || []) };
                                var slot = window.DragSort.findSlot(one.lessons, lesson);
                                if (slot < 0) return App.toast('В этот день такого урока уже нет', true);
                                window.DragSort.removeLesson(one.lessons, slot, answer.mode);
                                applyDay(over, picked, one.note, one.lessons, days);
                                if (Object.keys(over).length) days.over = over; else delete days.over;
                                App.saveDays(days).then(function (result) {
                                    App.state.days = result;
                                    App.toast('Урок убран ' + keyDate(picked).getDate() + ' ' + MONTHS[keyDate(picked).getMonth()]);
                                }, function () { App.toast('Не получилось сохранить', true); });
                            });
                        });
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
            var payload = clone(draft);
            if (App.state.days.over) payload.over = App.state.days.over;
            App.saveDays(payload).then(function (saved) {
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

    // ---------- замены на один день ----------
    function sameLesson(a, b) {
        return a.start === b.start && a.end === b.end && a.name === b.name && (a.room || '') === (b.room || '') && (a.teacher || '') === (b.teacher || '');
    }

    // кладёт день в набор замен: сортирует, отмечает изменённые уроки; совпал с обычным и без причины, замена убирается
    function applyDay(over, key, note, lessons, baseDays) {
        var base = (baseDays || App.state.days)[dayIndex(keyDate(key))] || [];
        lessons.sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
        var plain = lessons.length === base.length && lessons.every(function (l, i) { return sameLesson(l, base[i]); });
        if (plain && !note) { delete over[key]; return; }
        lessons.forEach(function (l) { l.ch = !base.some(function (b) { return sameLesson(l, b); }); });
        over[key] = { note: note, lessons: lessons };
    }
    function renderDayEditor(root) {
        var date = keyDate(editKey);
        var base = App.state.days[dayIndex(date)] || [];
        var saved = (App.state.days.over || {})[editKey];
        var lessons = clone(saved ? saved.lessons : base);
        lessons.forEach(function (l) { l.teacher = l.teacher || ''; delete l.ch; });
        var note = saved ? saved.note || '' : '';
        var touched = false;
        var list = el('div', 'edit-days');
        window.DragSort.attach(list, '.day-lesson', function (from, to) {
            window.DragSort.moveContent(lessons, from, to);
            changed();
            draw();
        });
        var save = el('button', 'btn primary', 'Сохранить замены');
        save.type = 'button';

        var changed = function () { touched = true; };
        var shortTime = function (t) { return /^\d{2}:\d{2}$/.test(t) ? t : '08:00'; };

        var draw = function () {
            App.clear(list);
            if (!lessons.length) list.appendChild(notice('Уроков нет. Добавьте урок или сохраните: день будет без уроков.'));
            lessons.forEach(function (lesson, index) {
                var card = el('div', 'card day-lesson');
                var times = el('div', 'times');
                ['start', 'end'].forEach(function (name) {
                    var input = el('input', 'tm');
                    input.type = 'time';
                    input.value = shortTime(lesson[name]);
                    input.setAttribute('aria-label', name === 'start' ? 'Начало' : 'Конец');
                    input.addEventListener('change', function () { if (input.value) { lesson[name] = input.value; changed(); } });
                    times.appendChild(input);
                });
                card.appendChild(times);
                card.appendChild(field(lesson, 'name', 'Предмет', changed));
                card.appendChild(field(lesson, 'room', 'Кабинет', changed));
                card.appendChild(field(lesson, 'teacher', 'Учитель', changed));
                var tools = el('div', 'tools');
                var swap = function (to) {
                    // время остаётся на своём месте, меняются предмет, кабинет и учитель
                    var other = lessons[to];
                    ['name', 'room', 'teacher'].forEach(function (k) { var t = lesson[k]; lesson[k] = other[k]; other[k] = t; });
                    changed();
                    draw();
                };
                var button = function (label, title, run, danger) {
                    var b = el('button', 'btn small' + (danger ? ' danger' : ''), label);
                    b.type = 'button';
                    b.setAttribute('aria-label', title);
                    b.addEventListener('click', run);
                    return b;
                };
                var grip = el('span', 'grip', '≡ Перетащить');
                grip.setAttribute('aria-label', 'Перетащить урок на другое место');
                tools.appendChild(grip);
                if (index > 0) tools.appendChild(button('Выше', 'Поставить выше', function () { swap(index - 1); }));
                if (index < lessons.length - 1) tools.appendChild(button('Ниже', 'Поставить ниже', function () { swap(index + 1); }));
                tools.appendChild(button('Перенести', 'Перенести урок на другую дату', function () {
                    var box = el('div', 'move-box');
                    var target = el('input');
                    target.type = 'date';
                    target.value = editKey;
                    target.setAttribute('aria-label', 'Дата переноса');
                    var go = el('button', 'btn primary small', 'Перенести сюда');
                    go.type = 'button';
                    go.addEventListener('click', function () { moveLesson(index, target.value); });
                    box.appendChild(target);
                    box.appendChild(go);
                    card.appendChild(box);
                    tools.hidden = true;
                }));
                tools.appendChild(button('Убрать', 'Убрать урок ' + lesson.name, function () {
                    window.Ask.deleteLesson({ name: lesson.name, dateLabel: date.getDate() + ' ' + MONTHS[date.getMonth()], weekday: dayIndex(date) }).then(function (answer) {
                        if (!answer) return;
                        if (answer.scope === 'day') { window.DragSort.removeLesson(lessons, index, answer.mode); changed(); draw(); } else removeForever(index, answer.mode);
                    });
                }, true));
                card.appendChild(tools);
                list.appendChild(card);
            });
        };

        var back = el('button', 'link-btn', '‹ Назад');
        back.type = 'button';
        back.addEventListener('click', function () {
            (touched ? App.confirm('Выйти без сохранения?') : Promise.resolve(true)).then(function (ok) { if (ok) { mode = 'today'; App.show('schedule'); } });
        });
        root.appendChild(back);

        root.appendChild(el('h2', 'sub', DAYS[dayIndex(date)] + ', ' + date.getDate() + ' ' + MONTHS[date.getMonth()]));
        var head = el('div', 'card block');
        var pick = el('input');
        pick.type = 'date';
        pick.value = editKey;
        pick.setAttribute('aria-label', 'Дата');
        pick.addEventListener('change', function () {
            if (!pick.value) return;
            (touched ? App.confirm('Выйти без сохранения?') : Promise.resolve(true)).then(function (ok) {
                if (ok) { editKey = pick.value; App.show('schedule'); } else pick.value = editKey;
            });
        });
        head.appendChild(el('p', 'hint', 'Дата'));
        head.appendChild(pick);
        var reason = el('input');
        reason.placeholder = 'Причина, например: учитель заболел';
        reason.maxLength = 100;
        reason.value = note;
        reason.addEventListener('input', function () { note = reason.value; changed(); });
        head.appendChild(el('p', 'hint', 'Заметка (увидите в боте и в виджете)'));
        head.appendChild(reason);
        root.appendChild(head);
        root.appendChild(list);
        draw();

        var actions = el('div', 'row-actions');
        var addLesson = el('button', 'btn', 'Добавить урок');
        addLesson.type = 'button';
        addLesson.addEventListener('click', function () {
            var last = lessons.length ? toMin(lessons[lessons.length - 1].end) + 10 : 8 * 60 + 30;
            var t = function (m) { m = Math.min(m, 23 * 60 + 59); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
            lessons.push({ start: t(last), end: t(last + 40), name: 'Новый урок', room: '', teacher: '' });
            changed();
            draw();
        });
        actions.appendChild(addLesson);
        var cancelAll = el('button', 'btn danger', 'Отменить все уроки');
        cancelAll.type = 'button';
        cancelAll.addEventListener('click', function () { lessons = []; if (!note) { note = 'Уроков нет'; reason.value = note; } changed(); draw(); });
        actions.appendChild(cancelAll);
        root.appendChild(actions);
        root.appendChild(el('p', 'hint', 'Убрать урок: на его месте останется окно. «Выше» и «Ниже» меняют предметы местами, время остаётся на месте.'));

        var moveLesson = function (index, target) {
            if (!target || target === editKey) return App.toast('Выберите другую дату', true);
            var moved = clone(lessons[index]);
            delete moved.ch;
            var rest = lessons.filter(function (l, i) { return i !== index; });
            var over = clone(App.state.days.over || {});
            applyDay(over, editKey, note.trim(), clone(rest));
            var there = over[target] ? clone(over[target]) : { note: '', lessons: clone(App.state.days[dayIndex(keyDate(target))] || []) };
            there.lessons.push(moved);
            applyDay(over, target, there.note, there.lessons);
            send(over, 'Урок перенесён на ' + keyDate(target).getDate() + ' ' + MONTHS[keyDate(target).getMonth()]);
        };

        // убрать урок из обычного расписания дня недели и из этой даты; сохраняется сразу вместе с остальными правками дня
        var removeForever = function (index, answer) {
            var days = clone(App.state.days);
            var weekday = dayIndex(date);
            var slots = days[weekday] || [];
            var slot = window.DragSort.findSlot(slots, lessons[index]);
            if (slot < 0) {
                App.toast('В обычном расписании такого урока нет, убрал только на этот день', true);
                window.DragSort.removeLesson(lessons, index, answer);
                changed();
                return draw();
            }
            window.DragSort.removeLesson(slots, slot, answer);
            if (slots.length) days[weekday] = slots; else delete days[weekday];
            var rest = clone(lessons);
            window.DragSort.removeLesson(rest, index, answer);
            var over = clone(days.over || {});
            applyDay(over, editKey, note.trim(), rest, days);
            send(over, 'Урок убран навсегда', days);
        };

        var send = function (over, message, baseDays) {
            var days = clone(baseDays || App.state.days);
            if (Object.keys(over).length) days.over = over; else delete days.over;
            save.disabled = true;
            return App.saveDays(days).then(function (result) {
                App.state.days = result;
                touched = false;
                App.haptic('ok');
                App.toast(message || 'Сохранено');
                mode = 'today';
                App.show('schedule');
            }, function () { save.disabled = false; App.toast('Не получилось сохранить. Откройте приложение из бота ещё раз.', true); });
        };

        if (saved) {
            var reset = el('button', 'btn', 'Вернуть обычное расписание');
            reset.type = 'button';
            reset.addEventListener('click', function () {
                var over = clone(App.state.days.over || {});
                delete over[editKey];
                send(over);
            });
            root.appendChild(reset);
        }

        var bar = el('div', 'savebar');
        save.addEventListener('click', function () {
            for (var i = 0; i < lessons.length; i++) {
                if (!lessons[i].name.trim()) return App.toast('У урока нет названия', true);
                if (toMin(lessons[i].end) <= toMin(lessons[i].start)) return App.toast('Урок «' + lessons[i].name + '»: конец раньше начала', true);
            }
            var over = clone(App.state.days.over || {});
            var weekday = dayIndex(date);
            var base = App.state.days[weekday] || [];
            var differs = lessons.length !== base.length || lessons.some(function (l, i) { return !sameLesson(l, base[i]); });
            var finish = function (forever) {
                if (!forever) { applyDay(over, editKey, note.trim(), lessons); return send(over); }
                var days = clone(App.state.days);
                var permanent = clone(lessons).map(function (l) { delete l.ch; return l; });
                permanent.sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
                if (permanent.length) days[weekday] = permanent; else delete days[weekday];
                applyDay(over, editKey, note.trim(), clone(permanent), days);
                send(over, 'Расписание изменено навсегда', days);
            };
            if (!differs) return finish(false);
            window.Ask.scope({ dateLabel: date.getDate() + ' ' + MONTHS[date.getMonth()], weekday: weekday, text: 'Только на этот день появится замена. Навсегда: обычное расписание этого дня недели станет таким.' }).then(function (answer) {
                if (answer) finish(answer === 'forever');
            });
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
            if (mode === 'edit') renderEditor(root); else if (mode === 'dayedit') renderDayEditor(root); else renderView(root);
        },
        tick: function (root) {
            if (mode === 'edit' || mode === 'dayedit' || !App.state.ready) return;
            var body = root.querySelector('.sched-body');
            if (!body || mode === 'week') return;
            var fresh = dayView(mode === 'tomorrow' ? 1 : 0);
            body.replaceWith(fresh);
        }
    };
}());
