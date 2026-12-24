// Variables used by Scriptable.
// icon-color: deep-purple; icon-glyph: calendar-alt;

// Виджет расписания. Создан на https://dyrty11.github.io/raspisanie.html
// Изменилось расписание: скопируйте код на сайте заново и замените этот.
// Ссылка из бота: если она есть, расписание и замены берутся оттуда каждый раз, а ниже лежит запасная копия.
const SYNC = "__SYNC__";
let DATA = __DATA__;
// Замены на отдельные даты: { "ГГГГ-ММ-ДД": { note, lessons } }. Пустой список значит «уроков нет».
let OVER = __OVER__;
let HW = {};

// Версия кода виджета. Сайт сообщает, если вышла новая (файл raspisanie/version.json).
const VERSION = 22;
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
// Мягкие скруглённые плашки. Если на телефоне они всё равно закрашиваются белым, в параметре виджета напишите «плоский»: останется один текст.
const FLAT = PARAMS.some((p) => p.startsWith("плоск") || p === "flat");
// Плашки полупрозрачные: белый или синий с малой непрозрачностью поверх чёрного. Обычный вид тот же
// (белый 11% на чёрном это #1c1c1e). iOS в режимах «Тонированные» и «Прозрачные» красит любую
// сплошную заливку, в том числе картинку, в белый и белый текст пропадает; полупрозрачная заливка
// остаётся лёгкой подложкой. Сплошной цвет и backgroundImage для плашек не возвращать.
const PLATES = { "#1c1c1e": ["#ffffff", 0.11], "#141416": ["#ffffff", 0.08], "#2d6ee6": ["#2d6ee6", 0.6] };
function fill(stack, hex, radius, pad) {
  if (!FLAT) {
    const [color, alpha] = PLATES[hex] || ["#ffffff", 0.1];
    stack.backgroundColor = new Color(color, alpha);
    stack.cornerRadius = radius;
    if (pad) stack.setPadding(...pad);
  }
  return stack;
}

const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
// домашнее задание на урок: дата и время начала
const homework = (date, start) => (HW[dateKey(date)] || {})[start] || "";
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
  const { over, hw, ...week } = info;
  DATA = week;
  OVER = over || {};
  HW = hw || {};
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

// Обратный отсчёт рисует сама система и тикает без обновления виджета: «ещё 12:34», «через 5:00».
// Если у Scriptable нет таймера, остаётся обычный текст с минутами.
const atMinute = (m) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, m);
function countdown(stack, prefix, minuteAt, fallback, font, color) {
  const row = stack.addStack();
  row.centerAlignContent();
  try {
    text(row, prefix + " ", font, color);
    const d = row.addDate(atMinute(minuteAt));
    d.applyTimerStyle();
    d.font = font;
    d.textColor = color;
    d.lineLimit = 1;
  } catch (e) {
    text(row, fallback, font, color);
  }
}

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
    return { index, name: DAYS[index], shift: d.shift, date: `${d.date.getDate()}.${String(d.date.getMonth() + 1).padStart(2, "0")}`, note: d.note, list: d.list.map((l) => [l[0], l[1], l[2], l[3] || "", l[4], l[5] || "", l[6] === true, homework(d.date, l[0])]) };
  });
  const startDay = day ? day.index : Math.min(todayIndex, 5);
  const open = args.queryParameters && args.queryParameters.lesson !== undefined ? Number(args.queryParameters.lesson) : -1;
  const html = /*PAGE-START*/`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:#000;color:#fff;font:16px -apple-system,Roboto,system-ui,sans-serif;padding:max(28px,env(safe-area-inset-top)) 16px 56px}
h1{font-size:34px;margin:6px 4px 2px;letter-spacing:-.8px;font-weight:700}
.sub{color:#8e8e93;font-size:14px;min-height:20px;margin:0 4px 18px}
.tabs{display:flex;gap:6px;margin-bottom:16px;background:#1c1c1e;border-radius:999px;padding:5px}
.tab{flex:1;text-align:center;padding:10px 0;font-size:14px;color:#8e8e93;border-radius:999px;transition:background .3s,color .3s,transform .2s}
.tab:active{transform:scale(.92)}
.tab.on{background:#fff;color:#000;font-weight:700}
#hero{margin-bottom:12px}
.hero{background:#1c1c1e;border-radius:28px;padding:20px 20px 18px;position:relative;animation:pop .55s cubic-bezier(.2,.9,.3,1) both}
.hl{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#8e8e93;display:flex;align-items:center;gap:8px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}
.live .dot{animation:pulse 1.8s ease-in-out infinite}
.hn{font-size:30px;font-weight:700;margin:10px 0 4px;letter-spacing:-.6px;padding-right:90px}
.hm{color:#aeaeb2;font-size:14px}
.hw{color:#fff;margin-top:8px;line-height:1.5}
.hc{position:absolute;right:20px;top:18px;text-align:right;font-size:34px;font-weight:700;letter-spacing:-1.5px;line-height:1}
.hc small{display:block;font-size:12px;font-weight:400;color:#8e8e93;letter-spacing:0;margin-top:5px}
.hp{height:6px;background:#2c2c2e;border-radius:3px;margin-top:18px;overflow:hidden}
.hp i{display:block;height:100%;width:0;background:var(--c);border-radius:3px;transition:width 1.3s cubic-bezier(.2,.8,.2,1)}
#list{transition:opacity .22s,transform .22s}
#list.out{opacity:0;transform:translateY(8px)}
.row{display:block;background:#141416;border-radius:22px;padding:15px 18px;margin-bottom:8px;animation:in .45s both;transition:background .3s,transform .2s}
.row:active{transform:scale(.985)}
.row.open{background:#1c1c1e}
.top{display:flex;align-items:center;gap:12px}
.t{font:13px ui-monospace,Menlo,monospace;color:#8e8e93;width:44px;flex:none}
.n{flex:1;font-size:17px}
.past{--o:.38;opacity:.38}
.cur{display:none}
.r{color:#8e8e93;font-size:14px}
.more{max-height:0;overflow:hidden;opacity:0;transition:max-height .5s cubic-bezier(.2,.8,.2,1),opacity .35s,margin .35s;margin:0 0 0 22px;color:#c7c7cc;font-size:14px;line-height:1.65}
.open .more{max-height:260px;opacity:1;margin-top:10px}
.gap{color:#636366;font-size:12px;padding:4px 0 10px 20px}
.empty{color:#8e8e93;padding:24px 4px}
@keyframes in{from{opacity:0;transform:translateY(12px)}to{opacity:var(--o,1);transform:none}}
@keyframes endrow{from{opacity:1;transform:none}to{opacity:.38;transform:scale(.985)}}
.row.ended{animation:endrow .9s ease both}
@keyframes pop{from{opacity:0;transform:scale(.96) translateY(8px)}to{opacity:1;transform:none}}
@keyframes pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.5);opacity:.35}}
</style></head><body>
<h1 id="h"></h1><div class="sub" id="s"></div><div class="tabs" id="tabs"></div><div id="hero"></div><div id="list"></div>
<script>
const WEEK=${esc(week)},NOW0=${minute},START=${startDay},OPEN=${open},T0=Date.now();
const SH=["Пн","Вт","Ср","Чт","Пт","Сб"];
const m=t=>+t.slice(0,2)*60+ +t.slice(3);
const E=v=>String(v==null?"":v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const span=x=>x<60?x+" мин":Math.floor(x/60)+" ч"+(x%60?" "+x%60+" мин":"");
const now=()=>NOW0+Math.floor((Date.now()-T0)/60000);
let cur=START;
function head(d){document.getElementById("h").textContent=d.shift===0?"Сегодня":d.shift===1?"Завтра":d.name;
 document.getElementById("s").textContent=d.name.toLowerCase()+", "+d.date+(d.note?" · замена: "+d.note:"");}
function pickHero(d,n){
 let l=null,live=false,label="";
 if(d.shift===0){
  l=d.list.find(x=>m(x[0])<=n&&n<m(x[1]));
  if(l){live=true;label="Сейчас";}
  else{l=d.list.find(x=>m(x[0])>n);label="Дальше";}
 }else{l=d.list[0];label="Первый урок";}
 return {l,live,label};
}
function hero(first){
 const d=WEEK[cur],box=document.getElementById("hero");
 if(!d.list.length){box.innerHTML="";return;}
 const n=now();const h=pickHero(d,n);const l=h.l,live=h.live,label=h.label;
 if(!l){box.innerHTML="";return;}
 const s=m(l[0]),e=m(l[1]);
 const big=live?e-n:d.shift===0?s-n:null;
 const cap=live?"мин до конца":"мин до начала";
 const html='<div class="hero'+(live?" live":"")+'" style="--c:'+E(l[4]||"#8b5cf6")+'"><div class="hl"><span class="dot"></span>'+label+'</div><div class="hn">'+E(l[2])+'</div><div class="hm">'+l[0]+"–"+l[1]+(l[3]?" · кабинет "+E(l[3]):"")+(l[5]?" · "+E(l[5]):"")+'</div>'+(l[7]?'<div class="hm hw">ДЗ: '+E(l[7])+'</div>':"")
  +(big!==null?'<div class="hc">'+big+'<small>'+cap+'</small></div>':"")
  +(live?'<div class="hp"><i data-p="'+Math.round((n-s)/(e-s)*100)+'"></i></div>':"")+'</div>';
 const key=l[0]+l[2]+live;
 if(box.dataset.k===key&&box.firstChild){ // тот же урок: обновляем только цифры и полосу без перерисовки
  const c=box.querySelector(".hc");if(c&&big!==null)c.firstChild.nodeValue=big;
  const i=box.querySelector(".hp i");if(i)i.style.width=Math.round((n-s)/(e-s)*100)+"%";
  return;}
 box.dataset.k=key;box.innerHTML=html;
 const i=box.querySelector(".hp i");if(i)setTimeout(()=>i.style.width=i.dataset.p+"%",80);
}
function draw(first){
 const d=WEEK[cur],n=now(),H=pickHero(d,n).l;head(d);
 document.getElementById("tabs").innerHTML=WEEK.map((w,i)=>'<div class="tab'+(i===cur?" on":"")+'" data-i="'+i+'">'+SH[i]+'</div>').join("");
 document.getElementById("hero").dataset.k="";hero();
 const box=document.getElementById("list");
 if(!d.list.length){box.innerHTML='<div class="empty">В этот день уроков нет</div>';return;}
 box.innerHTML=d.list.map((l,i)=>{
  const s=m(l[0]),e=m(l[1]),past=d.shift===0&&e<=n;
  const gap=i?s-m(d.list[i-1][1]):0;
  let more="Урок "+(i+1)+" из "+d.list.length+" · "+(e-s)+" мин<br>"+l[0]+"–"+l[1]+(l[3]?" · кабинет "+E(l[3]):"");
  if(l[5])more+="<br>Учитель: "+E(l[5]);if(l[6])more+="<br>замена";
  if(l[7])more+="<br>Задано: "+E(l[7]);
  if(d.shift===0&&!past&&s>n)more+="<br>начнётся через "+span(s-n);
  return (gap>=40?'<div class="gap">окно '+span(gap)+'</div>':"")+'<div class="row'+(past?" past":"")+(l===H?" cur":"")+'" data-i="'+i+'" style="--c:'+E(l[4]||"#8b5cf6")+';animation-delay:'+(120+i*45)+'ms"><div class="top"><span class="dot"></span><span class="t">'+l[0]+'</span><span class="n">'+E(l[2])+'</span><span class="r">'+E(l[3])+'</span></div><div class="more">'+more+'</div></div>';
 }).join("");
 if(first&&OPEN>=0&&d.list[OPEN])setTimeout(()=>toggle([...box.children].find(x=>x.dataset.i==OPEN)),700);
}
function toggle(row){if(!row||!row.classList.contains("row"))return;
 const was=row.classList.contains("open");
 document.querySelectorAll(".row.open").forEach(x=>x.classList.remove("open"));
 if(!was)row.classList.add("open");}
document.addEventListener("click",e=>{
 const t=e.target.closest(".tab");
 if(t){const box=document.getElementById("list");cur=+t.dataset.i;box.classList.add("out");setTimeout(()=>{draw(false);box.classList.remove("out")},200);return;}
 const r=e.target.closest(".row");if(r)toggle(r);});
draw(true);
function rows(){const d=WEEK[cur];if(d.shift!==0)return;const n=now();
 document.querySelectorAll(".row").forEach(r=>{const l=d.list[+r.dataset.i];
  if(l&&m(l[1])<=n&&!r.classList.contains("past"))r.classList.add("past","ended");});}
setInterval(function(){hero();rows();},15000);
</script></body></html>`/*PAGE-END*/;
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
    const strip = fill(widget.addStack(), "#1c1c1e", 20, [4, 4, 4, 4]);
    strip.centerAlignContent();
    SHORT.forEach((label, index) => {
      if (index) strip.addSpacer(2);
      const chosen = day && day.index === index;
      const has = lessonsOn(dayAt(index).date).list.length > 0;
      const pill = strip.addStack();
      pill.size = new Size(44, 28);
      pill.centerAlignContent();
      if (chosen) fill(pill, "#2d6ee6", 14);
      pill.addSpacer();
      text(pill, label, chosen ? Font.heavySystemFont(14) : Font.regularSystemFont(13), chosen ? INK : has ? new Color("#c7c7cc") : new Color("#48484a"));
      pill.addSpacer();
      pill.url = link(`day=${index}`);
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
    text(top, "●", Font.boldSystemFont(16), new Color(first[4]));
    top.addSpacer(4);
    text(top, first[2], Font.semiboldSystemFont(18), INK, 2);
    widget.addSpacer(4);
    text(widget, `${live(first) ? "до " + first[1] : "в " + first[0]}${first[3] ? " · каб. " + first[3] : ""}`, Font.mediumSystemFont(12), live(first) ? INK : MUTED);
    widget.addSpacer();
    if (live(first)) countdown(widget, "ещё", toMinutes(first[1]), `ещё ${span(toMinutes(first[1]) - minute)}`, Font.regularSystemFont(11), MUTED);
    else if (second) text(widget, `Потом ${second[2]}`, Font.regularSystemFont(11), MUTED, 2);
  } else {
    // главный блок: идущий урок, иначе ближайший, у другого дня первый
    const heroLesson = day.shift === 0 ? day.list.find(live) || day.list.find((l) => toMinutes(l[0]) > minute) : day.list[0];
    if (heroLesson) {
      const heroIndex = day.list.indexOf(heroLesson);
      const [hs, he, hn, hr, hc, ht, hx] = heroLesson;
      const isLive = live(heroLesson);
      const card = fill(widget.addStack(), "#1c1c1e", 22, [12, 14, 12, 14]);
      card.layoutVertically();
      card.url = link(`day=${day.index}&lesson=${heroIndex}`);
      const box = card.addStack();
      box.centerAlignContent();
      text(box, "●", Font.boldSystemFont(18), new Color(hc));
      box.addSpacer(8);
      const col = box.addStack();
      col.layoutVertically();
      text(col, isLive ? "СЕЙЧАС" : day.shift === 0 ? "ДАЛЬШЕ" : "ПЕРВЫЙ УРОК", Font.mediumSystemFont(10), MUTED);
      text(col, hn, Font.boldSystemFont(family === "medium" ? 21 : 25), INK);
      text(col, [`${hs}–${he}`, hr ? `каб. ${hr}` : "", family === "large" ? ht : "", hx ? "замена" : ""].filter(Boolean).join(" · "), Font.regularSystemFont(12), MUTED);
      const heroHw = homework(day.date, hs);
      if (heroHw) text(col, `ДЗ: ${heroHw}`, Font.mediumSystemFont(12), INK, family === "large" ? 3 : 2);
      box.addSpacer();
      if (isLive) countdown(box, "ещё", toMinutes(he), `ещё ${span(toMinutes(he) - minute)}`, Font.boldSystemFont(16), INK);
      else if (day.shift === 0) countdown(box, "через", toMinutes(hs), `через ${span(toMinutes(hs) - minute)}`, Font.boldSystemFont(16), INK);
      if (isLive) {
        // полоса прогресса урока нарисована картинкой с закруглёнными краями
        try {
          const ctx = new DrawContext();
          ctx.size = new Size(600, 12);
          ctx.opaque = false;
          ctx.respectScreenScale = true;
          ctx.setFillColor(new Color("#ffffff", 0.16));
          ctx.fillRect(new Rect(0, 0, 600, 12));
          ctx.setFillColor(new Color(hc));
          ctx.fillRect(new Rect(0, 0, Math.round(600 * Math.min(1, Math.max(0, (minute - toMinutes(hs)) / (toMinutes(he) - toMinutes(hs))))), 12));
          card.addSpacer(10);
          const bar = card.addImage(ctx.getImage());
          bar.imageSize = new Size(280, 5);
          bar.cornerRadius = 3;
        } catch (e) {}
      }
      widget.addSpacer(10);
    }
    let limit = family === "medium" ? 1 : 5;
    const rest = day.list
      .map((lesson, index) => ({ lesson, index }))
      .filter((x) => x.lesson !== heroLesson && !(day.shift === 0 && toMinutes(x.lesson[1]) <= minute));
    if (rest.length > limit && limit > 1) limit -= 1;
    const hidden = rest.length - limit;
    rest.slice(0, limit).forEach(({ lesson, index }) => {
      const [start, end, name, room, color, teacher, changed] = lesson;
      const row = fill(widget.addStack(), "#141416", 16, [7, 12, 7, 12]);
      row.centerAlignContent();
      row.url = link(`day=${day.index}&lesson=${index}`);
      text(row, "●", Font.boldSystemFont(12), new Color(color));
      row.addSpacer(8);
      const time = row.addStack();
      time.layoutVertically();
      time.size = new Size(40, 0);
      text(time, start, Font.semiboldMonospacedSystemFont(12), INK);
      text(time, end, Font.regularMonospacedSystemFont(10), MUTED);
      row.addSpacer(6);
      text(row, name, Font.regularSystemFont(15), INK);
      row.addSpacer();
      const tail = [room, family === "large" ? teacher : "", changed ? "замена" : ""].filter(Boolean).join(" · ");
      if (tail) text(row, tail, Font.regularSystemFont(12), MUTED);
      widget.addSpacer(6);
    });
    if (hidden > 0) {
      // не поместилось: говорим об этом, касание открывает полный список в приложении
      const more = text(widget, `ещё ${hidden} ${lessonWord(hidden)}`, Font.mediumSystemFont(12), MUTED);
      more.url = link(`day=${day.index}`);
    }
    widget.addSpacer();
  }
}

// когда обновиться: у ближайшей границы урока (точное время выбирает iOS)
const edges = day && day.shift === 0 ? day.list.flatMap((l) => [toMinutes(l[0]), toMinutes(l[1])]).filter((m) => m > minute) : [];
const nextEdge = edges.length ? Math.min(...edges) : 24 * 60 + 1;
const plannedRefresh = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, nextEdge);
// с ссылкой из бота просим систему обновить виджет через 10 минут; чаще iOS не даёт, момент выбирает она сама
const soonest = new Date(Date.now() + (edges.length ? 5 : 10) * 60e3);
widget.refreshAfterDate = SYNC && soonest < plannedRefresh ? soonest : plannedRefresh;

if (config.runsInApp) await showPage();
Script.setWidget(widget);
Script.complete();
