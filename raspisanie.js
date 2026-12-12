// Страница «Расписание на виджет». Всё происходит в браузере.
(function () {
    'use strict';
    var R = window.Raspisanie;
    var KEY = 'raspisanie.v1';
    var DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    var $ = function (id) { return document.getElementById(id); };
    var days = load();
    var template = '';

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
        node.value = lesson[field];
        node.placeholder = field === 'room' ? 'кабинет' : '';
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
            box.appendChild(el('h3', '', DAYS[d]));
            days[d].forEach(function (lesson, index) {
                var row = el('div', 'lesson');
                row.appendChild(el('span', 'time', lesson.start + '\n' + lesson.end));
                row.appendChild(input(lesson, 'name', 'Предмет'));
                row.appendChild(input(lesson, 'room', 'Кабинет'));
                var remove = el('button', 'remove', '×');
                remove.type = 'button';
                remove.setAttribute('aria-label', 'Убрать урок ' + lesson.name);
                remove.addEventListener('click', function () {
                    days[d].splice(index, 1);
                    if (!days[d].length) delete days[d];
                    save();
                    render();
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

    function widgetData() {
        var data = {};
        Object.keys(days).forEach(function (d) {
            data[d] = days[d].map(function (l) {
                var look = R.style(l.name);
                return [l.start, l.end, look.short, l.room, look.color];
            });
        });
        return data;
    }

    function widgetCode() {
        var json = JSON.stringify(widgetData());
        return template.replace('__DATA__', function () { return json; });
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

    // шаблон берём заранее: Safari копирует только сразу по нажатию
    fetch('raspisanie/scriptable.js').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { template = t; });
    render();
}());
