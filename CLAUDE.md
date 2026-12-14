# Контекст проекта: dyrty11.github.io

Статичный сайт-портфолио на GitHub Pages (ветка `main`), владелец dyrty11. Язык сайта и общения: русский.
Связанный репозиторий: `dyrty11/filepilot` (Windows-приложение FilePilot, MIT). Релизы FilePilot отражаются на сайте.

## Правила работы
- Отвечать по-русски, коротко и просто. Не задавать лишних вопросов: делать и выпускать (commit + push в `main`).
- Работать небольшими этапами, экономно по токенам.
- Никакого ИИ-«воды» в текстах сайта. Перед пушем: `python3 .github/scripts/check_slop.py` и `python3 .github/scripts/check_site.py`.
- Владелец не предоставляет услуг: никаких «закажите», «обсудить проект», «сроки и цены».
- После каждого значимого обновления обновлять этот файл и память Claude (`/areas/portfolio-site.md`).

## Дизайн (решение владельца)
- Мягкий круглый стиль в духе Samsung One UI: чёрный фон, серые карточки `#1c1c1e`, радиус карточек 28px, кнопки-«таблетки», синяя основная кнопка `#2d6ee6`, Boosty оранжевая `#ffa64b`.
- Шрифт Onest (круглый), моноширинный Geist Mono. Без serif, без grain, без shimmer. Фоновая волна в hero тихая.
- Главный файл стилей на публичных страницах: `motion.css` (подключается последним, тянет `tokens.css` и `base.css`). Старые `styles.css`, `theme.css`, `ttyou.css` оставлены ради совместимости.
- Страницы-инструменты (qr, voidforge, cheatsheets, flasher, admin) имеют свои CSS и получают цвета через переменные-алиасы в `motion.css`.
- Тёмная и светлая темы; qr/voidforge/cheatsheets только тёмные.

## Безопасность
- На каждой странице `<meta http-equiv="Content-Security-Policy">` (кроме `googlec509005b43b6aad3.html`). Без инлайн-скриптов, стилей и обработчиков (проверяет `check_site.py`).
- `index.html` и `qr.html` разрешают `'wasm-unsafe-eval'` ради Rust→WASM QR-движка.
- `_headers` на GitHub Pages не работает, не полагаться на него.
- Все `target=_blank` с `rel=noopener`. Пользовательский текст в innerHTML экранируется.

## Структура
- Страницы: `index`, `projects`, `contacts`, `privacy`, `404`, `admin`; инструменты `qr`, `voidforge`, `cheatsheets`, `flasher`; мини-приложение `miniapp`; виджет расписания `raspisanie` (iPhone через Scriptable, Android через apk).
- Виджет расписания: плоский тёмный вид без стекла и эмодзи. В Scriptable цвета задавать жёстко, не через `Color.dynamic` (в виджетах фон и текст вычисляются по-разному, получаются белые плитки). Без заливок, рамок и скруглённых блоков (на телефоне владельца они рисуются белыми и прячут текст): виджет держится на тексте, цвет урока даёт символ «▌». При изменении `raspisanie/scriptable.js` поднимать `VERSION` и `raspisanie/version.json` вместе.
- Проекты описаны в `projects.json`. Страницы `project-*.html` генерирует `python3 scripts/build-project-pages.py`; он же обновляет `sitemap.xml`. После правки `projects.json` запускать его.
- `home-qr.js` — живое QR-демо на главной; `wave.js` — канвас-волна; `reveal.js` — появление блоков; `featured.js` — избранные проекты.
- QR-движок на Rust: `qr-wasm/`, собранный `qr/qr_core.wasm` кладёт GitHub Actions; запасной вариант на JS (`qr/vendor`). Service worker `qr-sw.js`, имя кэша `qr-vN`: при смене файлов увеличивать N.
- CI (`.github/workflows`): `site-checks` (CSP, ссылки, секреты, нейрослоп, синтаксис JS), `build-qr-wasm`, `android-apk`, `sync-filepilot-changelog` (боты коммитят в `main`, перед пушем делать `git pull --rebase`).

## Окружение (песочница Claude)
- Rust-тулчейн и `boosty.to` из песочницы недоступны; wasm собирает Actions.
- Фоновые серверы живут только внутри одного вызова Bash. Chrome от root запускать с `--no-sandbox`.
- Теги git пушить нельзя.

## Открытые вопросы
- Подтвердить, что `https://boosty.to/dyrty_11` принадлежит владельцу.
- FilePilot: заменить SQLite FTS5 на tantivy (поиск и индексация ≈80% времени); проверить исправления горячих клавиш и дубликатов в 0.10.2.
- Мобильная версия QR-генератора (по желанию владельца).
