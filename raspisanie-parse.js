// Разбор расписания из МЭШ / «Моей школы»: текст из «Поделиться» и PDF.
// Данные: { "0": [ {start, end, name, room} ] }, где 0 это понедельник.
(function (root) {
    'use strict';

    var DAY_WORD = /(^|[^а-яё])(понедельник|вторник|сред[ау]|четверг|пятниц[ау]|суббот[ау]|пн|вт|ср|чт|пт|сб)(?![а-яё])/i;
    var LESSON = /^(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\s+(.+)$/;
    var ROOM = /\(\s*((?:каб(?:инет)?|ауд|к)\.?\s*№?\s*\d[^()]*|[^()]*зал[^()]*)\s*\)\s*$/i;
    var PDF_TIME = /^\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\s*$/;
    var PDF_DAY = /^(Понедельник|Вторник|Среда|Четверг|Пятница|Суббота),\s*\d{1,2}\s/;

    function dayIndex(word) {
        var w = word.toLowerCase();
        var starts = [['понедельник', 'пн'], ['вторник', 'вт'], ['сред', 'ср'], ['четверг', 'чт'], ['пятниц', 'пт'], ['суббот', 'сб']];
        for (var i = 0; i < starts.length; i++) {
            if (w.indexOf(starts[i][0]) === 0 || w === starts[i][1]) return i;
        }
        return -1;
    }

    function pad(n) { return (n < 10 ? '0' : '') + Number(n); }

    // «Группа 9Е Разговоры о важном 1» -> «Разговоры о важном»
    function cleanName(raw) {
        var name = raw.replace(/\s+/g, ' ').trim();
        var group = /^Группа\s+\d{1,2}\s*[А-ЯЁ]\s+/i;
        if (group.test(name)) name = name.replace(group, '').replace(/\s+\d{1,2}$/, '');
        return name
            .replace(/([^\s(])\(/g, '$1 (')
            .replace(/\.{3}$/, '…')
            .trim()
            .slice(0, 120);
    }

    function parseText(text) {
        var days = {};
        var day = -1;
        String(text).split(/\r?\n/).forEach(function (source) {
            var line = source.replace(/ /g, ' ').trim();
            if (!line) return;
            var lesson = line.match(LESSON);
            if (!lesson) {
                var found = line.match(DAY_WORD);
                if (found) day = dayIndex(found[2]);
                return;
            }
            if (day < 0) return;
            var title = lesson[5].trim();
            var room = '';
            var inRoom = title.match(ROOM);
            if (inRoom) {
                room = inRoom[1].replace(/^(?:каб(?:инет)?|ауд|к)\.?\s*№?\s*(?=\d)/i, '').trim();
                title = title.slice(0, inRoom.index).trim();
            }
            var name = cleanName(title);
            if (!name) return;
            (days[day] = days[day] || []).push({
                start: pad(lesson[1]) + ':' + lesson[2],
                end: pad(lesson[3]) + ':' + lesson[4],
                name: name,
                room: room.slice(0, 30)
            });
        });
        return days;
    }

    // pages: [[{x, top, width, str}]] в пунктах. В МЭШ название стоит правее времени,
    // длинное переносится на две строки вокруг него.
    function parsePdfPages(pages) {
        var days = {};
        pages.forEach(function (items) {
            var times = items.filter(function (i) { return PDF_TIME.test(i.str); });
            var headers = items.filter(function (i) { return PDF_DAY.test(i.str.trim()); });
            headers.forEach(function (h) {
                var d = dayIndex(h.str.trim().split(',')[0]);
                days[d] = days[d] || [];
            });
            times.forEach(function (t) {
                var above = headers.filter(function (h) {
                    var center = h.x + h.width / 2;
                    return h.top < t.top && center >= t.x - 12 && center < t.x + 180;
                }).sort(function (a, b) { return b.top - a.top; })[0];
                if (!above) return;
                var edge = t.x + 230;
                times.forEach(function (other) {
                    if (other.x > t.x + 100 && other.x - 5 < edge) edge = other.x - 5;
                });
                var parts = items.filter(function (i) {
                    return i.str.trim() && i.x >= t.x + 40 && i.x < edge && Math.abs(i.top - t.top) <= 9.5 && !PDF_TIME.test(i.str);
                }).sort(function (a, b) { return Math.abs(a.top - b.top) > 2 ? a.top - b.top : a.x - b.x; });
                // перенос по дефису склеиваем без пробела
                var name = cleanName(parts.reduce(function (all, i) { return all + (/-$/.test(all) ? '' : ' ') + i.str; }, ''));
                var time = t.str.match(PDF_TIME);
                if (name) days[dayIndex(above.str.trim().split(',')[0])].push({ start: time[1], end: time[2], name: name, room: '' });
            });
        });
        Object.keys(days).forEach(function (d) {
            days[d].sort(function (a, b) { return a.start.localeCompare(b.start); });
        });
        return days;
    }

    function same(a, b) {
        var x = a.replace(/…$/, '').toLowerCase();
        var y = b.replace(/…$/, '').toLowerCase();
        return x.indexOf(y) === 0 || y.indexOf(x) === 0;
    }

    // Новые дни заменяют старые, но известный кабинет и полное название не теряются.
    function merge(old, incoming) {
        var result = {};
        Object.keys(old).forEach(function (d) { result[d] = old[d]; });
        Object.keys(incoming).forEach(function (d) {
            result[d] = incoming[d].map(function (lesson) {
                var before = (old[d] || []).filter(function (o) { return o.start === lesson.start && same(o.name, lesson.name); })[0];
                if (!before) return lesson;
                var cut = /…$/.test(lesson.name) && before.name.length >= lesson.name.length - 1;
                return { start: lesson.start, end: lesson.end, name: cut ? before.name : lesson.name, room: lesson.room || before.room };
            });
            if (!result[d].length) delete result[d];
        });
        // обрезанное «Практикум по… з…» достраиваем по такому же полному названию
        var full = [];
        Object.keys(result).forEach(function (d) {
            result[d].forEach(function (l) { if (!/…$/.test(l.name)) full.push(l.name); });
        });
        Object.keys(result).forEach(function (d) {
            result[d] = result[d].map(function (l) {
                if (!/…$/.test(l.name)) return l;
                var found = full.filter(function (n) { return same(n, l.name) && n.length >= l.name.length - 1; })[0];
                return found ? { start: l.start, end: l.end, name: found, room: l.room } : l;
            });
        });
        return result;
    }

    // короткое название и цвет для виджета
    var STYLES = [
        [/иностранн.*англ|^английск/i, 'Английский', '#3b82f6'],
        [/иностранн|немецк|французск/i, null, '#3b82f6'],
        [/физическ\S* культ|физкульт/i, 'Физкультура', '#ef4444'],
        [/основы безопасности|обзр|обж/i, 'ОБЗР', '#f97316'],
        [/^труд/i, 'Труд', '#a16207'],
        [/разговоры о важном/i, 'Разговоры о важном', '#8b5cf6'],
        [/горизонты/i, 'Мои горизонты', '#8b5cf6'],
        [/имя тво.*победител/i, 'Имя твоё — победитель', '#8b5cf6'],
        [/естественно-на/i, 'Естественные науки', '#10b981'],
        [/практикум.*матем/i, 'Практикум по матем.', '#f59e0b'],
        [/вероятност/i, 'Вероятность', '#f59e0b'],
        [/алгебр|геометр|математ/i, null, '#f59e0b'],
        [/русск|литерат/i, null, '#ec4899'],
        [/биолог|хими|физик/i, null, '#10b981'],
        [/истори|обществ|географ/i, null, '#d97706'],
        [/информат/i, null, '#06b6d4']
    ];

    function style(name) {
        for (var i = 0; i < STYLES.length; i++) {
            if (STYLES[i][0].test(name)) return { short: STYLES[i][1] || name, color: STYLES[i][2] };
        }
        return { short: name, color: '#8b5cf6' };
    }

    var api = { parseText: parseText, parsePdfPages: parsePdfPages, merge: merge, style: style, cleanName: cleanName };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.Raspisanie = api;
}(this));
