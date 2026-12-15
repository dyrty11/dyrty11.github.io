// Страница «Расписание на виджет». Всё происходит в браузере.
(function () {
    'use strict';
    var R = window.Raspisanie;
    var KEY = 'raspisanie.v1';
    var DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    var $ = function (id) { return document.getElementById(id); };
    var days = load();
    var template = '';
    var OKEY = 'raspisanie.over.v1';
    var SKEY = 'raspisanie.sync.v1';
    var over = loadJson(OKEY);
    var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

    function loadJson(key) {
        try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; }
    }

    function store(key, value) {
        try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch (e) { /* приватный режим */ }
    }

    function load() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
    }

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(days)); } catch (e) { /* приватный режим */ }
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function say(id, message, bad) {
        $(id).textContent = message;
        $(id).classList.toggle('bad', Boolean(bad));
    }

    function plural(n) {
        var a = n % 10, b = n % 100;
        return n + (a === 1 && b !== 11 ? ' урок' : a > 1 && a < 5 && (b < 10 || b > 20) ? ' урока' : ' уроков');
    }

    function add(incoming) {
        var count = 0;
        Object.keys(incoming).forEach(function (d) { count += incoming[d].length; });
        if (!count) {
            say('status', 'Уроков не нашлось. Нужен PDF из МЭШ / «Моей школы» или текст со строкой дня и временем уроков.', true);
            return;
        }
        days = R.merge(days, incoming);
        save();
        render();
        say('status', 'Добавлено: ' + plural(count) + '.');
    }

    function input(lesson, field, label) {
        var node = el('input', field);
        node.value = lesson[field] || '';
        node.placeholder = field === 'room' ? 'кабинет' : field === 'teacher' ? 'учитель' : '';
        node.setAttribute('aria-label', label);
        node.addEventListener('change', function () {
            lesson[field] = node.value.trim() || (field === 'name' ? lesson[field] : '');
            node.value = lesson[field];
            save();
            renderPreview();
        });
        return node;
    }

    function render() {
        var week = $('week');
        week.textContent = '';
        var keys = Object.keys(days).filter(function (d) { return days[d].length; }).sort();
        $('result').hidden = !keys.length;
        keys.forEach(function (d) {
            var box = el('div', 'day day-' + d);
            box.dataset.day = d;
            box.appendChild(el('h3', '', DAYS[d]));
            days[d].forEach(function (lesson, index) {
                var row = el('div', 'lesson');
                row.appendChild(el('span', 'time', lesson.start + '\n' + lesson.end));
                row.appendChild(input(lesson, 'name', 'Предмет'));
                row.appendChild(input(lesson, 'room', 'Кабинет'));
                row.appendChild(input(lesson, 'teacher', 'Учитель'));
                var tools = el('div', 'lesson-tools');
                var tool = function (label, run) {
                    var b = el('button', 'btn', label);
                    b.type = 'button';
                    b.addEventListener('click', run);
                    tools.appendChild(b);
                };
                var swapWith = function (to) {
                    var other = days[d][to];
                    ['name', 'room', 'teacher'].forEach(function (k) { var t = lesson[k]; lesson[k] = other[k]; other[k] = t; });
                    save();
                    render();
                };
                var grip = el('span', 'grip', '≡ Перетащить');
                grip.setAttribute('aria-label', 'Перетащить урок на другое место');
                tools.appendChild(grip);
                if (index > 0) tool('Выше', function () { swapWith(index - 1); });
                if (index < days[d].length - 1) tool('Ниже', function () { swapWith(index + 1); });
                var where = el('select', 'move-day');
                where.setAttribute('aria-label', 'Перенести урок на другой день недели');
                where.appendChild(new Option('Перенести на…', ''));
                DAYS.forEach(function (name, n) { if (String(n) !== String(d)) where.appendChild(new Option(name, String(n))); });
                where.addEventListener('change', function () {
                    if (where.value === '') return;
                    var moved = days[d].splice(index, 1)[0];
                    if (!days[d].length) delete days[d];
                    days[where.value] = (days[where.value] || []).concat([moved]).sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
                    save();
                    render();
                });
                tools.appendChild(where);
                row.appendChild(tools);
                var remove = el('button', 'remove', '×');
                remove.type = 'button';
                remove.setAttribute('aria-label', 'Убрать урок ' + lesson.name);
                remove.addEventListener('click', function () {
                    Ask.deleteLesson({ name: lesson.name, dateLabel: '', weekday: Number(d) }).then(function (answer) {
                        if (!answer) return;
                        if (answer.scope === 'forever') {
                            DragSort.removeLesson(days[d], index, answer.mode);
                            if (!days[d].length) delete days[d];
                            save();
                            return render();
                        }
                        var next = new Date();
                        while ((next.getDay() + 6) % 7 !== Number(d)) next.setDate(next.getDate() + 1);
                        Ask.date({ title: 'На какой день?', text: DAYS[d] + ': урок «' + lesson.name + '» уберём только в этот день.', value: dateKey(next), button: 'Убрать в этот день' }).then(function (picked) {
                            if (!picked) return;
                            if ((parseKey(picked).getDay() + 6) % 7 !== Number(d)) return say('copyStatus', 'Эта дата выпадает на другой день недели.', true);
                            var one = over[picked] ? clone(over[picked]) : { note: '', lessons: clone(baseFor(picked)) };
                            var slot = DragSort.findSlot(one.lessons, lesson);
                            if (slot < 0) return say('copyStatus', 'В этот день такого урока уже нет.', true);
                            DragSort.removeLesson(one.lessons, slot, answer.mode);
                            putOver(picked, one);
                            say('copyStatus', 'Урок убран ' + label(picked) + '.');
                        });
                    });
                });
                row.appendChild(remove);
                box.appendChild(row);
            });
            week.appendChild(box);
        });
        renderPreview();
        if (keys.length) $('openApp').setAttribute('href', appLink());
    }

    function renderPreview() {
        var box = $('preview');
        box.textContent = '';
        var today = (new Date().getDay() + 6) % 7;
        var d = null;
        for (var shift = 0; shift < 7 && d === null; shift++) {
            if (days[(today + shift) % 7]) d = (today + shift) % 7;
        }
        if (d === null) return;
        box.appendChild(el('strong', '', DAYS[d]));
        days[d].slice(0, 8).forEach(function (lesson) {
            var look = R.style(lesson.name);
            var row = el('div', 'row');
            var bar = el('i');
            bar.style.backgroundColor = look.color;
            row.appendChild(bar);
            row.appendChild(el('span', 'time', lesson.start + '\n' + lesson.end));
            row.appendChild(el('span', 'name', look.short));
            row.appendChild(el('span', 'room', lesson.room));
            box.appendChild(row);
        });
    }

    function widgetLessons(list) {
        return list.map(function (l) {
            var look = R.style(l.name);
            return [l.start, l.end, look.short, l.room || '', look.color, l.teacher || '', l.ch === true];
        });
    }

    function weekData() {
        var data = {};
        Object.keys(days).forEach(function (d) {
            if (days[d].length) data[d] = widgetLessons(days[d]);
        });
        return data;
    }

    // замены на сегодня и дальше; прошедшие даты в виджет не нужны
    function overData() {
        var data = {};
        var edge = dateKey(new Date(Date.now() - 86400000));
        Object.keys(over).sort().forEach(function (key) {
            if (key >= edge) data[key] = { note: over[key].note || '', lessons: widgetLessons(over[key].lessons) };
        });
        return data;
    }

    function widgetData() {
        var data = weekData();
        var extra = overData();
        if (Object.keys(extra).length) data.over = extra;
        return data;
    }

    function syncLink() {
        var value = ($('syncUrl').value || '').trim();
        return /^https:\/\/[^\s"']+\/w\/[0-9a-f]{36}$/.test(value) ? value : '';
    }

    function widgetCode() {
        var json = JSON.stringify(weekData());
        var extra = JSON.stringify(overData());
        return template.replace('__DATA__', function () { return json; })
            .replace('__OVER__', function () { return extra; })
            .replace('__SYNC__', function () { return syncLink(); });
    }

    // ссылка для приложения: данные в адресе, на сервер они не уходят
    function appLink() {
        var bytes = new TextEncoder().encode(JSON.stringify(widgetData()));
        var binary = '';
        bytes.forEach(function (b) { binary += String.fromCharCode(b); });
        var encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        if (/Android/i.test(navigator.userAgent)) {
            // Chrome надёжнее открывает приложение через intent-адрес, а если оно не установлено, ведёт на скачивание
            var apk = 'https://github.com/dyrty11/dyrty11.github.io/releases/latest/download/raspisanie.apk';
            return 'intent://import?d=' + encoded + '#Intent;scheme=raspisanie;package=io.github.dyrty11.raspisanie;S.browser_fallback_url=' + encodeURIComponent(apk) + ';end';
        }
        return 'raspisanie://import?d=' + encoded;
    }

    function readPdf(file) {
        if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('big'));
        return Promise.all([import('./raspisanie/vendor/pdf.min.mjs'), file.arrayBuffer()]).then(function (loaded) {
            var pdfjs = loaded[0];
            pdfjs.GlobalWorkerOptions.workerSrc = 'raspisanie/vendor/pdf.worker.min.mjs';
            return pdfjs.getDocument({ data: loaded[1], isEvalSupported: false }).promise;
        }).then(function (doc) {
            var pages = [];
            for (var n = 1; n <= Math.min(doc.numPages, 10); n++) {
                pages.push(doc.getPage(n).then(function (page) {
                    var height = page.getViewport({ scale: 1 }).height;
                    return page.getTextContent().then(function (content) {
                        return content.items.map(function (i) {
                            return { str: i.str, x: i.transform[4], top: height - i.transform[5], width: i.width };
                        });
                    });
                }));
            }
            return Promise.all(pages);
        }).then(R.parsePdfPages);
    }

    $('file').addEventListener('change', function () {
        var file = this.files[0];
        this.value = '';
        if (!file) return;
        say('status', 'Читаю файл…');
        readPdf(file).then(add).catch(function () {
            say('status', 'Не получилось прочитать PDF. Попробуйте другой файл или вставьте текст.', true);
        });
    });

    $('add').addEventListener('click', function () {
        add(R.parseText($('text').value));
    });

    $('clear').addEventListener('click', function () {
        if (!window.confirm('Удалить расписание из этого браузера?')) return;
        days = {};
        save();
        render();
        say('status', '');
    });

    $('copy').addEventListener('click', function () {
        if (!template) {
            say('copyStatus', 'Код ещё загружается, нажмите ещё раз.', true);
            return;
        }
        var code = widgetCode();
        var fallback = function () {
            $('code').hidden = false;
            $('code').value = code;
            $('code').select();
            say('copyStatus', 'Скопируйте выделенный текст вручную.', true);
        };
        if (!navigator.clipboard) return fallback();
        navigator.clipboard.writeText(code).then(function () {
            say('copyStatus', 'Скопировано. Вставьте в Scriptable.');
        }, fallback);
    });

    $('copyAndroid').addEventListener('click', function () {
        var json = JSON.stringify(widgetData());
        if (!navigator.clipboard) return say('androidStatus', 'Браузер не даёт копировать. Нажмите «Открыть в приложении».', true);
        navigator.clipboard.writeText(json).then(function () {
            say('androidStatus', 'Скопировано. В приложении нажмите «Вставить из буфера».');
        }, function () {
            say('androidStatus', 'Не получилось скопировать. Нажмите «Открыть в приложении».', true);
        });
    });

    // ---------- замены на день ----------
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function dateKey(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
    function parseKey(key) { var p = key.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
    function clone(value) { return JSON.parse(JSON.stringify(value)); }
    function toMin(t) { var p = t.split(':'); return Number(p[0]) * 60 + Number(p[1]); }
    function baseFor(key) { return days[(parseKey(key).getDay() + 6) % 7] || []; }
    function same(a, b) {
        return a.start === b.start && a.end === b.end && a.name === b.name && (a.room || '') === (b.room || '') && (a.teacher || '') === (b.teacher || '');
    }
    function label(key) { var d = parseKey(key); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

    var tomorrow = new Date(Date.now() + 86400000);
    $('overDate').value = dateKey(tomorrow);
    var working = null;

    var scopeAsked = false;
    var foreverMode = false;
    var pendingScope = null;

    // первая правка дня: спрашиваем, менять только эту дату или обычное расписание
    function ensureScope() {
        if (scopeAsked) return Promise.resolve(true);
        if (pendingScope) return pendingScope;
        var key = $('overDate').value;
        if (!key) return Promise.resolve(false);
        var settle;
        pendingScope = new Promise(function (resolve) { settle = resolve; });
        Ask.scope({ dateLabel: label(key), weekday: (parseKey(key).getDay() + 6) % 7, text: 'Только на этот день появится замена. Навсегда: обычное расписание этого дня недели станет таким.' }).then(function (answer) {
            if (!answer) return false;
            scopeAsked = true;
            foreverMode = answer === 'forever';
            return true;
        }).then(function (ok) { pendingScope = null; settle(ok); });
        return pendingScope;
    }

    // положить замену на дату, не меняя выбранную в форме
    function putOver(key, one) {
        var keep = $('overDate').value;
        $('overDate').value = key;
        working = one;
        $('overNote').value = one.note;
        scopeAsked = true;
        foreverMode = false;
        commit();
        $('overDate').value = keep;
        openDay();
        renderOver();
    }

    document.addEventListener('click', function (event) {
        var target = event.target.closest && event.target.closest('#overAdd, #overCancel, #overRows .tools .btn:not(.no-scope)');
        if (!target || scopeAsked || target.closest('.ask-sheet') || target.textContent.indexOf('Перенести') === 0) return;
        event.stopPropagation();
        event.preventDefault();
        ensureScope().then(function (ok) { if (ok) target.click(); });
    }, true);

    function openDay() {
        scopeAsked = false;
        foreverMode = false;
        var key = $('overDate').value;
        if (!key) { working = null; return; }
        working = over[key] ? clone(over[key]) : { note: '', lessons: clone(baseFor(key)) };
        $('overNote').value = working.note;
    }

    // сохраняем: если день совпал с обычным и причины нет, замену убираем
    function commit() {
        var key = $('overDate').value;
        if (!key || !working) return;
        working.note = $('overNote').value.trim().slice(0, 100);
        working.lessons.sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
        if (foreverMode) {
            var weekday = (parseKey(key).getDay() + 6) % 7;
            var permanent = clone(working.lessons).map(function (l) { delete l.ch; return l; });
            if (permanent.length) days[weekday] = permanent; else delete days[weekday];
            save();
            render();
        }
        var base = baseFor(key);
        var plain = !working.note && working.lessons.length === base.length && working.lessons.every(function (l, i) { return same(l, base[i]); });
        if (plain) delete over[key];
        else {
            working.lessons.forEach(function (l) { l.ch = !base.some(function (b) { return same(l, b); }); });
            over[key] = clone(working);
        }
        store(OKEY, over);
        renderOverList();
        renderPreview();
    }

    function renderOver() {
        var rows = $('overRows');
        rows.textContent = '';
        if (!working) return;
        if (!working.lessons.length) rows.appendChild(el('p', 'hint', 'Уроков нет. Добавьте урок или оставьте день пустым.'));
        working.lessons.forEach(function (lesson, index) {
            var box = el('div', 'over-lesson');
            function field(name, ph, wide, type) {
                var node = el('input', wide ? 'wide' : '');
                node.type = type || 'text';
                node.value = lesson[name] || '';
                node.placeholder = ph;
                node.setAttribute('aria-label', ph);
                node.addEventListener('change', function () {
                    if (!node.value && (name === 'start' || name === 'end')) { node.value = lesson[name]; return; }
                    ensureScope().then(function (ok) {
                        if (!ok) { node.value = lesson[name] || ''; return; }
                        lesson[name] = node.value.trim();
                        if (name === 'name' && !lesson.name) lesson.name = 'Урок';
                        commit();
                    });
                });
                box.appendChild(node);
            }
            field('name', 'Предмет', true);
            field('start', 'Начало', false, 'time');
            field('end', 'Конец', false, 'time');
            field('room', 'Кабинет');
            field('teacher', 'Учитель');
            var tools = el('div', 'tools');
            function tool(text, run) {
                var b = el('button', 'btn', text);
                b.type = 'button';
                b.addEventListener('click', run);
                tools.appendChild(b);
            }
            function swap(to) {
                var other = working.lessons[to];
                ['name', 'room', 'teacher'].forEach(function (k) { var t = lesson[k]; lesson[k] = other[k]; other[k] = t; });
                commit();
                renderOver();
            }
            var grip = el('span', 'grip', '≡ Перетащить');
            grip.setAttribute('aria-label', 'Перетащить урок на другое место');
            tools.appendChild(grip);
            if (index > 0) tool('Выше', function () { swap(index - 1); });
            if (index < working.lessons.length - 1) tool('Ниже', function () { swap(index + 1); });
            tool('Перенести', function () {
                var move = el('div', 'tools');
                var target = el('input');
                target.type = 'date';
                target.value = $('overDate').value;
                target.setAttribute('aria-label', 'Дата переноса');
                var go = el('button', 'btn primary', 'Перенести сюда');
                go.type = 'button';
                go.addEventListener('click', function () {
                    var to = target.value;
                    if (!to || to === $('overDate').value) return;
                    var moved = clone(lesson);
                    working.lessons.splice(index, 1);
                    commit();
                    var there = over[to] ? clone(over[to]) : { note: '', lessons: clone(baseFor(to)) };
                    there.lessons.push(moved);
                    var keep = $('overDate').value;
                    $('overDate').value = to;
                    working = there;
                    $('overNote').value = there.note;
                    commit();
                    $('overDate').value = keep;
                    openDay();
                    renderOver();
                    say('copyStatus', 'Урок перенесён на ' + label(to) + '.');
                });
                move.appendChild(target);
                move.appendChild(go);
                box.appendChild(move);
                tools.hidden = true;
            });
            var removeBtn = el('button', 'btn no-scope', 'Убрать');
            removeBtn.type = 'button';
            removeBtn.addEventListener('click', function () {
                var key = $('overDate').value;
                var weekday = (parseKey(key).getDay() + 6) % 7;
                Ask.deleteLesson({ name: lesson.name, dateLabel: label(key), weekday: weekday }).then(function (answer) {
                    if (!answer) return;
                    if (answer.scope === 'day') {
                        scopeAsked = true;
                        foreverMode = false;
                        DragSort.removeLesson(working.lessons, index, answer.mode);
                    } else {
                        var slots = days[weekday] || [];
                        var slot = DragSort.findSlot(slots, lesson);
                        if (slot >= 0) {
                            DragSort.removeLesson(slots, slot, answer.mode);
                            if (slots.length) days[weekday] = slots; else delete days[weekday];
                            save();
                            render();
                        } else say('copyStatus', 'В обычном расписании такого урока нет, убрал только на этот день.', true);
                        DragSort.removeLesson(working.lessons, index, answer.mode);
                    }
                    commit();
                    renderOver();
                });
            });
            tools.appendChild(removeBtn);
            box.appendChild(tools);
            rows.appendChild(box);
        });
    }

    function renderOverList() {
        var box = $('overList');
        box.textContent = '';
        var edge = dateKey(new Date(Date.now() - 86400000));
        Object.keys(over).sort().filter(function (k) { return k >= edge; }).forEach(function (key) {
            var one = over[key];
            var b = el('button', 'btn quiet', label(key) + ': ' + (one.lessons.length ? plural(one.lessons.length) : 'уроков нет') + (one.note ? ', ' + one.note : ''));
            b.type = 'button';
            b.addEventListener('click', function () { $('overDate').value = key; openDay(); renderOver(); });
            box.appendChild(b);
        });
    }

    DragSort.attach($('week'), '.lesson', function (from, to, node) {
        var d = node.closest('.day').dataset.day;
        DragSort.moveContent(days[d], from, to);
        save();
        render();
    });
    DragSort.attach($('overRows'), '.over-lesson', function (from, to) {
        ensureScope().then(function (ok) {
            if (!ok) return;
            DragSort.moveContent(working.lessons, from, to);
            commit();
            renderOver();
        });
    });
    $('overDate').addEventListener('change', function () { openDay(); renderOver(); });
    $('overNote').addEventListener('change', commit);
    $('overAdd').addEventListener('click', function () {
        if (!working) return;
        var last = working.lessons.length ? toMin(working.lessons[working.lessons.length - 1].end) + 10 : 510;
        var t = function (m) { m = Math.min(m, 1439); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
        working.lessons.push({ start: t(last), end: t(last + 40), name: 'Новый урок', room: '', teacher: '' });
        commit();
        renderOver();
    });
    $('overCancel').addEventListener('click', function () {
        if (!working) return;
        working.lessons = [];
        if (!$('overNote').value.trim()) $('overNote').value = 'Уроков нет';
        commit();
        renderOver();
    });
    $('overReset').addEventListener('click', function () {
        var key = $('overDate').value;
        if (!key) return;
        delete over[key];
        store(OKEY, over);
        openDay();
        renderOver();
        renderOverList();
        renderPreview();
    });

    var savedSync = '';
    try { savedSync = localStorage.getItem(SKEY) || ''; } catch (e) { savedSync = ''; }
    $('syncUrl').value = savedSync;
    $('syncUrl').addEventListener('change', function () {
        var ok = !$('syncUrl').value.trim() || syncLink();
        if (!ok) say('copyStatus', 'Это не похоже на ссылку из бота. Она заканчивается на /w/ и длинный код.', true);
        else say('copyStatus', '');
        store(SKEY, syncLink());
    });

    // шаблон берём заранее: Safari копирует только сразу по нажатию
    fetch('raspisanie/scriptable.js').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { template = t; });
    openDay();
    renderOver();
    renderOverList();
    render();
}());
