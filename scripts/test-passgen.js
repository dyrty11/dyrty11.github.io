// Проверка генератора паролей: node scripts/test-passgen.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../passgen.js');
const holder = {};
new Function('window', fs.readFileSync(path.join(__dirname, '../passwords-words.js'), 'utf8'))(holder);
const words = holder.PassWords;

assert.equal(words.length, 7776);
assert.equal(new Set(words).size, 7776);

// пароли: длина, наборы, минимум цифр и символов
for (let i = 0; i < 3000; i++) {
    const p = G.generatePassword({ length: 5 + (i % 40), minDigits: 2, minSymbols: 2 });
    assert.ok(p.length >= 6, 'длина подтягивается до обязательных знаков');
    assert.ok((p.match(/\d/g) || []).length >= 2);
    assert.ok((p.match(/[!@#$%^&*]/g) || []).length >= 2);
    assert.ok(/[a-z]/.test(p) && /[A-Z]/.test(p));
    assert.ok(!/[Il1O0]/.test(p), 'похожие знаки убраны');
}
assert.equal(G.generatePassword({ length: 128 }).length, 128);
assert.equal(G.generatePassword({ length: 500 }).length, 128);
assert.equal(G.generatePassword({ length: 1 }).length, 5);
assert.match(G.generatePassword({ length: 30, upper: false, digits: false, symbols: false }), /^[a-z]{30}$/);
assert.match(G.generatePassword({ lower: false, upper: false, digits: false, symbols: false }), /^[a-z]+$/, 'без наборов берутся строчные');
assert.match(G.generatePassword({ length: 20, lower: false, upper: false, symbols: false, ambiguous: true }), /^\d{20}$/);
assert.ok(/[Il1O0]/.test(Array.from({ length: 200 }, () => G.generatePassword({ ambiguous: true, length: 40 })).join('')), 'с галочкой похожие знаки встречаются');

// равномерность: каждый из 8 символов набора встречается примерно одинаково
const counts = {};
for (let i = 0; i < 4000; i++) for (const c of G.generatePassword({ length: 20, lower: false, upper: false, digits: false })) counts[c] = (counts[c] || 0) + 1;
const vals = Object.values(counts);
assert.equal(vals.length, 8);
assert.ok(Math.max(...vals) / Math.min(...vals) < 1.1, 'перекоса нет');

// фразы
for (let i = 0; i < 500; i++) {
    const p = G.generatePassphrase({ words: 6, separator: '.', capitalize: true, number: true }, words);
    const parts = p.split('.');
    assert.equal(parts.length, 6);
    assert.equal(parts.filter((x) => /\d$/.test(x)).length, 1);
    for (const part of parts) assert.ok(words.includes(part.replace(/\d$/, '').replace(/^./, (c) => c.toLowerCase())), part);
}
assert.equal(G.generatePassphrase({ words: 1 }, words).split('-').length, 3, 'не меньше трёх слов');
assert.equal(G.generatePassphrase({ words: 99 }, words).split('-').length, 20);
assert.ok(!/[A-Z]/.test(G.generatePassphrase({ capitalize: false }, words)));
assert.throws(() => G.generatePassphrase({}, []));

// стойкость
assert.ok(Math.abs(G.passphraseBits({ words: 5 }, 7776) - 64.6) < 0.1);
assert.ok(Math.abs(G.passwordBits({ length: 16 }) - 16 * Math.log2(24 + 24 + 8 + 8 - 0)) < 1.5);
assert.equal(G.strength(30).label, 'очень слабый');
assert.equal(G.strength(70).label, 'средний');
assert.equal(G.strength(98).label, 'надёжный');
assert.equal(G.strength(130).label, 'отличный');
assert.equal(G.crackTime(20), 'мгновенно');
assert.match(G.crackTime(40), /^около \d+ (секунд|секунду|секунды)$/);
assert.match(G.crackTime(60), /год|лет|дн|месяц/);
assert.equal(G.crackTime(80), 'миллионы лет');
assert.equal(G.crackTime(90), 'миллиарды лет');
assert.equal(G.crackTime(98), 'дольше возраста Вселенной');
assert.equal(G.crackTime(128), 'дольше возраста Вселенной');

// проверка по базе утечек: «password» → SHA-1 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
(async () => {
    let asked;
    const fake = (body) => async (url) => { asked = url; return { ok: true, text: async () => body }; };
    const hit = fake('0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:10434004\r\n011053FD0102E94D6AE2F8B83D76FAF94F6:1');
    assert.equal(await G.pwnedCount('password', hit), 10434004);
    assert.equal(asked, 'https://api.pwnedpasswords.com/range/5BAA6', 'уходят только 5 знаков');
    assert.equal(await G.pwnedCount('password', fake('0018A45C4D1DEF81644B54AB7F969B88D65:1')), 0);
    assert.equal(await G.pwnedCount('password', fake('1E4C9B93F3F0682250B6CF8331B7EE68FD8:0')), 0, 'пустые строки-заполнители не считаются');
    await assert.rejects(G.pwnedCount('x', async () => ({ ok: false, status: 503 })));
    console.log('passgen: все проверки прошли');
})();
