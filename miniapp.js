// Запуск мини-приложения: тема Telegram, вкладки, первая загрузка.
(function () {
    'use strict';
    var App = window.App;
    if (App.tg) {
        try {
            App.tg.ready();
            App.tg.expand();
            App.tg.setHeaderColor('#000000');
            App.tg.setBackgroundColor('#000000');
        } catch (e) { /* старый клиент */ }
    }
    document.querySelectorAll('.tab').forEach(function (button) {
        button.addEventListener('click', function () { App.haptic(); App.show(button.dataset.tab); });
    });
    var first = 'home';
    try { first = localStorage.getItem('app.tab') || 'home'; } catch (e) { first = 'home'; }
    var asked = new URLSearchParams(location.search).get('tab');
    if (asked && App.tabs[asked]) first = asked;
    App.show(App.tabs[first] ? first : 'home');
}());
