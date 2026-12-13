// Variables used by Scriptable.
// icon-color: deep-purple; icon-glyph: calendar-alt;

// Виджет расписания. Создан на https://dyrty11.github.io/raspisanie.html
// Изменилось расписание: скопируйте код на сайте заново и замените этот.
const DATA = __DATA__;

// Версия кода виджета. Сайт сообщает, если вышла новая (файл raspisanie/version.json).
const VERSION = 6;
const SITE = "https://dyrty11.github.io/raspisanie.html";
const ACCENT = new Color("#2d6ee6");

const DAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const family = config.widgetFamily || "large";
const now = new Date();
const minute = now.getHours() * 60 + now.getMinutes();
const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// Плоский вид как на сайте: однотонный фон и плитки с тонкой рамкой
const dyn = (light, dark) => Color.dynamic(new Color(light[0], light[1]), new Color(dark[0], dark[1]));
const INK = dyn(["#1b1740", 1], ["#f7f5ff", 1]);
const MUTED = dyn(["#5b5780", 1], ["#b9b3d6", 1]);
const BG = dyn(["#ffffff", 1], ["#1d1b20", 1]);
const TILE = dyn(["#f1edf4", 1], ["#2a2830", 1]);
const TILE_LIVE = dyn(["#dce8ff", 1], ["#1f3a6e", 1]);
const EDGE = dyn(["#cac4d0", 1], ["#36343b", 1]);

function tile(stack, strong = false, radius = 14) {
  stack.backgroundColor = strong ? TILE_LIVE : TILE;
  stack.cornerRadius = radius;
  stack.borderColor = EDGE;
  stack.borderWidth = 1;
}

// сегодня, если уроки ещё идут, иначе ближайший учебный день
function pickDay() {
  for (let shift = 0; shift < 8; shift++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    const list = DATA[(date.getDay() + 6) % 7] || [];
    if (list.length && (shift > 0 || toMinutes(list[list.length - 1][1]) > minute)) return { date, list, shift, index: (date.getDay() + 6) % 7 };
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
  const text = String(args.widgetParameter || "").trim().toLowerCase();
  if (text === "сегодня") return todayIndex;
  if (text === "завтра") return (todayIndex + 1) % 7;
  const byName = SHORT.findIndex((d) => text.startsWith(d.toLowerCase()));
  return byName;
}
function dayAt(index) {
  const shift = (index - todayIndex + 7) % 7;
  return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift), list: DATA[index] || [], shift, index };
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
  const [start, end, name, room] = lesson;
  let status = "";
  if (day.shift === 0) {
    status = toMinutes(end) <= minute ? "Урок закончился" : toMinutes(start) <= minute
      ? `Идёт сейчас, осталось ${toMinutes(end) - minute} мин` : `Начнётся через ${toMinutes(start) - minute} мин`;
  }
  const alert = new Alert();
  alert.title = name;
  alert.message = [`${start}–${end}`, room ? `Кабинет ${room}` : "", status].filter(Boolean).join("\n");
  alert.addAction("Закрыть");
  await alert.presentAlert();
}

if (family.startsWith("accessory")) {
  // экран блокировки
  const next = upcoming[0];
  text(widget, next ? `${next[0]} ${next[2]}` : "Уроков нет", Font.semiboldSystemFont(13), Color.white(), 2);
  if (next) text(widget, next[3] ? `кабинет ${next[3]}` : title, Font.regularSystemFont(12), Color.white());
} else {
  widget.backgroundColor = BG;
  widget.setPadding(14, 14, 12, 14);
  const head = widget.addStack();
  head.centerAlignContent();
  text(head, title, Font.boldSystemFont(family === "small" ? 14 : 17), INK);
  head.addSpacer();
  if (hasUpdate && family !== "small") {
    text(head, "Есть обновление", Font.mediumSystemFont(12), ACCENT);
  } else if (day && family !== "small") {
    const date = `${day.date.getDate()}.${String(day.date.getMonth() + 1).padStart(2, "0")}`;
    // в шапке уже может стоять день недели, тогда справа только число
    text(head, day.shift < 2 ? `${DAYS[day.index].toLowerCase()}, ${date}` : date, Font.mediumSystemFont(12), MUTED);
  }

  if (family === "large") {
    // полоса дней: касание открывает приложение на этом дне
    widget.addSpacer(6);
    const strip = widget.addStack();
    strip.centerAlignContent();
    SHORT.forEach((label, index) => {
      if (index) strip.addSpacer(4);
      const pill = strip.addStack();
      pill.setPadding(3, 0, 3, 0);
      pill.size = new Size(44, 0);
      pill.centerAlignContent();
      pill.addSpacer();
      const chosen = day && day.index === index;
      if (chosen) tile(pill, true, 10);
      else if (DATA[index]) tile(pill, false, 10);
      text(pill, label, chosen ? Font.boldSystemFont(12) : Font.mediumSystemFont(12), DATA[index] ? INK : MUTED);
      pill.addSpacer();
      pill.url = link(`day=${index}`);
    });
  }
  if (family !== "small") {
    const line = statusLine();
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
  } else if (family === "small") {
    const [first, second] = upcoming.length ? upcoming : day.list;
    const card = widget.addStack();
    card.layoutVertically();
    card.setPadding(8, 10, 8, 10);
    tile(card, live(first));
    const bar = card.addStack();
    bar.size = new Size(28, 4);
    bar.backgroundColor = new Color(first[4]);
    bar.cornerRadius = 2;
    card.addSpacer(5);
    text(card, first[2], Font.semiboldSystemFont(16), INK, 2);
    text(card, `${live(first) ? "до " + first[1] : "в " + first[0]}${first[3] ? " · каб. " + first[3] : ""}`,
      Font.mediumSystemFont(12), MUTED);
    widget.addSpacer();
    if (live(first)) text(widget, `Ещё ${span(toMinutes(first[1]) - minute)}${second ? ` · потом ${second[2]}` : ""}`, Font.regularSystemFont(11), MUTED, 2);
    else if (day.shift === 0 && upcoming.length) text(widget, `Через ${span(toMinutes(first[0]) - minute)}${second ? ` · потом ${second[2]}` : ""}`, Font.regularSystemFont(11), MUTED, 2);
    else if (second) text(widget, `Потом: ${second[2]}`, Font.regularSystemFont(11), MUTED);
  } else {
    const limit = family === "medium" ? 3 : 7;
    // окно списка начинается с ближайшего урока, но не оставляет пустоту внизу
    const first = upcoming.length ? day.list.indexOf(upcoming[0]) : 0;
    const from = Math.max(0, Math.min(day.list.length - limit, first));
    day.list.slice(from, from + limit).forEach((lesson, offset) => {
      const [start, end, name, room, color] = lesson;
      const past = day.shift === 0 && toMinutes(end) <= minute;
      const row = widget.addStack();
      row.centerAlignContent();
      row.setPadding(4, 8, 4, 10);
      tile(row, live(lesson), 12);
      row.url = link(`day=${day.index}&lesson=${from + offset}`);
      const bar = row.addStack();
      bar.size = new Size(4, family === "medium" ? 24 : 26);
      bar.backgroundColor = new Color(color, past ? 0.35 : 1);
      bar.cornerRadius = 2;
      row.addSpacer(8);
      const time = row.addStack();
      time.layoutVertically();
      time.size = new Size(38, 0);
      text(time, start, Font.semiboldMonospacedSystemFont(11), past ? MUTED : INK);
      text(time, end, Font.regularMonospacedSystemFont(10), MUTED);
      row.addSpacer(8);
      text(row, name, live(lesson) ? Font.boldSystemFont(14) : Font.mediumSystemFont(14), past ? MUTED : INK);
      row.addSpacer();
      const note = live(lesson) ? `ещё ${span(toMinutes(end) - minute)}` : day.shift === 0 && !past && family === "large" ? `через ${span(toMinutes(start) - minute)}` : "";
      const tail = [room, note].filter(Boolean).join(" · ");
      if (tail) text(row, tail, Font.mediumSystemFont(12), MUTED);
      widget.addSpacer(3);
    });
    widget.addSpacer();
  }
}

// когда обновиться: у ближайшей границы урока (точное время выбирает iOS)
const edges = day && day.shift === 0 ? day.list.flatMap((l) => [toMinutes(l[0]), toMinutes(l[1])]).filter((m) => m > minute) : [];
const nextEdge = edges.length ? Math.min(...edges) : 24 * 60 + 1;
widget.refreshAfterDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, nextEdge);

if (config.runsInApp) {
  await showLesson();
  await widget.presentLarge();
}
Script.setWidget(widget);
Script.complete();
