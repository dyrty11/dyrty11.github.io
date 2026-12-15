// Variables used by Scriptable.
// icon-color: deep-purple; icon-glyph: calendar-alt;

// Виджет расписания. Создан на https://dyrty11.github.io/raspisanie.html
// Изменилось расписание: скопируйте код на сайте заново и замените этот.
// Ссылка из бота: если она есть, расписание и замены берутся оттуда каждый раз, а ниже лежит запасная копия.
const SYNC = "__SYNC__";
let DATA = __DATA__;
// Замены на отдельные даты: { "ГГГГ-ММ-ДД": { note, lessons } }. Пустой список значит «уроков нет».
let OVER = __OVER__;

// Версия кода виджета. Сайт сообщает, если вышла новая (файл raspisanie/version.json).
const VERSION = 14;
const SITE = "https://dyrty11.github.io/raspisanie.html";
const ACCENT = new Color("#2d6ee6");

const DAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const family = config.widgetFamily || "large";
const now = new Date();
const minute = now.getHours() * 60 + now.getMinutes();
const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// Вид: один чёрный монолит, только текст и цветные полосы предметов, без заливок и рамок.
// Виджет iOS не умеет двигаться, поэтому нажатие на день или урок открывает Scriptable
// с анимированной страницей: подробности урока плавно раскрываются, идущий урок мигает.
const PARAMS = String(args.widgetParameter || "").trim().toLowerCase().split(/[\s,;]+/).filter(Boolean);
const INK = new Color("#ffffff");
const MUTED = new Color("#8e8e93");
const BG = new Color("#000000");
const LIT = new Color("#ffffff");

const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
// уроки даты с учётом замены и заметка замены
function lessonsOn(date) {
  const over = OVER[dateKey(date)];
  if (over) return { list: over.lessons || [], note: over.note || "" };
  return { list: DATA[(date.getDay() + 6) % 7] || [], note: "" };
}

// Расписание из бота. Нет сети: берём последнюю удачную копию, потом встроенную.
async function syncSchedule() {
  if (!SYNC.startsWith("https://")) return;
  const fm = FileManager.local();
  const file = fm.joinPath(fm.documentsDirectory(), "raspisanie-sync.json");
  let info = null;
  try {
    const request = new Request(SYNC);
    request.timeoutInterval = 6;
    info = await request.loadJSON();
    if (!info || info.error) info = null;
    else fm.writeString(file, JSON.stringify(info));
  } catch (e) {}
  if (!info) {
    try { info = JSON.parse(fm.readString(file)); } catch (e) {}
  }
  if (!info) return;
  const { over, ...week } = info;
  DATA = week;
  OVER = over || {};
}
await syncSchedule();

// сегодня, если уроки ещё идут, иначе ближайший учебный день
function pickDay() {
  for (let shift = 0; shift < 8; shift++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    const { list, note } = lessonsOn(date);
    if (list.length && (shift > 0 || toMinutes(list[list.length - 1][1]) > minute)) return { date, list, note, shift, index: (date.getDay() + 6) % 7 };
  }
  return null;
}

function text(stack, value, font, color, lines = 1) {
  const item = stack.addText(value);
  item.font = font;
  item.textColor = color;
  item.lineLimit = lines;
  item.minimumScaleFactor = 0.75;
  return item;
}

// Раз в 6 часов спрашиваем у сайта, какая версия последняя. Без сети виджет просто работает дальше.
async function latestVersion() {
  let latest = Keychain.contains("raspisanie.latest") ? Number(Keychain.get("raspisanie.latest")) : 0;
  const checked = Keychain.contains("raspisanie.checked") ? Number(Keychain.get("raspisanie.checked")) : 0;
  if (Date.now() - checked > 6 * 3600e3) {
    try {
      const request = new Request("https://dyrty11.github.io/raspisanie/version.json?t=" + Math.floor(Date.now() / 3600e3));
      request.timeoutInterval = 5;
      const info = await request.loadJSON();
      latest = Number(info.widget) || latest;
      Keychain.set("raspisanie.latest", String(latest));
      Keychain.set("raspisanie.checked", String(Date.now()));
    } catch (e) {}
  }
  return latest;
}

async function announceUpdate(latest) {
  const told = Keychain.contains("raspisanie.told") ? Number(Keychain.get("raspisanie.told")) : 0;
  if (told >= latest) return;
  Keychain.set("raspisanie.told", String(latest));
  const note = new Notification();
  note.title = "Вышло обновление виджета расписания";
  note.body = "Откройте страницу, скопируйте новый код и вставьте его в Scriptable вместо старого.";
  note.openURL = SITE;
  await note.schedule();
}

const latest = await latestVersion();
const hasUpdate = latest > VERSION;
if (hasUpdate) await announceUpdate(latest);

if (config.runsInApp) {
  // при первом запуске из приложения iOS спросит разрешение на уведомления
  if (!Keychain.contains("raspisanie.asked")) {
    Keychain.set("raspisanie.asked", "1");
    const hello = new Notification();
    hello.title = "Расписание";
    hello.body = "Теперь я сообщу, когда выйдет новая версия виджета.";
    await hello.schedule();
  }
  if (hasUpdate) {
    const alert = new Alert();
    alert.title = "Есть обновление виджета";
    alert.message = "Откройте страницу, скопируйте новый код и замените им старый в Scriptable.";
    alert.addAction("Открыть страницу");
    alert.addCancelAction("Позже");
    if ((await alert.presentAlert()) === 0) Safari.open(SITE);
  }
}

// Какой день показывать: параметр виджета («завтра», «пн»…) или ссылка из приложения (?day=0…5), иначе автоматически
const todayIndex = (now.getDay() + 6) % 7;
const SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
function forcedDay() {
  const query = args.queryParameters && args.queryParameters.day;
  if (query !== undefined && /^[0-5]$/.test(query)) return Number(query);
  for (const text of PARAMS) {
    if (text === "сегодня") return todayIndex;
    if (text === "завтра") return (todayIndex + 1) % 7;
    const byName = SHORT.findIndex((d) => text.startsWith(d.toLowerCase()));
    if (byName >= 0) return byName;
  }
  return -1;
}
function dayAt(index) {
  const shift = (index - todayIndex + 7) % 7;
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
  return { date, ...lessonsOn(date), shift, index };
}

const forced = forcedDay();
const day = forced >= 0 ? dayAt(forced) : pickDay();
const widget = new ListWidget();
const title = !day ? "Расписание" : day.shift === 0 ? "Сегодня" : day.shift === 1 ? "Завтра" : DAYS[day.index];
const live = (l) => day.shift === 0 && toMinutes(l[0]) <= minute && minute < toMinutes(l[1]);
const upcoming = day ? day.list.filter((l) => day.shift > 0 || toMinutes(l[1]) > minute) : [];

const span = (m) => (m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ""}`);
const lessonWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? "урок" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "урока" : "уроков");

// короткая строка состояния
function statusLine() {
  if (!day || !day.list.length) return "";
  const list = day.list;
  const summary = `${list.length} ${lessonWord(list.length)} · ${list[0][0]}–${list[list.length - 1][1]}`;
  if (day.shift !== 0) return summary;
  if (minute >= toMinutes(list[list.length - 1][1])) return `Уроки закончились · ${summary}`;
  if (minute < toMinutes(list[0][0])) return `Начало в ${list[0][0]} · ${summary}`;
  return summary;
}

// ссылки для касаний: виджет нельзя перерисовать на месте, поэтому касание открывает Scriptable на нужном дне
const base = URLScheme.forRunningScript();
const link = (query) => base + (base.includes("?") ? "&" : "?") + query;

// Страница в приложении: те же уроки, но по нажатию строка плавно раскрывается, а идущий урок мигает.
const esc = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
async function showPage() {
  const week = [0, 1, 2, 3, 4, 5].map((index) => {
    const d = dayAt(index);
    return { index, name: DAYS[index], shift: d.shift, date: `${d.date.getDate()}.${String(d.date.getMonth() + 1).padStart(2, "0")}`, note: d.note, list: d.list };
  });
  const startDay = day ? day.index : Math.min(todayIndex, 5);
  const open = args.queryParameters && args.queryParameters.lesson !== undefined ? Number(args.queryParameters.lesson) : -1;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:#000;color:#fff;font:16px -apple-system,system-ui,sans-serif;padding:max(20px,env(safe-area-inset-top)) 18px 40px}
h1{font-size:30px;margin:8px 0 2px;letter-spacing:-.5px}
.sub{color:#8e8e93;font-size:14px;min-height:20px;margin-bottom:14px}
.tabs{display:flex;gap:4px;margin-bottom:18px}
.tab{flex:1;text-align:center;padding:9px 0;font-size:14px;color:#8e8e93;border-radius:10px;transition:background .25s,color .25s}
.tab.on{background:#fff;color:#000;font-weight:700}
#list{transition:opacity .22s,transform .22s}
#list.out{opacity:0;transform:translateY(6px)}
.row{display:block;padding:12px 0 12px 14px;position:relative;border-top:1px solid #1c1c1e;cursor:pointer;animation:in .4s both}
.row:before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:2px;background:var(--c);transition:top .3s,bottom .3s}
.row.open:before{top:10px;bottom:10px}
.row.live:before{animation:blink 1.8s ease-in-out infinite}
.top{display:flex;align-items:baseline;gap:12px}
.t{font:12px ui-monospace,Menlo,monospace;color:#8e8e93;width:42px;flex:none}
.n{flex:1;font-size:17px}
.live .n{font-weight:700}
.past{opacity:.4}
.r{color:#8e8e93;font-size:14px}
.more{max-height:0;overflow:hidden;opacity:0;transition:max-height .42s cubic-bezier(.2,.8,.2,1),opacity .3s,margin .3s;margin:0 0 0 54px;color:#c7c7cc;font-size:14px;line-height:1.6}
.open .more{max-height:160px;opacity:1;margin-top:8px}
.bar{height:3px;background:#1c1c1e;border-radius:2px;margin-top:10px;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:var(--c);transition:width 1s cubic-bezier(.2,.8,.2,1)}
.gap{color:#636366;font-size:12px;padding:6px 0 0 14px}
.empty{color:#8e8e93;padding:24px 0}
@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes blink{50%{opacity:.25}}
</style></head><body>
<h1 id="h"></h1><div class="sub" id="s"></div><div class="tabs" id="tabs"></div><div id="list"></div>
<script>
const WEEK=${esc(week)},NOW=${minute},START=${startDay},OPEN=${open};
const m=t=>+t.slice(0,2)*60+ +t.slice(3);
const E=v=>String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const span=x=>x<60?x+" мин":Math.floor(x/60)+" ч"+(x%60?" "+x%60+" мин":"");
let cur=START;
function head(d){document.getElementById("h").textContent=d.shift===0?"Сегодня":d.shift===1?"Завтра":d.name;
 document.getElementById("s").textContent=d.name.toLowerCase()+", "+d.date+(d.note?" · замена: "+d.note:"");}
function draw(first){
 const d=WEEK[cur];head(d);
 document.getElementById("tabs").innerHTML=WEEK.map((w,i)=>'<div class="tab'+(i===cur?" on":"")+'" data-i="'+i+'">'+["Пн","Вт","Ср","Чт","Пт","Сб"][i]+'</div>').join("");
 const box=document.getElementById("list");
 if(!d.list.length){box.innerHTML='<div class="empty">В этот день уроков нет</div>';return;}
 box.innerHTML=d.list.map((l,i)=>{
  const s=m(l[0]),e=m(l[1]),live=d.shift===0&&s<=NOW&&NOW<e,past=d.shift===0&&e<=NOW;
  const gap=i?s-m(d.list[i-1][1]):0;
  let info=[l[0]+"–"+l[1]];if(l[3])info.push("кабинет "+E(l[3]));
  let more=info.join(" · ");if(l[5])more+="<br>"+E(l[5]);if(l[6])more+="<br>замена";
  if(live)more+="<br>идёт, ещё "+span(e-NOW)+'<div class="bar"><i data-p="'+Math.round((NOW-s)/(e-s)*100)+'"></i></div>';
  else if(d.shift===0&&!past)more+="<br>начнётся через "+span(s-NOW);
  return (gap>=40?'<div class="gap">окно '+span(gap)+'</div>':"")+'<div class="row'+(live?" live":"")+(past?" past":"")+'" data-i="'+i+'" style="--c:'+E(l[4]||"#8b5cf6")+';animation-delay:'+i*40+'ms"><div class="top"><span class="t">'+l[0]+'</span><span class="n">'+E(l[2])+'</span><span class="r">'+E(l[3])+'</span></div><div class="more">'+more+'</div></div>';
 }).join("");
 if(first&&OPEN>=0&&d.list[OPEN])setTimeout(()=>toggle(box.children[[...box.children].findIndex(x=>x.dataset.i==OPEN)]),450);
}
function toggle(row){if(!row||!row.classList.contains("row"))return;
 const was=row.classList.contains("open");
 document.querySelectorAll(".row.open").forEach(x=>x.classList.remove("open"));
 if(!was){row.classList.add("open");const i=row.querySelector(".bar i");if(i)setTimeout(()=>i.style.width=i.dataset.p+"%",60);}}
document.addEventListener("click",e=>{
 const t=e.target.closest(".tab");
 if(t){const box=document.getElementById("list");cur=+t.dataset.i;box.classList.add("out");setTimeout(()=>{draw(false);box.classList.remove("out")},200);return;}
 const r=e.target.closest(".row");if(r)toggle(r);});
draw(true);
</script></body></html>`;
  const view = new WebView();
  await view.loadHTML(html);
  await view.present(true);
}

if (family.startsWith("accessory")) {
  // экран блокировки
  const next = upcoming[0];
  text(widget, next ? `${next[0]} ${next[2]}` : "Уроков нет", Font.semiboldSystemFont(13), Color.white(), 2);
  if (next) text(widget, next[3] ? `кабинет ${next[3]}` : title, Font.regularSystemFont(12), Color.white());
} else {
  widget.backgroundColor = BG;
  widget.setPadding(16, 16, 14, 16);
  widget.url = link(day ? `day=${day.index}` : "day=0");
  const head = widget.addStack();
  head.centerAlignContent();
  text(head, title, Font.boldSystemFont(family === "small" ? 15 : 20), INK);
  head.addSpacer();
  if (hasUpdate && family !== "small") {
    text(head, "Есть обновление", Font.mediumSystemFont(12), LIT);
  } else if (day && family !== "small") {
    const date = `${day.date.getDate()}.${String(day.date.getMonth() + 1).padStart(2, "0")}`;
    text(head, day.shift < 2 ? `${DAYS[day.index].toLowerCase()}, ${date}` : date, Font.mediumSystemFont(12), MUTED);
  }

  if (family === "large") {
    // дни одной строкой: выбранный белый и жирный, остальные приглушены, касание открывает страницу на этом дне
    widget.addSpacer(10);
    const strip = widget.addStack();
    strip.centerAlignContent();
    SHORT.forEach((label, index) => {
      if (index) strip.addSpacer();
      const chosen = day && day.index === index;
      const has = lessonsOn(dayAt(index).date).list.length > 0;
      const item = text(strip, label, chosen ? Font.heavySystemFont(15) : Font.regularSystemFont(14), chosen ? INK : has ? new Color("#c7c7cc") : new Color("#48484a"));
      item.url = link(`day=${index}`);
    });
  }
  if (family !== "small") {
    if (day && day.note) {
      widget.addSpacer(8);
      text(widget, `Замена: ${day.note}`, Font.semiboldSystemFont(12), LIT, 2);
    }
    const line = family === "large" ? statusLine() : "";
    if (line) {
      widget.addSpacer(6);
      text(widget, line, Font.regularSystemFont(11), MUTED, 2);
    }
  }
  widget.addSpacer(12);

  if (!day) {
    text(widget, "Уроков нет", Font.mediumSystemFont(15), MUTED);
  } else if (!day.list.length) {
    text(widget, "В этот день уроков нет", Font.mediumSystemFont(15), MUTED);
  } else if (family === "small") {
    const [first, second] = upcoming.length ? upcoming : day.list;
    const top = widget.addStack();
    top.centerAlignContent();
    text(top, "▌", Font.boldSystemFont(24), new Color(first[4]));
    top.addSpacer(4);
    text(top, first[2], Font.semiboldSystemFont(18), INK, 2);
    widget.addSpacer(4);
    text(widget, `${live(first) ? "до " + first[1] : "в " + first[0]}${first[3] ? " · каб. " + first[3] : ""}`, Font.mediumSystemFont(12), live(first) ? INK : MUTED);
    widget.addSpacer();
    if (live(first)) text(widget, `Ещё ${span(toMinutes(first[1]) - minute)}`, Font.regularSystemFont(11), MUTED);
    else if (second) text(widget, `Потом ${second[2]}`, Font.regularSystemFont(11), MUTED, 2);
  } else {
    const limit = family === "medium" ? 3 : 7;
    // список начинается с ближайшего урока, но не оставляет пустоту внизу
    const first = upcoming.length ? day.list.indexOf(upcoming[0]) : 0;
    const from = Math.max(0, Math.min(day.list.length - limit, first));
    day.list.slice(from, from + limit).forEach((lesson, offset) => {
      const [start, end, name, room, color, teacher, changed] = lesson;
      const index = from + offset;
      const past = day.shift === 0 && toMinutes(end) <= minute;
      const row = widget.addStack();
      row.centerAlignContent();
      row.url = link(`day=${day.index}&lesson=${index}`);
      text(row, "▌", Font.boldSystemFont(family === "medium" ? 22 : 26), past ? new Color("#3a3a3c") : new Color(color));
      row.addSpacer(6);
      const time = row.addStack();
      time.layoutVertically();
      time.size = new Size(40, 0);
      text(time, start, Font.semiboldMonospacedSystemFont(12), past ? MUTED : INK);
      text(time, end, Font.regularMonospacedSystemFont(10), MUTED);
      row.addSpacer(8);
      text(row, name, live(lesson) ? Font.boldSystemFont(16) : Font.regularSystemFont(15), past ? MUTED : INK);
      row.addSpacer();
      const tail = live(lesson) ? `ещё ${span(toMinutes(end) - minute)}` : [room, family === "large" ? teacher : "", changed ? "замена" : ""].filter(Boolean).join(" · ");
      if (tail) text(row, tail, Font.regularSystemFont(12), live(lesson) ? INK : MUTED);
      widget.addSpacer(family === "medium" ? 4 : 6);
    });
    widget.addSpacer();
  }
}

// когда обновиться: у ближайшей границы урока (точное время выбирает iOS)
const edges = day && day.shift === 0 ? day.list.flatMap((l) => [toMinutes(l[0]), toMinutes(l[1])]).filter((m) => m > minute) : [];
const nextEdge = edges.length ? Math.min(...edges) : 24 * 60 + 1;
const plannedRefresh = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, nextEdge);
// с ссылкой из бота просим систему обновить виджет через 10 минут; чаще iOS не даёт, момент выбирает она сама
const soonest = new Date(Date.now() + 10 * 60e3);
widget.refreshAfterDate = SYNC && soonest < plannedRefresh ? soonest : plannedRefresh;

if (config.runsInApp) await showPage();
Script.setWidget(widget);
Script.complete();
