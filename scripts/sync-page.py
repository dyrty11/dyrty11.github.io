#!/usr/bin/env python3
"""Кладёт raspisanie/page.html в виджет iPhone (между метками PAGE) и в assets Android."""
import pathlib, re, shutil
root = pathlib.Path(__file__).resolve().parent.parent
page = (root / "raspisanie/page.html").read_text(encoding="utf-8")
assert "`" not in page and "${" not in page
shutil.copyfile(root / "raspisanie/page.html", root / "android/app/src/main/assets/day.html")
tpl = (page.replace("__WEEK__", "${esc(week)}").replace("__NOW__", "${minute}")
       .replace("__START__", "${startDay}").replace("__OPEN__", "${open}"))
js = root / "raspisanie/scriptable.js"
src = js.read_text(encoding="utf-8")
new = "/*PAGE-START*/`" + tpl.strip() + "`/*PAGE-END*/"
src, n = re.subn(r"/\*PAGE-START\*/.*?/\*PAGE-END\*/", lambda _: new, src, flags=re.S)
if n == 0:
    src, n = re.subn(r"const html = `<!doctype html>.*?</html>`;", lambda _: "const html = " + new + ";", src, count=1, flags=re.S)
assert n == 1, "метки страницы не найдены"
js.write_text(src, encoding="utf-8")
print("страница обновлена")
