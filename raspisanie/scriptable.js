// Variables used by Scriptable.
// icon-color: deep-purple; icon-glyph: calendar-alt;

// Виджет расписания. Создан на https://dyrty11.github.io/raspisanie.html
// Изменилось расписание: скопируйте код на сайте заново и замените этот.
const DATA = __DATA__;

// Версия кода виджета. Сайт сообщает, если вышла новая (файл raspisanie/version.json).
const VERSION = 2;
const SITE = "https://dyrty11.github.io/raspisanie.html";
const ACCENT = new Color("#f59e0b");

const DAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const family = config.widgetFamily || "large";
const now = new Date();
const minute = now.getHours() * 60 + now.getMinutes();
const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

const INK = Color.dynamic(new Color("#15121f"), new Color("#f4f2fb"));
const MUTED = Color.dynamic(new Color("#77718a"), new Color("#9c95b3"));
const PAPER = Color.dynamic(new Color("#ffffff"), new Color("#14111f"));

// сегодня, если уроки ещё идут, иначе ближайший учебный день
function pickDay() {
  for (let shift = 0; shift < 8; shift++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift);
    const list = DATA[(date.getDay() + 6) % 7] || [];
    if (list.length && (shift > 0 || toMinutes(list[list.length - 1][1]) > minute)) return { date, list, shift };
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

const day = pickDay();
const widget = new ListWidget();
const title = !day ? "Расписание" : day.shift === 0 ? "Сегодня" : day.shift === 1 ? "Завтра" : DAYS[(day.date.getDay() + 6) % 7];
const live = (l) => day.shift === 0 && toMinutes(l[0]) <= minute && minute < toMinutes(l[1]);
const upcoming = day ? day.list.filter((l) => day.shift > 0 || toMinutes(l[1]) > minute) : [];

if (family.startsWith("accessory")) {
  // экран блокировки
  const next = upcoming[0];
  text(widget, next ? `${next[0]} ${next[2]}` : "Уроков нет", Font.semiboldSystemFont(13), Color.white(), 2);
  if (next) text(widget, next[3] ? `кабинет ${next[3]}` : title, Font.regularSystemFont(12), Color.white());
} else {
  widget.backgroundColor = PAPER;
  widget.setPadding(14, 14, 12, 14);
  const head = widget.addStack();
  head.centerAlignContent();
  text(head, title, Font.boldSystemFont(family === "small" ? 14 : 17), INK);
  head.addSpacer();
  if (hasUpdate && family !== "small") {
    text(head, "⬆︎ есть обновление", Font.mediumSystemFont(12), ACCENT);
  } else if (day && family !== "small") {
    const date = `${day.date.getDate()}.${String(day.date.getMonth() + 1).padStart(2, "0")}`;
    // в шапке уже может стоять день недели, тогда справа только число
    text(head, day.shift < 2 ? `${DAYS[(day.date.getDay() + 6) % 7].toLowerCase()}, ${date}` : date, Font.mediumSystemFont(12), MUTED);
  }
  widget.addSpacer(8);

  if (!day) {
    text(widget, "Уроков нет", Font.mediumSystemFont(15), MUTED);
  } else if (family === "small") {
    const [first, second] = upcoming;
    const bar = widget.addStack();
    bar.size = new Size(28, 4);
    bar.backgroundColor = new Color(first[4]);
    bar.cornerRadius = 2;
    widget.addSpacer(6);
    text(widget, first[2], Font.semiboldSystemFont(16), INK, 2);
    text(widget, `${live(first) ? "до " + first[1] : "в " + first[0]}${first[3] ? " · каб. " + first[3] : ""}`,
      Font.mediumSystemFont(12), MUTED);
    widget.addSpacer();
    if (second) text(widget, `Потом: ${second[2]}`, Font.regularSystemFont(11), MUTED);
  } else {
    const limit = family === "medium" ? 3 : 8;
    // окно списка начинается с ближайшего урока, но не оставляет пустоту внизу
    const from = Math.max(0, Math.min(day.list.length - limit, day.list.indexOf(upcoming[0])));
    for (const lesson of day.list.slice(from, from + limit)) {
      const [start, end, name, room, color] = lesson;
      const past = day.shift === 0 && toMinutes(end) <= minute;
      const row = widget.addStack();
      row.centerAlignContent();
      row.setPadding(3, 6, 3, 8);
      row.cornerRadius = 9;
      if (live(lesson)) row.backgroundColor = new Color(color, 0.18);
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
      if (room) text(row, room, Font.mediumSystemFont(12), MUTED);
      widget.addSpacer(2);
    }
    widget.addSpacer();
  }
}

// когда обновиться: у ближайшей границы урока (точное время выбирает iOS)
const edges = day && day.shift === 0 ? day.list.flatMap((l) => [toMinutes(l[0]), toMinutes(l[1])]).filter((m) => m > minute) : [];
const nextEdge = edges.length ? Math.min(...edges) : 24 * 60 + 1;
widget.refreshAfterDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, nextEdge);

if (config.runsInApp) await widget.presentLarge();
Script.setWidget(widget);
Script.complete();
