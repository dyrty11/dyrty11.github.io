/* Живой QR на главной: Rust/WASM, пока он загружается или недоступен считает JS-библиотека. */
(function () {
    'use strict';
    var text = document.getElementById('demoText'), tile = document.getElementById('demoQr');
    if (!text || !tile) return;
    var eng = document.getElementById('demoEngine'), ver = document.getElementById('demoVer'), tm = document.getElementById('demoTime');
    var NS = 'http://www.w3.org/2000/svg';

    function jsEncode(t, ecl) {
        var qr = qrcode(0, ecl);
        qr.addData(t, /^\d+$/.test(t) ? 'Numeric' : /^[0-9A-Z $%*+\-.\/:]+$/.test(t) ? 'Alphanumeric' : 'Byte');
        qr.make();
        var n = qr.getModuleCount(), m = [];
        for (var r = 0; r < n; r++) { m[r] = []; for (var c = 0; c < n; c++) m[r][c] = qr.isDark(r, c) ? 1 : 0; }
        return { n: n, m: m, version: (n - 17) / 4 };
    }
    function draw(q) {
        var pad = 2, size = q.n + pad * 2, d = '';
        for (var r = 0; r < q.n; r++) {
            var c = 0;
            while (c < q.n) {
                if (!q.m[r][c]) { c++; continue; }
                var s = c; while (c < q.n && q.m[r][c]) c++;
                d += 'M' + (s + pad) + ' ' + (r + pad) + 'h' + (c - s) + 'v1h-' + (c - s) + 'z';
            }
        }
        var svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
        svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('shape-rendering', 'crispEdges');
        p.setAttribute('d', d); p.setAttribute('fill', 'currentColor');
        svg.appendChild(p);
        tile.replaceChildren(svg);
    }
    function level() { var c = document.querySelector('input[name="demoEcl"]:checked'); return c ? c.value : 'M'; }

    function run() {
        var t = text.value || ' ', ecl = level(), wasm = !!(window.QRWasm && window.QRWasm.ready), t0 = performance.now(), q = null;
        try { q = wasm ? window.QRWasm.encode(t, ecl) : null; } catch (e) { q = null; }
        var used = q ? 'rust · wasm' : 'js';
        try { if (!q) q = jsEncode(t, ecl); } catch (e) { q = null; }
        if (!q) { tile.textContent = 'Слишком длинный текст'; ver.textContent = '-'; tm.textContent = '-'; return; }
        var ms = performance.now() - t0;
        draw(q);
        eng.textContent = used; ver.textContent = q.version + ' · ' + q.n + '×' + q.n; tm.textContent = ms < 1 ? '<1 мс' : ms.toFixed(1) + ' мс';
    }
    var timer;
    text.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 60); });
    document.querySelectorAll('input[name="demoEcl"]').forEach(function (r) { r.addEventListener('change', run); });
    run();
    if (window.QRWasm && !window.QRWasm.ready) { var tries = 0, iv = setInterval(function () { if (window.QRWasm.ready) { clearInterval(iv); run(); } else if (++tries > 40) clearInterval(iv); }, 150); }
})();
