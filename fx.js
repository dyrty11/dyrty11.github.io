/* Плавная прокрутка (Lenis) и мягкие анимации (Motion) на публичных страницах.
 * Всё необязательно: без JS, без библиотек и при prefers-reduced-motion сайт работает как раньше. */
(function () {
    'use strict';
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    var root = document.documentElement;
    var M = window.Motion;
    var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var ease = [0.22, 1, 0.36, 1];

    /* --- Lenis: плавная прокрутка колесом и клавишами; на сенсорных экранах остаётся родная --- */
    var lenis = null;
    if (window.Lenis) {
        try {
            lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1, anchors: { offset: -90 } });
            root.classList.add('lenis-on');
            var raf = function (t) { lenis.raf(t); requestAnimationFrame(raf); };
            requestAnimationFrame(raf);
            var nav = document.getElementById('mobileNav');
            if (nav) nav.setAttribute('data-lenis-prevent', '');
            // открытое мобильное меню блокирует прокрутку страницы
            new MutationObserver(function () {
                if (document.body.classList.contains('menu-open')) lenis.stop(); else lenis.start();
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        } catch (e) { lenis = null; }
    }
    if (!M) return;

    /* --- Hero: при прокрутке текст уходит вверх медленнее страницы и гаснет --- */
    var hero = document.querySelector('.hero.stage');
    var copy = hero && hero.querySelector('.hero-copy');
    if (copy && M.scroll) {
        try {
            M.scroll(M.animate(copy, { transform: ['translateY(0px)', 'translateY(90px)'], opacity: [1, 0.15] }, { ease: 'linear' }),
                { target: hero, offset: ['start start', 'end start'] });
        } catch (e) {}
    }

    /* --- Счётчики в строке статистики --- */
    document.querySelectorAll('.stats b').forEach(function (b) {
        var to = parseInt(b.textContent, 10);
        if (!(to > 0)) return;
        var started = false;
        var run = function () {
            if (started) return; started = true;
            var t0 = null;
            var step = function (t) {
                if (t0 === null) t0 = t;
                var p = Math.min(1, (t - t0) / 900);
                b.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))));
                if (p < 1) requestAnimationFrame(step);
            };
            b.textContent = '0';
            requestAnimationFrame(step);
        };
        if (M.inView) M.inView(b, function () { run(); }); else run();
    });

    /* --- Карточки избранных проектов выезжают по очереди --- */
    var grid = document.querySelector('#projects .projects-grid');
    if (grid && M.inView) {
        var seen = new WeakSet();
        var handle = function () {
            var fresh = Array.prototype.filter.call(grid.children, function (c) { return !seen.has(c); });
            if (!fresh.length) return;
            fresh.forEach(function (c) { seen.add(c); c.style.opacity = '0'; });
            var shown = false;
            var show = function () {
                if (shown) return; shown = true;
                fresh.forEach(function (c, i) {
                    var a = M.animate(c, { opacity: [0, 1], transform: ['translateY(28px) scale(0.97)', 'translateY(0px) scale(1)'] },
                        { duration: 0.7, delay: i * 0.1, ease: ease });
                    a.finished.then(function () { c.style.opacity = ''; }, function () { c.style.opacity = ''; });
                });
            };
            M.inView(fresh[0], function () { show(); }, { margin: '0px 0px -10% 0px' });
            setTimeout(show, 2500);
        };
        new MutationObserver(handle).observe(grid, { childList: true });
        handle();
    }

    /* --- QR-демо: код слегка «подпрыгивает» при каждой перерисовке --- */
    var tile = document.getElementById('demoQr');
    if (tile) {
        var busy = false;
        new MutationObserver(function () {
            if (busy) return; busy = true;
            M.animate(tile, { transform: ['scale(0.965)', 'scale(1)'] }, { duration: 0.45, ease: ease });
            setTimeout(function () { busy = false; }, 120);
        }).observe(tile, { childList: true, subtree: true });
    }

    /* --- Кнопки слегка тянутся к курсору (мышь и тачпад) --- */
    if (fine) {
        document.querySelectorAll('.hero .btn, .about-actions .btn').forEach(function (btn) {
            var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
            var tick = function () {
                cx += (tx - cx) * 0.2; cy += (ty - cy) * 0.2;
                btn.style.transform = 'translate(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px)';
                if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) raf = requestAnimationFrame(tick);
                else { raf = 0; if (!tx && !ty) btn.style.transform = ''; }
            };
            var kick = function () { if (!raf) raf = requestAnimationFrame(tick); };
            btn.addEventListener('pointermove', function (e) {
                var r = btn.getBoundingClientRect();
                tx = Math.max(-8, Math.min(8, (e.clientX - r.left - r.width / 2) * 0.18));
                ty = Math.max(-6, Math.min(6, (e.clientY - r.top - r.height / 2) * 0.25));
                kick();
            });
            btn.addEventListener('pointerleave', function () { tx = 0; ty = 0; kick(); });
        });
    }
})();
