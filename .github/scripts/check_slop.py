#!/usr/bin/env python3
"""Ищет в тексте сайта приметы нейрослопа: рекламные штампы, пустые усилители, фразы-связки.
Читает видимый текст страниц (*.html) и строки из projects.json. Находки выводит списком и завершает работу с кодом 1.
Список короткий и намеренно узкий: он ловит штампы, а не обычные слова. Добавляйте в PATTERNS то, что заметили сами."""
import glob, html, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

# (регулярное выражение, что не так)
PATTERNS = [
    (r'в\s+современном\s+мире|в\s+эпоху\s+цифров|в\s+мире,\s+где', 'вступление «на весь мир»'),
    (r'откройте\s+для\s+себя|погрузитесь|раскройте\s+(?:свой|весь)\s+потенциал', 'рекламный призыв'),
    (r'на\s+новый\s+уровень|нового\s+уровня|next[- ]level', 'пустое «новый уровень»'),
    (r'бесшовн|бескомпромисс|революционн|инновационн|передов(?:ой|ые|ая)\s+технолог', 'штамп из пресс-релиза'),
    (r'мощн(?:ый|ое|ая|ые)\s+(?:инструмент|решение|платформ)', '«мощный инструмент»'),
    (r'идеальн(?:ое|ый|ая)\s+решени|комплексн(?:ое|ый|ая)\s+решени|всё\s+в\s+одном\s+месте', 'штамп «идеальное/комплексное решение»'),
    (r'интуитивно\s+понятн|удобн(?:ый|ая|ое)\s+и\s+(?:простой|быстрый|функциональн)', 'пустая похвала интерфейсу'),
    (r'играет\s+(?:ключевую|важную)\s+роль|стоит\s+отметить|важно\s+отметить|подводя\s+итог|в\s+заключение', 'фраза-связка'),
    (r'не\s+просто\s+[^.!?]{3,60},\s*а\s', '«не просто X, а Y»'),
    (r'\b(?:delve|tapestry|seamless(?:ly)?|leverage|elevate|unlock\s+the|game[- ]changer|cutting[- ]edge|state[- ]of[- ]the[- ]art|supercharge)\b', 'английский штамп'),
    (r'!{2,}|\?!', 'несколько знаков подряд'),
]

# Приметы в разметке: плашка над заголовком, двухцветное слово в заголовке, строка «цифр-достижений», тройка карточек-«преимуществ»
STRUCTURE = [
    (r'<(?:span|p|div)[^>]+class="[^"]*\b(?:badge|eyebrow|kicker)\b[^"]*"', 'плашка над заголовком (badge/eyebrow)'),
    (r'<h[12][^>]*>[^<]*<em>', 'двухцветное слово в заголовке'),
    (r'<(?:ul|div)[^>]+class="[^"]*\bstats\b', 'строка «цифр-достижений»'),
    (r'class="[^"]*\bservices-grid\b', 'сетка из карточек-«преимуществ»'),
]

def structure_hits(path):
    s = open(path, encoding='utf-8').read()
    s = re.sub(r'<(script|style|template)[\s\S]*?</\1>', ' ', s, flags=re.I)
    for rx, why in STRUCTURE:
        for m in re.finditer(rx, s):
            yield (os.path.basename(path), why, s[m.start():m.start() + 70].replace('\n', ' '))

def visible_text(path):
    s = open(path, encoding='utf-8').read()
    s = re.sub(r'<(script|style|svg|template)[\s\S]*?</\1>', ' ', s, flags=re.I)
    s = re.sub(r'<!--[\s\S]*?-->', ' ', s)
    for m in re.finditer(r'<meta[^>]+(?:name|property)="(?:description|og:description|og:title|twitter:description)"[^>]+content="([^"]*)"', s):
        yield html.unescape(m.group(1))
    for chunk in re.split(r'<[^>]+>', s):
        t = html.unescape(chunk).strip()
        if len(t) > 3:
            yield t

def json_strings(path):
    def walk(x):
        if isinstance(x, str): yield x
        elif isinstance(x, list):
            for i in x: yield from walk(i)
        elif isinstance(x, dict):
            for k, v in x.items():
                if k in ('title', 'description', 'details', 'buttonText', 'summary', 'text'): yield from walk(v)
    yield from walk(json.load(open(path, encoding='utf-8')))

def main():
    hits = []
    sources = [(f, visible_text(f)) for f in sorted(glob.glob(os.path.join(ROOT, '*.html')))]
    pj = os.path.join(ROOT, 'projects.json')
    if os.path.exists(pj): sources.append((pj, json_strings(pj)))
    for path, texts in sources:
        for t in texts:
            for rx, why in PATTERNS:
                m = re.search(rx, t, flags=re.I)
                if m: hits.append((os.path.basename(path), why, t[max(0, m.start() - 30):m.end() + 30].replace('\n', ' ')))
    for path in sorted(glob.glob(os.path.join(ROOT, '*.html'))):
        if os.path.basename(path) in ('admin.html',): continue
        hits.extend(structure_hits(path))
    if hits:
        print('Найдены приметы нейрослопа:')
        for f, why, ctx in hits: print(f'  {f}: {why}: «…{ctx}…»')
        return 1
    print('OK: приметы нейрослопа не найдены')
    return 0

if __name__ == '__main__':
    sys.exit(main())
