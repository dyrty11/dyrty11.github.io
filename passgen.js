// Генератор паролей и фраз-паролей. Всё считается на устройстве через crypto.getRandomValues, ничего не отправляется.
// Исключение: проверка по базе утечек отправляет только первые 5 знаков SHA-1 (метод k-anonymity), сам пароль не уходит.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PassGen = factory();
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    var cr = typeof crypto !== 'undefined' ? crypto : require('node:crypto').webcrypto;
    var LOWER = 'abcdefghijklmnopqrstuvwxyz', UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', DIGITS = '0123456789', SYMBOLS = '!@#$%^&*';
    var AMBIGUOUS = /[Il1O0]/g;

    // случайное целое от 0 до n-1 без перекоса: отбрасываем значения, которые не делятся ровно
    function randomInt(n) {
        var limit = Math.floor(0x100000000 / n) * n, buffer = new Uint32Array(1);
        do { cr.getRandomValues(buffer); } while (buffer[0] >= limit);
        return buffer[0] % n;
    }
    function pick(text) { return text[randomInt(text.length)]; }
    function shuffle(list) {
        for (var i = list.length - 1; i > 0; i--) { var j = randomInt(i + 1), t = list[i]; list[i] = list[j]; list[j] = t; }
        return list;
    }
    function clamp(value, min, max, fallback) {
        value = Math.floor(Number(value));
        if (!isFinite(value)) value = fallback;
        return Math.min(max, Math.max(min, value));
    }

    var PASSWORD_DEFAULTS = { length: 16, lower: true, upper: true, digits: true, symbols: true, minDigits: 1, minSymbols: 1, ambiguous: false };
    var PASSPHRASE_DEFAULTS = { words: 5, separator: '-', capitalize: true, number: false };

    function passwordOptions(input) {
        var o = Object.assign({}, PASSWORD_DEFAULTS, input);
        if (!o.lower && !o.upper && !o.digits && !o.symbols) o.lower = true;
        o.minDigits = o.digits ? clamp(o.minDigits, 0, 20, 1) : 0;
        o.minSymbols = o.symbols ? clamp(o.minSymbols, 0, 20, 1) : 0;
        var required = o.minDigits + o.minSymbols + (o.lower ? 1 : 0) + (o.upper ? 1 : 0);
        o.length = clamp(o.length, Math.max(5, required), 128, 16);
        return o;
    }

    // алфавиты по включённым наборам; «похожие знаки» (I l 1 O 0) можно убрать
    function sets(o) {
        var drop = o.ambiguous ? /$^/g : AMBIGUOUS;
        var list = {};
        if (o.lower) list.lower = LOWER.replace(drop, '');
        if (o.upper) list.upper = UPPER.replace(drop, '');
        if (o.digits) list.digits = DIGITS.replace(drop, '');
        if (o.symbols) list.symbols = SYMBOLS;
        return list;
    }

    function generatePassword(input) {
        var o = passwordOptions(input), s = sets(o), chars = [];
        if (s.lower) chars.push(pick(s.lower));
        if (s.upper) chars.push(pick(s.upper));
        for (var i = 0; i < o.minDigits; i++) chars.push(pick(s.digits));
        for (var k = 0; k < o.minSymbols; k++) chars.push(pick(s.symbols));
        var all = Object.keys(s).map(function (key) { return s[key]; }).join('');
        while (chars.length < o.length) chars.push(pick(all));
        return shuffle(chars).join('');
    }

    function generatePassphrase(input, words) {
        var o = Object.assign({}, PASSPHRASE_DEFAULTS, input);
        if (!words || words.length < 2) throw new Error('нет списка слов');
        o.words = clamp(o.words, 3, 20, 5);
        o.separator = String(o.separator == null ? '-' : o.separator).slice(0, 1);
        var list = [];
        for (var i = 0; i < o.words; i++) {
            var w = words[randomInt(words.length)];
            list.push(o.capitalize ? w[0].toUpperCase() + w.slice(1) : w);
        }
        if (o.number) { var at = randomInt(list.length); list[at] += String(randomInt(10)); }
        return list.join(o.separator);
    }

    // стойкость в битах: сколько вариантов перебрал бы злоумышленник, зная устройство генератора
    function passwordBits(input) {
        var o = passwordOptions(input), s = sets(o);
        var pool = Object.keys(s).map(function (key) { return s[key]; }).join('').length;
        return o.length * Math.log2(pool);
    }
    function passphraseBits(input, count) {
        var o = Object.assign({}, PASSPHRASE_DEFAULTS, input), n = clamp(o.words, 3, 20, 5);
        return n * Math.log2(count) + (o.number ? Math.log2(n * 10) : 0);
    }

    var LEVELS = [[40, 'очень слабый', 'weak'], [60, 'слабый', 'weak'], [80, 'средний', 'mid'], [100, 'надёжный', 'good'], [Infinity, 'отличный', 'best']];
    function strength(bits) {
        for (var i = 0; i < LEVELS.length; i++) if (bits < LEVELS[i][0]) return { level: i, label: LEVELS[i][1], cls: LEVELS[i][2] };
    }

    function plural(n, one, few, many) {
        var m10 = n % 10, m100 = n % 100;
        return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
    }
    // время перебора в среднем, если у злоумышленника украдена база и он проверяет 10 миллиардов вариантов в секунду
    function crackTime(bits, perSecond) {
        var seconds = Math.pow(2, bits - 1) / (perSecond || 1e10);
        var units = [[60, 'секунд', 'секунду', 'секунды', 'секунд'], [3600, 'минут', 'минуту', 'минуты', 'минут'], [86400, 'часов', 'час', 'часа', 'часов'],
            [86400 * 30, 'дней', 'день', 'дня', 'дней'], [86400 * 365, 'месяцев', 'месяц', 'месяца', 'месяцев']];
        if (seconds < 1) return 'мгновенно';
        var divisor = 1;
        for (var i = 0; i < units.length; i++) {
            if (seconds < units[i][0]) { var n = Math.max(1, Math.round(seconds / divisor)); return 'около ' + n + ' ' + plural(n, units[i][2], units[i][3], units[i][4]); }
            divisor = units[i][0];
        }
        var years = seconds / (86400 * 365);
        if (years < 1000) { var y = Math.round(years); return 'около ' + y + ' ' + plural(y, 'год', 'года', 'лет'); }
        if (years < 1e6) return 'тысячи лет';
        if (years < 1e9) return 'миллионы лет';
        if (years < 1.4e10) return 'миллиарды лет';
        return 'дольше возраста Вселенной';
    }

    function hex(buffer) {
        return Array.prototype.map.call(new Uint8Array(buffer), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('').toUpperCase();
    }
    // Сколько раз пароль встречается в известных утечках (Have I Been Pwned). Уходят только первые 5 знаков SHA-1.
    function pwnedCount(password, fetchImpl) {
        var data = new TextEncoder().encode(password);
        return cr.subtle.digest('SHA-1', data).then(function (digest) {
            var sum = hex(digest), prefix = sum.slice(0, 5), suffix = sum.slice(5);
            return (fetchImpl || fetch)('https://api.pwnedpasswords.com/range/' + prefix, { headers: { 'Add-Padding': 'true' } }).then(function (r) {
                if (!r.ok) throw new Error('http ' + r.status);
                return r.text();
            }).then(function (text) {
                var found = text.split(/\r?\n/).filter(function (line) { return line.slice(0, 35).toUpperCase() === suffix; })[0];
                return found ? Number(found.split(':')[1]) || 0 : 0;
            });
        });
    }

    return {
        generatePassword: generatePassword, generatePassphrase: generatePassphrase,
        passwordBits: passwordBits, passphraseBits: passphraseBits, strength: strength, crackTime: crackTime,
        pwnedCount: pwnedCount, passwordOptions: passwordOptions, SYMBOLS: SYMBOLS, randomInt: randomInt
    };
}));
