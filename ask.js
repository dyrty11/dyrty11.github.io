// Окна выбора для правок расписания: что сделать с уроком и на какой срок.
(function () {
    'use strict';
    var BY = ['понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'];

    function node(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    // Показывает окно с кнопками. Возвращает Promise с id нажатой кнопки или null при отмене.
    function choose(spec) {
        return new Promise(function (resolve) {
            var previous = document.activeElement;
            var backdrop = node('div', 'ask-backdrop');
            var sheet = node('div', 'ask-sheet');
            sheet.setAttribute('role', 'dialog');
            sheet.setAttribute('aria-modal', 'true');
            sheet.appendChild(node('h3', 'ask-title', spec.title));
            if (spec.text) sheet.appendChild(node('p', 'ask-text', spec.text));
            var body = spec.body ? spec.body(sheet) : null;
            var close = function (value) {
                document.removeEventListener('keydown', onKey, true);
                backdrop.remove();
                if (previous && previous.focus) previous.focus();
                resolve(value);
            };
            var onKey = function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
            (spec.options || []).forEach(function (option) {
                var b = node('button', 'ask-btn' + (option.tone ? ' ' + option.tone : ''), option.label);
                b.type = 'button';
                b.addEventListener('click', function () { close(body && option.read ? option.read(body) : option.id); });
                sheet.appendChild(b);
            });
            var cancel = node('button', 'ask-btn quiet', 'Отмена');
            cancel.type = 'button';
            cancel.addEventListener('click', function () { close(null); });
            sheet.appendChild(cancel);
            backdrop.appendChild(sheet);
            backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(null); });
            document.addEventListener('keydown', onKey, true);
            document.body.appendChild(backdrop);
            var first = sheet.querySelector('input, .ask-btn');
            if (first) first.focus();
        });
    }

    // Выбор даты. value: ГГГГ-ММ-ДД.
    function date(spec) {
        return choose({
            title: spec.title,
            text: spec.text,
            body: function (sheet) {
                var input = node('input', 'ask-date');
                input.type = 'date';
                input.value = spec.value || '';
                input.setAttribute('aria-label', 'Дата');
                sheet.appendChild(input);
                return input;
            },
            options: [{ id: 'ok', label: spec.button || 'Готово', tone: 'primary', read: function (input) { return input.value || null; } }]
        });
    }

    // Что сделать с уроком. dateLabel: «18 декабря», если правка идёт в конкретный день; weekday: номер дня недели 0..6.
    // Результат: { mode: 'window' | 'remove', scope: 'day' | 'forever' } или null.
    function deleteLesson(spec) {
        var by = BY[spec.weekday] || 'этим дням';
        var day = spec.dateLabel ? 'только ' + spec.dateLabel : 'только на один день';
        return choose({
            title: 'Убрать «' + spec.name + '»?',
            text: 'Окно: время урока останется пустым. Удалить совсем: следующие уроки сдвинутся на его место.',
            options: [
                { id: 'window:day', label: 'Окно, ' + day },
                { id: 'remove:day', label: 'Удалить совсем, ' + day },
                { id: 'window:forever', label: 'Окно по ' + by + ' навсегда', tone: 'danger' },
                { id: 'remove:forever', label: 'Удалить совсем по ' + by + ' навсегда', tone: 'danger' }
            ]
        }).then(function (id) {
            if (!id) return null;
            var p = id.split(':');
            return { mode: p[0], scope: p[1] };
        });
    }

    // Применить правку: только в этот день или навсегда.
    function scope(spec) {
        return choose({
            title: 'Где применить изменения?',
            text: spec.text,
            options: [
                { id: 'day', label: 'Только ' + spec.dateLabel, tone: 'primary' },
                { id: 'forever', label: 'Навсегда, по ' + (BY[spec.weekday] || 'этим дням') }
            ]
        });
    }

    window.Ask = { choose: choose, date: date, deleteLesson: deleteLesson, scope: scope };
}());
