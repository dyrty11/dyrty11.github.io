/* Волна на главной: тонкие линии, которые колышутся. Рисуется на canvas, паузится вне экрана и при «меньше движения». */
(function () {
    'use strict';
    var cv = document.getElementById('wave');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, running = false, raf = 0, t0 = performance.now(), rgb = '255,255,255', tick = 0;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var LINES = 46;

    function size() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = cv.clientWidth; H = cv.clientHeight;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function color() {
        var m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(getComputedStyle(cv).color);
        if (m) rgb = m[1] + ',' + m[2] + ',' + m[3];
    }
    function draw(now) {
        var t = (now - t0) / 1000;
        if (tick++ % 40 === 0) color();
        ctx.clearRect(0, 0, W, H);
        var top = H * 0.12, span = H * 0.58, step = Math.max(6, Math.round(W / 140));
        ctx.lineWidth = 1;
        for (var i = 0; i < LINES; i++) {
            var k = i / (LINES - 1), y0 = top + span * k, amp = 10 + 46 * Math.sin(k * Math.PI), a = 0.04 + 0.22 * Math.sin(k * Math.PI);
            ctx.beginPath();
            for (var x = 0; x <= W + step; x += step) {
                var u = x / W, y = y0 + amp * Math.sin(u * 5.2 + t * 0.55 + k * 3.1) * Math.sin(u * 2.1 - t * 0.3 + k * 1.7) + 14 * Math.sin(u * 11 + t * 0.9 + k * 6);
                if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = 'rgba(' + rgb + ',' + a.toFixed(3) + ')';
            ctx.stroke();
        }
    }
    function loop(now) { if (!running) return; draw(now); raf = requestAnimationFrame(loop); }
    function start() { if (running || reduce) return; running = true; raf = requestAnimationFrame(loop); }
    function stop() { running = false; cancelAnimationFrame(raf); }

    size(); color(); draw(t0 + 3000);
    window.addEventListener('resize', function () { size(); draw(performance.now()); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { if (e[0].isIntersecting) start(); else stop(); }).observe(cv);
    else start();
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
})();
