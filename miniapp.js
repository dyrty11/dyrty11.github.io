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
    var first = 'home';
    try { first = localStorage.getItem('app.tab') || 'home'; } catch (e) { first = 'home'; }
    App.show(App.tabs[first] ? first : 'home');
}());
