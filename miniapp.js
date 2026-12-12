// Мини-приложение бота: читает PDF и текст в браузере, расписание уходит только в бота.
(function () {
    'use strict';
    var R = window.Raspisanie;
    var API = 'https://tight-hat-fd58.vig5750.workers.dev/api/schedule';
    var DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    var $ = function (id) { return document.getElementById(id); };
    var days = {};
    var dirty = false;

    // Telegram кладёт подписанные данные пользователя в адрес после #
    function initData() {
        var hash = new URLSearchParams(location.hash.slice(1));
        return hash.get('tgWebAppData') || '';
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function say(message, bad) {
        $('status').textContent = message;
        $('status').classList.toggle('bad', Boolean(bad));
    }

    function call(body) {
        body.initData = initData();
        return fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (!j.ok) throw new Error(j.error || 'fail'); return j.days; });
    }

    function input(lesson, field, label) {
        var node = el('input', field);
        node.value = lesson[field];
        node.placeholder = field === 'room' ? 'кабинет' : '';
        node.setAttribute('aria-label', label);
        node.addEventListener('change', function () {
            lesson[field] = node.value.trim() || (field === 'name' ? lesson[field] : '');
            node.value = lesson[field];
            changed();
        });
        return node;
    }

    function changed() {
        dirty = true;
        $('save').textContent = 'Сохранить в бота';
        $('save').disabled = false;
    }

    function render() {
        var week = $('week');
        week.textContent = '';
        var keys = Object.keys(days).filter(function (d) { return days[d].length; }).sort();
        $('result').hidden = !keys.length;
        $('savebar').hidden = !keys.length && !dirty;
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
                    changed();
                    render();
                });
                row.appendChild(remove);
                box.appendChild(row);
            });
            week.appendChild(box);
        });
    }

    function add(incoming) {
        var count = 0;
        Object.keys(incoming).forEach(function (d) { count += incoming[d].length; });
        if (!count) return say('Уроков не нашлось. Нужен PDF из МЭШ / «Моей школы» или текст с днём и временем уроков.', true);
        days = R.merge(days, incoming);
        changed();
        render();
        say('Добавлено уроков: ' + count + '. Проверьте и сохраните.');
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
        say('Читаю файл…');
        readPdf(file).then(add).catch(function () {
            say('Не получилось прочитать PDF. Попробуйте другой файл или вставьте текст.', true);
        });
    });

    $('add').addEventListener('click', function () { add(R.parseText($('text').value)); });

    $('save').addEventListener('click', function () {
        $('save').disabled = true;
        $('save').textContent = 'Сохраняю…';
        call({ days: days }).then(function (saved) {
            days = saved;
            dirty = false;
            render();
            $('save').textContent = 'Сохранено. Вернитесь в бота';
            say('Готово. Закройте окно и нажмите «Сегодня» в боте.');
        }).catch(function () {
            changed();
            say('Не получилось сохранить. Откройте приложение из бота ещё раз.', true);
        });
    });

    if (!initData()) {
        $('outside').hidden = false;
        $('form').hidden = true;
        return;
    }
    // уже сохранённое расписание подгружаем, чтобы новые дни его дополняли
    call({}).then(function (saved) {
        days = saved || {};
        render();
    }).catch(function () {
        say('Не удалось загрузить сохранённое расписание. Новое всё равно можно добавить.', true);
    });
}());
