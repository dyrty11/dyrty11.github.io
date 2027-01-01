/* Страница проекта: project.html?p=<slug>. Данные из projects.json.
 * Весь текст выводится через textContent, ссылки и картинки проходят проверку. */
(function () {
    'use strict';
    var root = document.getElementById('projectDetail');
    if (!root) return;

    function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9а-яё]+/g, '-').replace(/^-+|-+$/g, ''); }
    function safeUrl(u) {
        try {
            if (String(u).indexOf('//') === 0) return null;
            var x = new URL(String(u), location.href);
            if (x.protocol === 'https:' || x.protocol === 'http:') return x.href;
        } catch (e) { /* ignore */ }
        return null;
    }
    function safeImg(p) { return /^img\/[A-Za-z0-9._-]+\.(webp|png|jpe?g)$/.test(String(p || '')) ? p : null; }
    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function message(text) { root.textContent = ''; root.appendChild(el('p', 'detail-msg', text)); }

    /* Метаданные для поисковиков и соцсетей: канонический адрес, Open Graph, Twitter, JSON-LD. */
    function setMeta(attr, name, content) {
        var m = document.head.querySelector('meta[' + attr + '="' + name + '"]');
        if (!m) { m = document.createElement('meta'); m.setAttribute(attr, name); document.head.appendChild(m); }
        m.setAttribute('content', content);
    }
    function absUrl(path) { try { return new URL(path, location.href).href; } catch (e) { return ''; } }
    var STATIC = document.head.querySelector('meta[name="project-slug"]'); /* готовая страница project-<имя>.html: метаданные уже в HTML */
    function applySeo(p, title) {
        if (STATIC) return;
        var fullTitle = title + ' — Portfolio';
        var desc = String(p.description || 'Проект из портфолио разработчика.').slice(0, 200);
        var site = absUrl('./');
        var url = absUrl('project.html') + '?p=' + encodeURIComponent(slug(p.title));
        var img = absUrl(safeImg(p.image) || 'og-image.jpg');
        var link = document.head.querySelector('link[rel="canonical"]');
        if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
        link.href = url;
        setMeta('property', 'og:type', 'website'); setMeta('property', 'og:site_name', 'Portfolio'); setMeta('property', 'og:locale', 'ru_RU');
        setMeta('property', 'og:title', fullTitle); setMeta('property', 'og:description', desc);
        setMeta('property', 'og:url', url); setMeta('property', 'og:image', img);
        setMeta('name', 'twitter:card', 'summary_large_image'); setMeta('name', 'twitter:title', fullTitle);
        setMeta('name', 'twitter:description', desc); setMeta('name', 'twitter:image', img);
        var data = {
            '@context': 'https://schema.org',
            '@graph': [
                { '@type': 'CreativeWork', '@id': url + '#project', name: title, description: desc, url: url, image: img, inLanguage: 'ru',
                  keywords: Array.isArray(p.tags) ? p.tags.slice(0, 20).map(String).join(', ') : undefined,
                  isPartOf: { '@type': 'WebSite', name: 'Portfolio', url: site } },
                { '@type': 'BreadcrumbList', itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Главная', item: site },
                    { '@type': 'ListItem', position: 2, name: 'Проекты', item: absUrl('projects.html') },
                    { '@type': 'ListItem', position: 3, name: title, item: url } ] }
            ]
        };
        var old = document.head.querySelector('script[type="application/ld+json"]');
        if (old) old.remove();
        var s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify(data);
        document.head.appendChild(s);
    }

    function addSource(parent, p, en) {
        var u = safeUrl(p.source); if (!u) return;
        var box = el('div', 'detail-source');
        var lic = p.license ? String(p.license) : '';
        box.appendChild(el('span', 'detail-source-label', (en ? 'Open source' : 'Открытый исходный код') + (lic ? ' · ' + (en ? 'license ' : 'лицензия ') + lic : '')));
        var a = el('a', 'detail-source-link', en ? 'Source code on GitHub ↗' : 'Исходный код на GitHub ↗');
        a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer';
        box.appendChild(a);
        parent.appendChild(box);
    }

    function addDownloads(parent, p, en) {
        addSource(parent, p, en);
        if (!Array.isArray(p.downloads) || !p.downloads.length) return;
        var cur = Array.isArray(p.changelog) && p.changelog[0];
        if (cur && /^\d+\.\d+\.\d+$/.test(String(cur.version))) {
            var d0 = /^\d{4}-\d{2}-\d{2}$/.test(String(cur.date || '')) ? ' · ' + cur.date : '';
            parent.appendChild(el('p', 'detail-version', (en ? 'Current version: v' : 'Текущая версия: v') + cur.version + d0));
        }
        var box = el('div', 'detail-downloads');
        var n = 0;
        p.downloads.slice(0, 6).forEach(function (d) {
            var u = safeUrl(d && d.url); if (!u) return;
            var b = el('a', 'btn ' + (n === 0 ? 'btn-primary ' : '') + 'detail-cta', String((en ? d.labelEn : d.label) || d.label || 'Скачать'));
            b.href = u; b.target = '_blank'; b.rel = 'noopener noreferrer';
            box.appendChild(b); n++;
        });
        if (!n) return;
        parent.appendChild(box);
        var note = en ? p.downloadNoteEn : p.downloadNote;
        if (note) parent.appendChild(el('p', 'detail-note', String(note)));
    }

    function addChangelog(parent, p) {
        var blocks = [['changelog', 'Что нового', 'Все версии на GitHub ↗', ''], ['changelogEn', "What's new (English)", 'All versions on GitHub ↗', 'en']];
        blocks.forEach(function (b) {
            var list = p[b[0]];
            if (!Array.isArray(list) || !list.length) return;
            var sec = el('section', 'detail-changelog');
            if (b[3]) sec.setAttribute('lang', b[3]);
            sec.appendChild(el('h2', 'detail-sub', b[1]));
            list.slice(0, 5).forEach(function (v) {
                if (!v || !/^\d+\.\d+\.\d+$/.test(String(v.version))) return;
                var row = el('div', 'changelog-entry');
                var h = el('h3', 'changelog-version', 'v' + v.version);
                if (/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ''))) h.appendChild(el('span', 'changelog-date', String(v.date)));
                row.appendChild(h);
                var ul = el('ul', 'feature-list');
                (Array.isArray(v.items) ? v.items : []).slice(0, 12).forEach(function (t) { ul.appendChild(el('li', null, String(t))); });
                row.appendChild(ul);
                sec.appendChild(row);
            });
            var u = safeUrl(p.source);
            if (u && b[3] === '') {
                var a = el('a', 'detail-source-link', b[2]);
                a.href = u.replace(/\/$/, '') + '/blob/main/CHANGELOG.md'; a.target = '_blank'; a.rel = 'noopener noreferrer';
                sec.appendChild(a);
            }
            parent.appendChild(sec);
        });
    }

    function render(p) {
        var title = String(p.title || 'Проект');
        document.title = title + ' — Portfolio';
        var md = document.querySelector('meta[name="description"]');
        if (md && p.description) md.setAttribute('content', String(p.description).slice(0, 200));
        applySeo(p, title);

        root.textContent = '';
        var head = el('div', 'page-header');
        head.appendChild(el('h1', null, title));
        head.appendChild(el('p', null, p.category === 'file' ? 'Файл / приложение' : p.category === 'bot' ? 'Telegram-бот' : 'Веб-сайт'));
        root.appendChild(head);

        var grid = el('div', 'detail-grid');
        var img = safeImg(p.image);
        if (img) {
            var im = el('img', 'detail-img');
            im.src = img; im.alt = 'Превью проекта ' + title; im.width = 640; im.height = 400;
            grid.appendChild(im);
        }

        var info = el('div', 'detail-info');
        if (Array.isArray(p.tags) && p.tags.length) {
            var tags = el('div', 'project-tags');
            p.tags.slice(0, 20).forEach(function (t) { tags.appendChild(el('span', 'tag', String(t))); });
            info.appendChild(tags);
        }
        info.appendChild(el('p', 'detail-lead', String(p.description || '')));
        addDownloads(info, p, false);
        if (p.details) {
            String(p.details).split(/\n\s*\n/).forEach(function (para) {
                if (para.trim()) info.appendChild(el('p', 'detail-text', para.trim()));
            });
        }
        if (Array.isArray(p.features) && p.features.length) {
            info.appendChild(el('h2', 'detail-sub', 'Возможности'));
            var ul = el('ul', 'feature-list');
            p.features.slice(0, 20).forEach(function (f) { ul.appendChild(el('li', null, String(f))); });
            info.appendChild(ul);
        }
        if (p.sha256 && /^[0-9a-fA-F]{64}$/.test(String(p.sha256))) {
            info.appendChild(el('h2', 'detail-sub', 'Контрольная сумма SHA-256'));
            info.appendChild(el('code', 'detail-hash', String(p.sha256).toLowerCase()));
            info.appendChild(el('p', 'detail-text', 'Проверить скачанный файл: Get-FileHash .\\имя_файла -Algorithm SHA256 (PowerShell). Если значение не совпало, не запускайте файл.'));
        }
        var href = safeUrl(p.link);
        if (href) {
            var a = el('a', 'btn btn-primary detail-cta', String(p.buttonText || 'Открыть'));
            a.href = href;
            if (p.type === 'download') { a.setAttribute('download', ''); a.rel = 'noopener noreferrer'; }
            else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
            info.appendChild(a);
        }
        grid.appendChild(info);
        if (Array.isArray(p.gallery) && p.gallery.length) { var gal = buildGallery(p.gallery); if (gal) { gal.classList.add('gal-first'); root.appendChild(gal); } }
        root.appendChild(grid);
        addChangelog(root, p);
    }

    /* Карусель скриншотов: стрелки, свайп, клавиши, миниатюры; группы (например, языки) переключаются вкладками */
    function buildGallery(items) {
        var list = items.slice(0, 24).map(function (g) {
            var src = safeImg(g && g.src);
            return src ? { src: src, alt: String(g.alt || ''), caption: String(g.caption || ''), group: String(g.group || ''), w: Number(g.width) || 0, h: Number(g.height) || 0 } : null;
        }).filter(Boolean);
        if (!list.length) return null;
        var groups = [];
        list.forEach(function (g) { if (groups.indexOf(g.group) < 0) groups.push(g.group); });
        var cur = 0, slides = [], group = groups[0];
        var sec = el('section', 'detail-gallery');
        sec.setAttribute('aria-label', 'Скриншоты');
        sec.appendChild(el('h2', 'detail-sub', 'Скриншоты'));
        var tabs = null, tabBtns = [];
        if (groups.length > 1) {
            tabs = el('div', 'gal-tabs'); tabs.setAttribute('role', 'tablist');
            groups.forEach(function (name) {
                var t = el('button', 'gal-tab', name || 'Все'); t.type = 'button'; t.setAttribute('role', 'tab');
                if (/^[A-Za-z]/.test(name)) t.setAttribute('lang', 'en');
                t.addEventListener('click', function () { setGroup(name); });
                tabs.appendChild(t); tabBtns.push(t);
            });
            sec.appendChild(tabs);
        }
        var view = el('div', 'gal');
        view.setAttribute('role', 'group'); view.setAttribute('aria-roledescription', 'карусель'); view.tabIndex = 0;
        var track = el('div', 'gal-track');
        var prev = el('button', 'gal-nav gal-prev'); prev.type = 'button'; prev.setAttribute('aria-label', 'Предыдущий скриншот'); prev.textContent = '‹';
        var next = el('button', 'gal-nav gal-next'); next.type = 'button'; next.setAttribute('aria-label', 'Следующий скриншот'); next.textContent = '›';
        var count = el('div', 'gal-count');
        view.appendChild(track); view.appendChild(prev); view.appendChild(next); view.appendChild(count);
        var cap = el('p', 'gal-caption'); cap.setAttribute('aria-live', 'polite');
        var thumbs = el('div', 'gal-thumbs');
        sec.appendChild(view); sec.appendChild(cap); sec.appendChild(thumbs);

        function width() { return track.clientWidth || 1; }
        function update(i) {
            cur = Math.max(0, Math.min(slides.length - 1, i));
            count.textContent = (cur + 1) + ' / ' + slides.length;
            cap.textContent = slides[cur] ? slides[cur].caption : '';
            Array.prototype.forEach.call(thumbs.children, function (t, k) { t.classList.toggle('on', k === cur); if (k === cur) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
            prev.disabled = cur === 0; next.disabled = cur === slides.length - 1;
            var on = thumbs.children[cur];
            if (on && thumbs.scrollWidth > thumbs.clientWidth) thumbs.scrollTo({ left: on.offsetLeft - (thumbs.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' });
        }
        function go(i) { i = Math.max(0, Math.min(slides.length - 1, i)); track.scrollTo({ left: i * width(), behavior: 'smooth' }); update(i); }
        function setGroup(name) {
            group = name;
            slides = list.filter(function (g) { return g.group === name; });
            track.textContent = ''; thumbs.textContent = '';
            slides.forEach(function (g, i) {
                var fig = el('figure', 'gal-slide');
                var im = el('img'); im.src = g.src; im.alt = g.alt; im.decoding = 'async';
                if (i > 0) im.loading = 'lazy';
                if (g.w && g.h) { im.width = g.w; im.height = g.h; }
                fig.appendChild(im); track.appendChild(fig);
                var tb = el('button', 'gal-thumb'); tb.type = 'button'; tb.setAttribute('aria-label', 'Скриншот ' + (i + 1));
                var ti = el('img'); ti.src = g.src; ti.alt = ''; ti.loading = 'lazy'; ti.width = 96; ti.height = 64;
                tb.appendChild(ti); tb.addEventListener('click', function () { go(i); });
                thumbs.appendChild(tb);
            });
            tabBtns.forEach(function (t, k) { var on = groups[k] === name; t.classList.toggle('on', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); });
            var multi = slides.length > 1;
            [prev, next, count, thumbs].forEach(function (n) { n.hidden = !multi; });
            track.scrollTo({ left: 0 });
            update(0);
        }
        prev.addEventListener('click', function () { go(cur - 1); });
        next.addEventListener('click', function () { go(cur + 1); });
        view.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault(); }
            else if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault(); }
        });
        var raf = 0;
        track.addEventListener('scroll', function () {
            if (raf) return;
            raf = requestAnimationFrame(function () { raf = 0; var i = Math.round(track.scrollLeft / width()); if (i !== cur) update(i); });
        }, { passive: true });
        /* перетаскивание мышью (касанием листает сам браузер) */
        var down = false, sx = 0, sl = 0, dragged = false;
        track.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button !== 0) return; down = true; dragged = false; sx = e.clientX; sl = track.scrollLeft; });
        window.addEventListener('pointermove', function (e) {
            if (!down) return;
            var d = e.clientX - sx; if (Math.abs(d) > 4) { dragged = true; track.classList.add('drag'); }
            if (dragged) track.scrollLeft = sl - d;
        });
        window.addEventListener('pointerup', function () {
            if (!down) return; down = false;
            if (dragged) { track.classList.remove('drag'); go(Math.round(track.scrollLeft / width())); }
        });
        window.addEventListener('resize', function () { track.scrollTo({ left: cur * width() }); });
        setGroup(group);
        return sec;
    }

    var want = STATIC ? String(STATIC.getAttribute('content') || '') : (new URLSearchParams(location.search).get('p') || '');
    fetch('projects.json', { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (list) {
            var found = Array.isArray(list) ? list.filter(function (p) { return slug(p && p.title) === slug(want); })[0] : null;
            if (!found) { setMeta('name', 'robots', 'noindex'); message('Проект не найден. Посмотрите полный список на странице «Проекты».'); return; }
            if (!STATIC && /^project-[a-z0-9-]+\.html$/.test(String(found.page || ''))) { location.replace(found.page); return; }
            render(found);
        })
        .catch(function () { message('Не удалось загрузить проект. Попробуйте обновить страницу.'); });
})();
