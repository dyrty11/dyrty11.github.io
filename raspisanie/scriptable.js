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
const VERSION = 13;
const SITE = "https://dyrty11.github.io/raspisanie.html";
const ACCENT = new Color("#2d6ee6");

const DAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const family = config.widgetFamily || "large";
const now = new Date();
const minute = now.getHours() * 60 + now.getMinutes();
const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// Вид «жидкое стекло»: тёмный переливающийся фон и полупрозрачные скруглённые плашки с тонкой светлой кромкой.
// Настоящий размытый материал iOS сторонним виджетам недоступен, поэтому стекло нарисовано слоями.
// Если на телефоне плашки закрашиваются белым и прячут текст, в параметре виджета напишите «плоский»:
// тогда остаётся один текст без заливок и рамок (параметр можно сочетать: «завтра плоский»).
const PARAMS = String(args.widgetParameter || "").trim().toLowerCase().split(/[\s,;]+/).filter(Boolean);
const GLASS = !PARAMS.some((p) => p.startsWith("плоск") || p === "flat");
const INK = new Color("#ffffff");
const MUTED = GLASS ? new Color("#ffffff", 0.62) : new Color("#a39eb6");
const BG = new Color("#12131f");
// акцент: на тёмном стекле светлее, чтобы читался
const LIT = GLASS ? new Color("#93c5fd") : ACCENT;

// Стеклянная плашка: лёгкая белая заливка, кромка и скругление. В плоском виде ничего не делает.
function glass(stack, { fill = "#ffffff", alpha = 0.1, edge = "#ffffff", edgeAlpha = 0.22, radius = 16 } = {}) {
  if (!GLASS) return stack;
  stack.backgroundColor = new Color(fill, alpha);
  stack.cornerRadius = radius;
  stack.borderWidth = 1;
  stack.borderColor = new Color(edge, edgeAlpha);
  return stack;
}

// Фон: тёмный градиент и два мягких цветовых пятна, на которых стекло и видно.
function glassBackground() {
  widget.backgroundColor = BG;
  try {
    const gradient = new LinearGradient();
    gradient.colors = [new Color("#1b2a5e"), new Color("#2a1650"), new Color("#0d1020")];
    gradient.locations = [0, 0.55, 1];
    gradient.startPoint = new Point(0, 0);
    gradient.endPoint = new Point(1, 1);
    widget.backgroundGradient = gradient;
    const wide = family === "medium";
    const w = wide ? 800 : 600, h = wide ? 380 : 640;
    const ctx = new DrawContext();
    ctx.size = new Size(w, h);
    ctx.opaque = false;
    ctx.respectScreenScale = true;
    const blob = (cx, cy, radius, hex, alpha) => {
      for (let i = 0; i < 24; i++) {
        const r = radius * (1 - i / 24);
        ctx.setFillColor(new Color(hex, alpha / 9));
        ctx.fillEllipse(new Rect(cx - r, cy - r, r * 2, r * 2));
      }
    };
    blob(w * 0.15, h * 0.1, Math.min(w, h) * 0.55, "#3b82f6", 0.9);
    blob(w * 0.9, h * 0.95, Math.min(w, h) * 0.6, "#a855f7", 0.9);
    blob(w * 0.85, h * 0.2, Math.min(w, h) * 0.3, "#22d3ee", 0.55);
    widget.backgroundImage = ctx.getImage();
  } catch (e) {}
}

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

// строка состояния: что идёт, что дальше, когда конец дня; для другого дня итог
function statusLine() {
  if (!day || !day.list.length) return "";
  const list = day.list;
  const begin = toMinutes(list[0][0]);
  const finish = toMinutes(list[list.length - 1][1]);
  const summary = `${list.length} ${lessonWord(list.length)} · ${list[0][0]}–${list[list.length - 1][1]} · в школе ${span(finish - begin)}`;
  if (day.shift !== 0) return summary;
  if (minute >= finish) return `Уроки закончились · ${summary}`;
  if (minute < begin) return `Первый урок в ${list[0][0]}, через ${span(begin - minute)} · ${list.length} ${lessonWord(list.length)}`;
  const current = list.find((l) => toMinutes(l[0]) <= minute && minute < toMinutes(l[1]));
  const next = list.find((l) => toMinutes(l[0]) > minute);
  let line = current ? `Сейчас ${current[2]}, ещё ${span(toMinutes(current[1]) - minute)}` : "Перемена";
  if (next) line += ` · дальше ${next[2]} в ${next[0]}`;
  return `${line} · конец в ${list[list.length - 1][1]}`;
}

// ссылки для касаний: виджет нельзя перерисовать на месте, поэтому касание открывает Scriptable на нужном дне
const base = URLScheme.forRunningScript();
const link = (query) => base + (base.includes("?") ? "&" : "?") + query;

// касание урока в приложении: подробности и сколько осталось
async function showLesson() {
  const index = args.queryParameters && args.queryParameters.lesson;
  const lesson = day && index !== undefined ? day.list[Number(index)] : null;
  if (!lesson) return;
  const [start, end, name, room, , teacher, changed] = lesson;
  let status = "";
  if (day.shift === 0) {
    status = toMinutes(end) <= minute ? "Урок закончился" : toMinutes(start) <= minute
      ? `Идёт сейчас, осталось ${toMinutes(end) - minute} мин` : `Начнётся через ${toMinutes(start) - minute} мин`;
  }
  const alert = new Alert();
  alert.title = name;
  alert.message = [`${start}–${end}`, room ? `Кабинет ${room}` : "", teacher || "", changed ? "Замена" : "", day.note || "", status].filter(Boolean).join("\n");
  alert.addAction("Закрыть");
  await alert.presentAlert();
}

if (family.startsWith("accessory")) {
  // экран блокировки
  const next = upcoming[0];
  text(widget, next ? `${next[0]} ${next[2]}` : "Уроков нет", Font.semiboldSystemFont(13), Color.white(), 2);
  if (next) text(widget, next[3] ? `кабинет ${next[3]}` : title, Font.regularSystemFont(12), Color.white());
} else {
  if (GLASS) glassBackground();
  else widget.backgroundColor = BG;
  widget.setPadding(14, 14, 12, 14);
  const head = widget.addStack();
  head.centerAlignContent();
  text(head, title, Font.boldSystemFont(family === "small" ? 14 : 17), INK);
  head.addSpacer();
  if (hasUpdate && family !== "small") {
    text(head, "Есть обновление", Font.mediumSystemFont(12), LIT);
  } else if (day && family !== "small") {
    const date = `${day.date.getDate()}.${String(day.date.getMonth() + 1).padStart(2, "0")}`;
    // в шапке уже может стоять день недели, тогда справа только число
    text(head, day.shift < 2 ? `${DAYS[day.index].toLowerCase()}, ${date}` : date, Font.mediumSystemFont(12), MUTED);
  }

  if (family === "large") {
    // полоса дней: касание открывает приложение на этом дне
    widget.addSpacer(6);
    // как нижняя панель Telegram: одна стеклянная капсула, выбранный день светится внутри неё
    const strip = glass(widget.addStack(), { alpha: 0.15, edgeAlpha: 0.42, radius: 22 });
    strip.centerAlignContent();
    if (GLASS) strip.setPadding(4, 4, 4, 4);
    SHORT.forEach((label, index) => {
      if (index) strip.addSpacer(4);
      const pill = strip.addStack();
      pill.setPadding(4, 0, 4, 0);
      pill.size = new Size(44, 0);
      pill.centerAlignContent();
      pill.addSpacer();
      const chosen = day && day.index === index;
      if (chosen) glass(pill, { alpha: 0.3, edgeAlpha: 0.6, radius: 18 });
      const has = lessonsOn(dayAt(index).date).list.length > 0;
      text(pill, label, chosen ? Font.heavySystemFont(14) : Font.mediumSystemFont(12), chosen && !GLASS ? ACCENT : has || chosen ? INK : MUTED);
      pill.addSpacer();
      pill.url = link(`day=${index}`);
    });
  }
  if (family !== "small") {
    if (day && day.note) {
      widget.addSpacer(6);
      const chip = glass(widget.addStack(), { fill: "#f59e0b", alpha: 0.2, edge: "#fbbf24", edgeAlpha: 0.5, radius: 14 });
      if (GLASS) chip.setPadding(4, 10, 4, 10);
      text(chip, `Замена: ${day.note}`, Font.semiboldSystemFont(12), GLASS ? new Color("#fde68a") : ACCENT, 2);
    }
    const line = GLASS && family === "medium" && upcoming.length > 2 ? "" : statusLine();
    if (line) {
      widget.addSpacer(6);
      text(widget, line, Font.regularSystemFont(11), MUTED, 2);
    }
  }
  widget.addSpacer(8);

  if (!day) {
    text(widget, "Уроков нет", Font.mediumSystemFont(15), MUTED);
  } else if (!day.list.length) {
    text(widget, "В этот день уроков нет", Font.mediumSystemFont(15), MUTED);
    if (day.note && family === "small") text(widget, day.note, Font.regularSystemFont(11), LIT, 3);
  } else if (family === "small") {
    const [first, second] = upcoming.length ? upcoming : day.list;
    const card = glass(widget.addStack(), { alpha: 0.12, radius: 22, fill: first[4], edgeAlpha: 0.4 });
    card.layoutVertically();
    if (GLASS) card.setPadding(10, 10, 10, 10);
    const top = card.addStack();
    top.centerAlignContent();
    text(top, "▌", Font.boldSystemFont(22), new Color(first[4]));
    top.addSpacer(4);
    text(top, first[2], Font.semiboldSystemFont(17), INK, 2);
    card.addSpacer(3);
    text(card, `${live(first) ? "до " + first[1] : "в " + first[0]}${first[3] ? " · каб. " + first[3] : ""}`,
      live(first) ? Font.semiboldSystemFont(12) : Font.mediumSystemFont(12), live(first) ? LIT : MUTED);
    widget.addSpacer();
    if (live(first)) text(widget, `Ещё ${span(toMinutes(first[1]) - minute)}${second ? ` · потом ${second[2]}` : ""}`, Font.regularSystemFont(11), MUTED, 2);
    else if (day.shift === 0 && upcoming.length) text(widget, `Через ${span(toMinutes(first[0]) - minute)}${second ? ` · потом ${second[2]}` : ""}`, Font.regularSystemFont(11), MUTED, 2);
    else if (second) text(widget, `Потом: ${second[2]}`, Font.regularSystemFont(11), MUTED);
  } else {
    const limit = family === "medium" ? 3 : GLASS ? 6 : 7;
    // окно списка начинается с ближайшего урока, но не оставляет пустоту внизу
    const first = upcoming.length ? day.list.indexOf(upcoming[0]) : 0;
    const from = Math.max(0, Math.min(day.list.length - limit, first));
    day.list.slice(from, from + limit).forEach((lesson, offset) => {
      const [start, end, name, room, color, teacher, changed] = lesson;
      const index = from + offset;
      const gap = index > 0 ? toMinutes(start) - toMinutes(day.list[index - 1][1]) : 0;
      if (family === "large" && gap >= 40) {
        text(widget, `окно ${span(gap)}`, Font.mediumSystemFont(11), MUTED);
        widget.addSpacer(2);
      }
      const past = day.shift === 0 && toMinutes(end) <= minute;
      const row = widget.addStack();
      row.centerAlignContent();
      if (GLASS) {
        // идущий урок: стекло с оттенком цвета предмета; прошедший: почти прозрачное
        if (live(lesson)) glass(row, { fill: color, alpha: 0.32, edge: color, edgeAlpha: 0.65, radius: 20 });
        else glass(row, { alpha: past ? 0.05 : 0.14, edgeAlpha: past ? 0.12 : 0.34, radius: 20 });
        row.setPadding(family === "medium" ? 4 : 6, 12, family === "medium" ? 4 : 6, 12);
      } else row.setPadding(2, 0, 2, 0);
      row.url = link(`day=${day.index}&lesson=${from + offset}`);
      text(row, "▌", Font.boldSystemFont(family === "medium" ? 22 : 26), past ? MUTED : new Color(color));
      row.addSpacer(6);
      const time = row.addStack();
      time.layoutVertically();
      time.size = new Size(40, 0);
      text(time, start, Font.semiboldMonospacedSystemFont(12), live(lesson) && !GLASS ? ACCENT : past ? MUTED : INK);
      text(time, end, Font.regularMonospacedSystemFont(10), MUTED);
      row.addSpacer(8);
      text(row, name, live(lesson) ? Font.boldSystemFont(15) : Font.mediumSystemFont(14), past ? MUTED : INK);
      row.addSpacer();
      const note = live(lesson) ? `ещё ${span(toMinutes(end) - minute)}` : day.shift === 0 && !past && family === "large" ? `через ${span(toMinutes(start) - minute)}` : "";
      const tail = [room, family === "large" ? teacher : "", changed ? "замена" : "", note].filter(Boolean).join(" · ");
      const hot = GLASS ? new Color("#fde68a") : ACCENT;
      if (tail) text(row, tail, Font.mediumSystemFont(12), live(lesson) ? (GLASS ? INK : ACCENT) : changed ? hot : MUTED);
      widget.addSpacer(GLASS ? 4 : 3);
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

if (config.runsInApp) {
  await showLesson();
  await widget.presentLarge();
}
Script.setWidget(widget);
Script.complete();
