// Перетаскивание уроков внутри одного дня. Время уроков остаётся на месте, переезжают предмет, кабинет и учитель.
(function () {
    'use strict';
    var KEYS = ['name', 'room', 'teacher'];

    // вынимает содержимое урока from и вставляет его на место to; сетка времени не трогается
    function moveContent(list, from, to) {
        var items = list.map(function (l) { return { name: l.name, room: l.room || '', teacher: l.teacher || '' }; });
        items.splice(to, 0, items.splice(from, 1)[0]);
        items.forEach(function (content, i) { KEYS.forEach(function (k) { list[i][k] = content[k]; }); });
    }

    // Убрать урок. 'window': время остаётся пустым (окно). 'remove': следующие уроки сдвигаются на его место,
    // последняя ячейка времени пропадает.
    function removeLesson(list, index, mode) {
        if (mode === 'remove') {
            moveContent(list, index, list.length - 1);
            list.pop();
        } else list.splice(index, 1);
    }

    // Ищет в списке дня урок, похожий на lesson: то же время, иначе то же название. -1, если нет.
    function findSlot(list, lesson) {
        var byTime = list.findIndex(function (l) { return l.start === lesson.start && l.end === lesson.end; });
        return byTime >= 0 ? byTime : list.findIndex(function (l) { return l.name === lesson.name; });
    }

    // container: общий родитель карточек; itemSel: селектор карточки; ручка внутри карточки с классом grip.
    // При отпускании вызывается onMove(от, к, карточка). DOM во время жеста не меняется, поэтому касание не теряется.
    function dragSort(container, itemSel, onMove) {
        container.addEventListener('pointerdown', function (event) {
            var grip = event.target.closest && event.target.closest('.grip');
            if (!grip) return;
            var item = grip.closest(itemSel);
            if (!item) return;
            var items = Array.prototype.slice.call(item.parentNode.querySelectorAll(':scope > ' + itemSel));
            var from = items.indexOf(item);
            if (from < 0) return;
            event.preventDefault();
            var to = from;
            item.classList.add('dragging');
            var move = function (e) {
                var under = document.elementFromPoint(e.clientX, e.clientY);
                var hit = under && under.closest ? under.closest(itemSel) : null;
                var index = hit ? items.indexOf(hit) : -1;
                if (index < 0) return;
                to = index;
                items.forEach(function (node, i) { node.classList.toggle('drop-target', i === to && i !== from); });
            };
            var finish = function (apply) {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', cancel);
                items.forEach(function (node) { node.classList.remove('dragging', 'drop-target'); });
                if (apply && to !== from) onMove(from, to, item);
            };
            var up = function () { finish(true); };
            var cancel = function () { finish(false); };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', cancel);
        });
    }

    window.DragSort = { moveContent: moveContent, removeLesson: removeLesson, findSlot: findSlot, attach: dragSort };
}());
