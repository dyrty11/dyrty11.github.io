// Запуск мини-приложения: тема Telegram, вкладки, первая загрузка.
(function () {
    'use strict';
    var App = window.App;
    if (App.tg) {
        try {
            App.tg.ready();
            App.tg.expand();
            App.tg.setHeaderColor('#14111f');
            App.tg.setBackgroundColor('#14111f');
        } catch (e) { /* старый клиент */ }
    }
    document.querySelectorAll('.tab').forEach(function (button) {
        button.addEventListener('click', function () { App.haptic(); App.show(button.dataset.tab); });
    });
    // блик следует за пальцем по стеклянной карточке
    var glow = function (event) {
        var glass = event.target.closest ? event.target.closest('.glass') : null;
        if (!glass) return;
        var box = glass.getBoundingClientRect();
        glass.style.setProperty('--mx', (event.clientX - box.left) + 'px');
        glass.style.setProperty('--my', (event.clientY - box.top) + 'px');
    };
    document.addEventListener('pointermove', glow, { passive: true });
    document.addEventListener('pointerdown', glow, { passive: true });
    window.addEventListener('resize', function () { App.moveLens(); });
    var first = 'home';
    try { first = localStorage.getItem('app.tab') || 'home'; } catch (e) { first = 'home'; }
    App.show(App.tabs[first] ? first : 'home');
}());
