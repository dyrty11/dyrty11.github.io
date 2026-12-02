import { ESPLoader, Transport } from "./esptool-js.js";
import { parsePartTable, parseOtaData, fmtBytes, parseSize, flashVendor, checkTable } from "./parts.js";

const $ = (id) => document.getElementById(id);
const root = $("root");
const logEl = $("log");

if (!("serial" in navigator)) root.classList.add("nosupport");

// Идентификатор чипа в заголовке образа (байты 12-13) -> имя
const CHIP_IDS = { 0: "ESP32", 2: "ESP32-S2", 5: "ESP32-C3", 9: "ESP32-S3", 12: "ESP32-C2", 13: "ESP32-C6", 16: "ESP32-H2", 18: "ESP32-P4", 20: "ESP32-C61", 23: "ESP32-C5" };
const KIND = { full: "полный образ", app: "приложение", boot: "загрузчик", parttable: "таблица разделов", other: "данные" };

let transport = null, loader = null, busy = false;
let chipName = "";            // например "ESP32-S3"
let bootOffset = 0;           // где у этого чипа лежит загрузчик
let files = [];               // { name, bytes, kind, chip, suggest, addrText, auto }
let eraseTouched = false;
let portRef = null;          // последний выбранный порт (нужен монитору после отключения от загрузчика)
let flashTotal = 0;           // размер flash в байтах, если удалось определить
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- запоминание настроек ----------
const SAVED = ["selBaud", "selSize", "monBaud", "monEol"], SAVED_CHK = ["chkEspOnly", "chkMonAfter", "chkTs", "chkScroll"];
function loadPrefs() {
  try {
    const v = JSON.parse(localStorage.getItem("flasherPrefs") || "{}");
    for (const id of SAVED) if (v[id] != null && [...$(id).options].some((o) => o.value === v[id])) $(id).value = v[id];
    for (const id of SAVED_CHK) if (typeof v[id] === "boolean") $(id).checked = v[id];
  } catch (_) {}
}
function savePrefs() {
  try {
    const v = {};
    for (const id of SAVED) v[id] = $(id).value;
    for (const id of SAVED_CHK) v[id] = $(id).checked;
    localStorage.setItem("flasherPrefs", JSON.stringify(v));
  } catch (_) {}
}
loadPrefs();
[...SAVED, ...SAVED_CHK].forEach((id) => $(id).addEventListener("change", savePrefs));

function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type: type || "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
async function copyText(t, btn) {
  try { await navigator.clipboard.writeText(t); if (btn) { const o = btn.textContent; btn.textContent = "Скопировано"; setTimeout(() => { btn.textContent = o; }, 1200); } }
  catch (_) { if (btn) { btn.textContent = "Не удалось"; } }
}

// ---------- журнал и статус ----------
function showLog() { logEl.hidden = false; $("logTools").hidden = false; }
function log(s) { showLog(); logEl.textContent += s + "\n"; logEl.scrollTop = logEl.scrollHeight; }
function logPart(s) { showLog(); logEl.textContent += s; logEl.scrollTop = logEl.scrollHeight; }
const terminal = { clean() { logEl.textContent = ""; }, writeLine(d) { log(d); }, write(d) { logPart(d); } };
function setStatus(t) { $("status").textContent = t; }
function setBar(frac, indeterminate) {
  $("bar").classList.toggle("busy", !!indeterminate);
  $("barFill").style.width = indeterminate ? "" : Math.round(Math.max(0, Math.min(1, frac)) * 100) + "%";
}
function note(el, cls, html) { el.innerHTML = html ? `<div class="note ${cls}">${html}</div>` : ""; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmtSize(n) { return n >= 1048576 ? (n / 1048576).toFixed(2) + " МБ" : (n / 1024).toFixed(1) + " КБ"; }
function hex(n) { return "0x" + n.toString(16).toUpperCase(); }
function errText(e) { return e && e.message ? e.message : String(e); }
function el(tag, cls, text) { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; }

function setConn(state, text) {
  const p = $("pillConn");
  p.className = "pill" + (state === "ok" ? " ok" : state === "bad" ? " bad" : "");
  $("pillText").textContent = text;
}

function family(name) { const m = /ESP32(-[A-Z0-9]+)?/i.exec(name || ""); return m ? m[0].toUpperCase() : ""; }

// ---------- разбор файла ----------
function classify(b) {
  const r = { kind: "other", chip: null, suggest: null };
  if (b.length >= 2 && b[0] === 0xAA && b[1] === 0x50) { r.kind = "parttable"; r.suggest = 0x8000; return r; }
  if (b.length < 32 || b[0] !== 0xE9) return r;
  r.chip = CHIP_IDS[b[12] | (b[13] << 8)] || null;
  if (b.length > 0x8002 && b[0x8000] === 0xAA && b[0x8001] === 0x50) { r.kind = "full"; r.suggest = 0x0; return r; }
  if (b.length > 0x7002 && b[0x7000] === 0xAA && b[0x7001] === 0x50) { r.kind = "full"; r.suggest = 0x1000; return r; }
  if (b.length < 0x10000) { r.kind = "boot"; r.suggest = bootOffset; return r; }
  r.kind = "app"; r.suggest = 0x10000;
  return r;
}

function parseAddr(t) {
  t = String(t).trim();
  if (!/^(0x)?[0-9a-fA-F]+$/.test(t)) return NaN;
  return parseInt(t.replace(/^0x/i, ""), 16);
}

function bootable() {
  if (files.some((f) => f.kind === "full")) return true;
  return files.some((f) => f.kind === "boot") && files.some((f) => f.kind === "parttable");
}

// ---------- проверка и состояние кнопок ----------
function refresh() {
  let block = false;
  const globalMsgs = [];
  const ranges = [];

  for (const f of files) {
    let msg = "", cls = "";
    const a = parseAddr(f.addrText);
    if (Number.isNaN(a)) { msg = f.addrText.trim() ? "Адрес указан неверно. Пример: 0x10000." : "Укажите адрес, по которому записать файл. Пример: 0x10000."; cls = "bad"; block = true; }
    else {
      ranges.push({ f, a, end: a + f.bytes.length });
      if (loader && f.chip && family(f.chip) !== family(chipName)) { msg = `Файл для ${f.chip}, а подключён ${chipName}. Запись отключена.`; cls = "bad"; block = true; }
      else if (f.kind === "full" && a !== f.suggest) { msg = `Полный образ этого файла нужно писать с ${hex(f.suggest)}.`; cls = "bad"; block = true; }
      else if (f.kind === "other") { msg = "Не похоже на образ ESP. Подойдёт для данных (например, файловой системы) по известному адресу."; cls = "warn"; }
      else if (f.kind === "app" && a === 0) { msg = "Приложение по адресу 0x0 затрёт загрузчик. Обычно приложение пишут с 0x10000."; cls = "warn"; }
    }
    if (f.msgEl) { f.msgEl.textContent = msg; f.msgEl.className = "rowmsg" + (cls ? " " + cls : ""); }
  }

  ranges.sort((x, y) => x.a - y.a);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].a < ranges[i - 1].end) { globalMsgs.push({ cls: "bad", t: `Файлы «${esc(ranges[i - 1].f.name)}» и «${esc(ranges[i].f.name)}» пересекаются по адресам.` }); block = true; break; }
  }
  const erase = $("chkErase").checked;
  if (files.length && erase && !bootable()) { globalMsgs.push({ cls: "bad", t: "После полного стирания плата не запустится без загрузчика и таблицы разделов. Возьмите полный образ или добавьте оба файла, либо снимите галочку стирания." }); block = true; }
  else if (files.length && bootable()) { globalMsgs.push({ cls: "ok", t: "Есть всё нужное для запуска: загрузчик, таблица разделов и программа." }); }
  const noteEl = $("fileNote");
  noteEl.innerHTML = globalMsgs.map((m) => `<div class="note ${m.cls}">${m.t}</div>`).join("");

  $("btnFlash").disabled = busy || !loader || !files.length || block;
  $("btnErase").disabled = busy || !loader;
  $("btnBackup").disabled = busy || !loader;
  $("btnBoot").disabled = busy || !loader;
  for (const id of ["btnInfo", "btnParts", "btnReset", "btnRead", "btnMd5"]) $(id).disabled = busy || !loader;
  $("btnMon").disabled = busy;
  $("btnConnect").disabled = busy || !!loader;
  $("btnDisconnect").hidden = !loader;
  $("btnDisconnect").disabled = busy;
}

// ---------- список файлов ----------
function renderFiles() {
  const box = $("files");
  box.textContent = "";
  $("fileinfo").textContent = files.length ? `Файлов: ${files.length}, всего ${fmtSize(files.reduce((s, f) => s + f.bytes.length, 0))}.` : "Файлы не выбраны.";
  for (const f of files) {
    const row = el("div", "frow");
    const info = el("div", "finfo");
    info.append(el("b", "fname", f.name), el("span", "fmeta", `${fmtSize(f.bytes.length)} · ${KIND[f.kind]}${f.chip ? " · " + f.chip : ""}`));
    const addr = el("input", "faddr");
    addr.type = "text"; addr.value = f.addrText; addr.setAttribute("list", "addrs"); addr.spellcheck = false; addr.autocomplete = "off";
    addr.setAttribute("aria-label", "Адрес для " + f.name);
    addr.addEventListener("input", () => { f.addrText = addr.value; f.auto = false; refresh(); });
    const rem = el("button", "b frem", "Убрать");
    rem.type = "button";
    rem.addEventListener("click", () => { files = files.filter((x) => x !== f); afterFilesChange(); });
    const msg = el("div", "rowmsg");
    f.msgEl = msg;
    row.append(info, addr, rem, msg);
    box.append(row);
  }
}

function afterFilesChange() {
  if (!eraseTouched) $("chkErase").checked = bootable();
  renderFiles();
  refresh();
}

function applySuggestions() {   // после подключения известно, где у чипа загрузчик
  for (const f of files) if (f.auto && f.kind === "boot") f.addrText = hex(bootOffset);
}

const drop = $("drop"), fileInput = $("file");
drop.addEventListener("click", () => fileInput.click());
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) addFiles(Array.from(e.dataTransfer.files)); });
fileInput.addEventListener("change", () => { const picked = Array.from(fileInput.files); fileInput.value = ""; if (picked.length) addFiles(picked); });
$("chkErase").addEventListener("input", () => { eraseTouched = true; refresh(); });

async function addFiles(list) {
  const skipped = [];
  for (const f of list) {
    if (f.size === 0 || f.size > 32 * 1024 * 1024) { skipped.push(f.name); continue; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const c = classify(bytes);
    files.push({ name: f.name, bytes, kind: c.kind, chip: c.chip, suggest: c.suggest, addrText: c.suggest == null ? "" : hex(c.suggest), auto: true });
  }
  afterFilesChange();
  if (skipped.length) $("fileinfo").textContent += ` Пропущены (пустые или больше 32 МБ): ${skipped.join(", ")}.`;
}

// ---------- подключение ----------
async function connect() {
  if (loader || busy) return;
  await monStop();
  busy = true; refresh();
  setStatus("Выберите порт в окне браузера…");
  setConn("", "Подключение…");
  let port;
  try {
    const opts = $("chkEspOnly").checked ? { filters: [{ usbVendorId: 0x303a }] } : {};
    port = await navigator.serial.requestPort(opts);
    portRef = port;
  } catch (e) {
    busy = false; setConn("", "Не подключено");
    setStatus(e && e.name === "NotFoundError" ? "Порт не выбран. Если нужного устройства нет в списке, снимите галочку «только Espressif» или включите режим загрузки." : "Не удалось открыть выбор порта: " + errText(e));
    refresh();
    return;
  }
  try {
    setStatus("Подключаюсь… Это занимает несколько секунд.");
    transport = new Transport(port, false);
    if (transport.setDeviceLostCallback) transport.setDeviceLostCallback(onLost);
    loader = new ESPLoader({ transport, baudrate: Number($("selBaud").value), romBaudrate: 115200, terminal });
    const desc = await loader.main();
    chipName = (loader.chip && loader.chip.CHIP_NAME) || family(desc) || desc;
    bootOffset = loader.chip && typeof loader.chip.BOOTLOADER_FLASH_OFFSET === "number" ? loader.chip.BOOTLOADER_FLASH_OFFSET : 0;
    log("Чип: " + desc);
    let flash = "";
    try { const sz = await loader.detectFlashSize(); if (sz) { flash = " · flash " + sz; log("Flash: " + sz); } } catch (_) {}
    setConn("ok", chipName + flash);
    setStatus("Подключено. Добавьте файлы и нажмите «Прошить» или сохраните копию памяти.");
    note($("connHint"), "ok", `Устройство на связи: ${esc(chipName)}. Загрузчик у этого чипа по адресу ${hex(bootOffset)}.`);
    applySuggestions();
    renderFiles();
    flashTotal = flashBytes(await safe(() => loader.detectFlashSize()));
    await readInfo(true);
  } catch (e) {
    log("Ошибка подключения: " + errText(e));
    await dropConn();
    setConn("bad", "Не удалось подключиться");
    setStatus("Не получилось подключиться.");
    note($("connHint"), "bad", "Включите режим загрузки (подсказка ниже), закройте другие программы, которые держат порт, и попробуйте снова.");
  }
  busy = false; refresh();
}

async function safe(fn) { try { return await fn(); } catch (_) { return undefined; } }

function onLost() {
  loader = null; transport = null;
  setConn("bad", "Устройство отключилось");
  if (!busy) setStatus("Связь потеряна. Подключите заново.");
  refresh();
}

async function dropConn() {
  try { if (transport) await transport.disconnect(); } catch (_) {}
  transport = null; loader = null; chipName = "";
}

$("btnConnect").addEventListener("click", connect);
$("btnDisconnect").addEventListener("click", async () => {
  await dropConn();
  setConn("", "Не подключено"); setStatus("Отключено.");
  note($("connHint"), "", ""); refresh();
});

// ---------- стирание ----------
async function doErase() {
  setStatus("Стираю всю память. Это от 10 секунд до минуты, не отключайте кабель…");
  setBar(0, true);
  log("Стирание flash…");
  await loader.eraseFlash();
  log("Готово: память стёрта.");
  setBar(0, false);
}

$("btnErase").addEventListener("click", async () => {
  if (!loader || busy) return;
  if (!confirm("Стереть всю память платы? Пропадут все программы и данные.")) return;
  busy = true; refresh(); note($("doneNote"), "", "");
  try {
    await doErase();
    setStatus("Память стёрта.");
    note($("doneNote"), "ok", "Память стёрта. Без прошивки плата не запустится: добавьте файлы и нажмите «Прошить».");
    $("chkErase").checked = false; eraseTouched = true;
  } catch (e) {
    setBar(0, false);
    log("Ошибка: " + errText(e));
    setStatus("Не удалось стереть память.");
    note($("doneNote"), "bad", "Не удалось стереть: " + esc(errText(e)));
  }
  busy = false; refresh();
});

// ---------- сброс выбора запуска (otadata) ----------
$("btnBoot").addEventListener("click", async () => {
  if (!loader || busy) return;
  if (!confirm("Сбросить выбор запуска? Плата снова начнёт с основной программы (у Cardputer Kit это Kit). Остальное в памяти не тронется. Подходит для плат с таблицей разделов Kit и других плат с обычной схемой ESP-IDF.")) return;
  busy = true; refresh(); note($("doneNote"), "", "");
  try {
    setStatus("Сбрасываю выбор запуска…");
    setBar(0, true);
    log("Запись 0xFF в 0xE000…0xFFFF (otadata)");
    await loader.writeFlash({
      fileArray: [{ data: new Uint8Array(0x2000).fill(0xff), address: 0xe000 }],
      flashSize: "keep", flashMode: "keep", flashFreq: "keep",
      eraseAll: false, compress: true, reportProgress: () => {},
    });
    setBar(1, false);
    log("Готово.");
    try { await loader.after("hard_reset"); } catch (e) { log("Перезагрузка: " + errText(e)); }
    await dropConn();
    setConn("", "Не подключено");
    setStatus("Готово.");
    note($("doneNote"), "ok", "<b>Выбор запуска сброшен.</b> Выключите и включите плату: она загрузит основную программу.");
  } catch (e) {
    setBar(0, false);
    log("Ошибка: " + errText(e));
    setStatus("Не удалось сбросить.");
    note($("doneNote"), "bad", "Не удалось: " + esc(errText(e)));
  }
  busy = false; refresh();
});

// ---------- копия памяти ----------
function flashBytes(sz) {
  const m = /^(\d+)\s*(MB|KB)$/i.exec(sz || "");
  if (!m) return 0;
  return Number(m[1]) * (m[2].toUpperCase() === "MB" ? 1048576 : 1024);
}

$("btnBackup").addEventListener("click", async () => {
  if (!loader || busy) return;
  busy = true; refresh(); note($("doneNote"), "", "");
  try {
    const sz = await loader.detectFlashSize();
    const total = flashBytes(sz);
    if (!total) throw new Error("Не удалось определить размер flash");
    if (!confirm(`Прочитать весь flash (${sz}) и сохранить в файл? Это займёт от нескольких секунд до нескольких минут. В копии будут и сохранённые пароли Wi‑Fi, не публикуйте её.`)) { busy = false; refresh(); return; }
    logEl.textContent = "";
    log(`Чтение ${sz}…`);
    setStatus("Читаю flash… 0%");
    setBar(0, false);
    const data = await loader.readFlash(0, total, (pkt, got, all) => {
      setBar(got / all, false);
      setStatus(`Читаю flash… ${Math.round((got / all) * 100)}%`);
    });
    setBar(1, false);
    const name = `flash-backup-${(chipName || "esp").toLowerCase()}-${sz}.bin`;
    download(name, data);
    log("Сохранено: " + name);
    setStatus("Копия сохранена.");
    note($("doneNote"), "ok", `<b>Копия сохранена</b> как ${esc(name)}. Вернуть её на плату можно как один файл по адресу 0x0.`);
  } catch (e) {
    setBar(0, false);
    log("Ошибка: " + errText(e));
    setStatus("Не удалось сохранить копию.");
    note($("doneNote"), "bad", "Не удалось прочитать flash: " + esc(errText(e)) + "<br>Попробуйте скорость 115200 в «Дополнительно».");
  }
  busy = false; refresh();
});

// ---------- прошивка ----------
$("btnFlash").addEventListener("click", async () => {
  if (!loader || busy || !files.length) return;
  const list = files.map((f) => ({ f, a: parseAddr(f.addrText) }));
  if (list.some((x) => Number.isNaN(x.a))) return;
  const erase = $("chkErase").checked;
  const names = list.map((x) => `${x.f.name} → ${hex(x.a)}`).join("\n");
  if (!confirm((erase ? "Стереть всю память и записать:\n" : "Записать:\n") + names + "\n\nПродолжить?")) return;

  busy = true; refresh(); note($("doneNote"), "", "");
  logEl.textContent = "";
  try {
    if (erase) await doErase();
    setStatus("Записываю…");
    setBar(0, false);
    const sizes = list.map((x) => x.f.bytes.length);
    const sum = sizes.reduce((s, n) => s + n, 0);
    log(`Запись ${list.length} ф., ${fmtSize(sum)}…`);
    await loader.writeFlash({
      fileArray: list.map((x) => ({ data: x.f.bytes, address: x.a })),
      flashSize: $("selSize").value,
      flashMode: "keep",
      flashFreq: "keep",
      eraseAll: false,
      compress: true,
      reportProgress: (i, written, total) => {
        let done = 0;
        for (let k = 0; k < i; k++) done += sizes[k];
        done += sizes[i] * (total ? written / total : 0);
        setBar(done / sum, false);
        setStatus(`Записываю… ${Math.round((done / sum) * 100)}%`);
      },
    });
    setBar(1, false);
    log("Запись завершена.");
    setStatus("Перезагружаю плату…");
    try { await loader.after("hard_reset"); } catch (e) { log("Перезагрузка: " + errText(e)); }
    await dropConn();
    setConn("", "Не подключено");
    setStatus("Готово.");
    note($("doneNote"), "ok", "<b>Прошито.</b> Если плата не стартует, проверьте адреса файлов.");
    if ($("chkMonAfter").checked) { busy = false; refresh(); await autoMonitor(); busy = true; }
  } catch (e) {
    setBar(0, false);
    const m = errText(e);
    log("Ошибка: " + m);
    setStatus("Не удалось прошить.");
    note($("doneNote"), "bad", "Не удалось прошить: " + esc(m) + "<br>Попробуйте скорость 115200 в «Дополнительно», другой кабель или режим загрузки. Журнал выше можно скопировать и отправить автору.");
  }
  busy = false; refresh();
});

// ---------- данные платы ----------
function infoRow(dl, k, v) { dl.append(el("dt", "", k), el("dd", "", v)); }

async function readInfo(inner) {
  if (!loader || (busy && !inner)) return;
  if (!inner) { busy = true; refresh(); }
  const dl = $("infoBox");
  dl.textContent = "";
  const c = loader.chip;
  const rows = [];
  const add = (k, v) => { if (v != null && v !== "") rows.push([k, String(v)]); };
  try {
    add("Чип", await safe(() => c.getChipDescription(loader)) || chipName);
    const feat = await safe(() => c.getChipFeatures(loader));
    if (feat && feat.length) add("Возможности", feat.join(", "));
    const xt = await safe(() => c.getCrystalFreq(loader));
    if (xt) add("Кварц", Math.round(xt) + " МГц");
    add("MAC", await safe(() => c.readMac(loader)));
    const fid = await safe(() => loader.flashId());
    if (flashTotal) add("Flash", fmtBytes(flashTotal));
    if (fid != null) add("Производитель flash", flashVendor(fid));
    add("Загрузчик по адресу", hex(bootOffset));
    add("Скорость обмена", Number($("selBaud").value) + " бод");
  } catch (e) { log("Данные платы: " + errText(e)); }
  for (const [k, v] of rows) infoRow(dl, k, v);
  dl.hidden = !rows.length;
  if (rows.length) log("Данные платы:\n" + rows.map(([k, v]) => `  ${k}: ${v}`).join("\n"));
  if (!inner) { busy = false; refresh(); }
}
$("btnInfo").addEventListener("click", () => readInfo(false));

// ---------- карта разделов ----------
async function showPartitions() {
  if (!loader || busy) return;
  busy = true; refresh();
  const box = $("partBox");
  try {
    setStatus("Читаю таблицу разделов…");
    const tbl = await loader.readFlash(0x8000, 0xC00);
    const t = parsePartTable(tbl);
    box.textContent = "";
    if (!t.ok) {
      box.append(el("div", "note bad", t.error || "Таблица разделов не найдена. Плата не прошита или память стёрта."));
      box.hidden = false;
      setStatus("Таблица не найдена.");
      busy = false; refresh();
      return;
    }
    const total = flashTotal || Math.max(...t.entries.map((e) => e.offset + e.size));
    // полоса: начало flash (загрузчик, таблица), разделы, пустые промежутки
    const bar = el("div", "pbar");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", "Карта flash: " + t.entries.map((e) => `${e.name} ${fmtBytes(e.size)}`).join(", "));
    let pos = 0;
    const seg = (cls, size, title) => { const i = el("i", cls); i.style.flex = String(Math.max(size, total / 400)) + " 0 0"; i.title = title; bar.append(i); };
    for (const e of t.entries.slice().sort((a, b) => a.offset - b.offset)) {
      if (e.offset > pos) seg("free", e.offset - pos, "свободно " + fmtBytes(e.offset - pos));
      seg(e.kind, e.size, `${e.name}: ${e.subName}, ${hex(e.offset)}, ${fmtBytes(e.size)}`);
      pos = Math.max(pos, e.offset + e.size);
    }
    if (pos < total) seg("free", total - pos, "свободно " + fmtBytes(total - pos));
    box.append(bar);
    const wrap = el("div", "pwrap");
    const tab = el("table", "ptab");
    const head = el("tr");
    ["Раздел", "Тип", "Адрес", "Размер"].forEach((h) => head.append(el("th", "", h)));
    tab.append(head);
    for (const e of t.entries) {
      const r = el("tr");
      const n = el("td");
      n.append(el("span", "sw " + e.kind), document.createTextNode(e.name || "(без имени)"));
      r.append(n, el("td", "", e.kind + " / " + e.subName), el("td", "", hex(e.offset)), el("td", "", fmtBytes(e.size)));
      tab.append(r);
    }
    wrap.append(tab);
    box.append(wrap);
    for (const w of checkTable(t.entries, flashTotal)) box.append(el("div", "note warn", w));
    // выбор запуска (otadata), если он есть в таблице
    const od = t.entries.find((e) => e.kind === "data" && e.subName === "ota");
    if (od) {
      const raw = await safe(() => loader.readFlash(od.offset, Math.min(od.size, 0x2000)));
      if (raw) {
        const o = parseOtaData(raw);
        const txt = o.map((x, i) => (x ? (x.empty ? `сектор ${i}: пусто` : `сектор ${i}: seq ${x.seq}, ${x.state}`) : `сектор ${i}: не прочитан`)).join("; ");
        const otas = t.entries.filter((e) => e.kind === "app" && /^ota_/.test(e.subName)).length;
        box.append(el("div", "note", `Выбор запуска (otadata): ${txt}.` + (o.every((x) => !x || x.empty) ? ` Пусто: плата грузит основную программу${otas ? " (factory или test)" : ""}.` : "")));
      }
    }
    box.hidden = false;
    log("Разделов: " + t.entries.length);
    setStatus("Готово.");
  } catch (e) {
    log("Ошибка чтения таблицы: " + errText(e));
    setStatus("Не удалось прочитать таблицу разделов.");
    box.textContent = ""; box.append(el("div", "note bad", "Не удалось прочитать таблицу: " + errText(e))); box.hidden = false;
  }
  busy = false; refresh();
}
$("btnParts").addEventListener("click", showPartitions);

// ---------- перезапуск платы ----------
$("btnReset").addEventListener("click", async () => {
  if (!loader || busy) return;
  busy = true; refresh();
  try { setStatus("Перезапускаю…"); await loader.after("hard_reset"); log("Плата перезапущена."); } catch (e) { log("Перезапуск: " + errText(e)); }
  await dropConn();
  setConn("", "Не подключено");
  setStatus("Плата перезапущена. Откройте монитор, чтобы увидеть её вывод.");
  busy = false; refresh();
});

// ---------- чтение области flash ----------
function readArgs() {
  const a = parseAddr($("rdAddr").value), n = parseSize($("rdSize").value);
  const out = $("rdNote");
  if (Number.isNaN(a) || Number.isNaN(n) || n <= 0) { note(out, "bad", "Укажите адрес (0x10000) и размер (0x100000, 64KB, 1MB)."); return null; }
  if (flashTotal && a + n > flashTotal) { note(out, "bad", `Область выходит за пределы flash (${fmtBytes(flashTotal)}).`); return null; }
  if (n > 64 * 1048576) { note(out, "bad", "Слишком большая область: не больше 64 МБ."); return null; }
  note(out, "", "");
  return { a, n };
}

$("btnRead").addEventListener("click", async () => {
  if (!loader || busy) return;
  const r = readArgs(); if (!r) return;
  busy = true; refresh();
  try {
    logEl.textContent = "";
    log(`Чтение ${fmtBytes(r.n)} с ${hex(r.a)}…`);
    setBar(0, false);
    const data = await loader.readFlash(r.a, r.n, (pkt, got, all) => { setBar(got / all, false); setStatus(`Читаю… ${Math.round((got / all) * 100)}%`); });
    setBar(1, false);
    const name = `flash-${hex(r.a).toLowerCase()}-${hex(r.n).toLowerCase()}.bin`;
    download(name, data);
    log("Сохранено: " + name);
    setStatus("Область сохранена.");
    note($("rdNote"), "ok", `Сохранено: ${esc(name)} (${fmtBytes(r.n)}).`);
  } catch (e) {
    setBar(0, false); log("Ошибка: " + errText(e));
    setStatus("Не удалось прочитать область.");
    note($("rdNote"), "bad", "Не удалось прочитать: " + esc(errText(e)));
  }
  busy = false; refresh();
});

$("btnMd5").addEventListener("click", async () => {
  if (!loader || busy) return;
  const r = readArgs(); if (!r) return;
  busy = true; refresh();
  try {
    setStatus("Считаю MD5 на плате…"); setBar(0, true);
    const h = await loader.flashMd5sum(r.a, r.n);
    setBar(0, false);
    log(`MD5 ${hex(r.a)} + ${fmtBytes(r.n)}: ${h}`);
    note($("rdNote"), "ok", `MD5 области ${hex(r.a)}, ${fmtBytes(r.n)}: <b>${esc(h)}</b>`);
    setStatus("Готово.");
  } catch (e) {
    setBar(0, false); log("Ошибка MD5: " + errText(e));
    note($("rdNote"), "bad", "Не удалось посчитать MD5: " + esc(errText(e)));
    setStatus("Не удалось посчитать MD5.");
  }
  busy = false; refresh();
});

// ---------- журнал ----------
$("btnLogCopy").addEventListener("click", (e) => copyText(logEl.textContent, e.currentTarget));
$("btnLogSave").addEventListener("click", () => download("flasher-log.txt", logEl.textContent, "text/plain"));

// ---------- монитор порта ----------
const monEl = $("mon");
let mon = null;                 // { port, reader, stop, done }
let monText = "";
let monLineStart = true;
const EOL = { lf: "\n", crlf: "\r\n", cr: "\r", none: "" };

function monSetUi(on) {
  $("btnMon").textContent = on ? "Закрыть монитор" : "Открыть монитор";
  $("btnMon").classList.toggle("primary", !on);
  $("btnMonRst").disabled = !on;
  $("monIn").disabled = !on;
  $("btnSend").disabled = !on;
  $("monBaud").disabled = on;
}

function monAppend(chunk) {
  chunk = chunk.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r\n?/g, "\n");
  if (!chunk) return;
  let out = "";
  const parts = chunk.split("\n");
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (seg.length && monLineStart && $("chkTs").checked) { const d = new Date(); out += `[${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, "0")}] `; }
    if (seg.length) monLineStart = false;
    out += seg;
    if (i < parts.length - 1) { out += "\n"; monLineStart = true; }
  }
  monText += out;
  if (monText.length > 300000) monText = monText.slice(-200000);
  monEl.textContent = monText;
  if ($("chkScroll").checked) monEl.scrollTop = monEl.scrollHeight;
}

async function monOpen(port) {
  await port.open({ baudRate: Number($("monBaud").value), bufferSize: 16384 });
  const m = { port, reader: port.readable.getReader(), stop: false, done: null };
  mon = m;
  if (!monText) monEl.textContent = "";
  monSetUi(true);
  const dec = new TextDecoder();
  m.done = (async () => {
    try {
      while (!m.stop) {
        const { value, done } = await m.reader.read();
        if (done) break;
        if (value) monAppend(dec.decode(value, { stream: true }));
      }
    } catch (e) {
      if (!m.stop) monAppend("\n[Связь потеряна: " + errText(e) + "]\n");
    } finally {
      try { m.reader.releaseLock(); } catch (_) {}
      if (mon === m && !m.stop) { try { await port.close(); } catch (_) {} mon = null; monSetUi(false); }
    }
  })();
}

async function monStop() {
  if (!mon) return;
  const m = mon;
  m.stop = true;
  try { await m.reader.cancel(); } catch (_) {}
  try { await m.done; } catch (_) {}
  try { await m.port.close(); } catch (_) {}
  mon = null;
  monSetUi(false);
}

async function monStart() {
  if (mon || busy) return;
  try {
    if (loader) { await dropConn(); setConn("", "Не подключено"); refresh(); }
    if (!portRef) {
      const opts = $("chkEspOnly").checked ? { filters: [{ usbVendorId: 0x303a }] } : {};
      portRef = await navigator.serial.requestPort(opts);
    }
    await monOpen(portRef);
    setStatus("Монитор открыт. Скорость " + $("monBaud").value + ".");
  } catch (e) {
    if (e && e.name === "NotFoundError") return;
    monAppend("\n[Не удалось открыть порт: " + errText(e) + "]\n");
    if (e && (e.name === "InvalidStateError" || /lost|failed to open/i.test(errText(e)))) portRef = null;
  }
}

// После прошивки плата перезагружается: порт может исчезнуть и появиться снова
async function autoMonitor() {
  setStatus("Открываю монитор…");
  for (let i = 0; i < 5 && !mon; i++) {
    await sleep(i ? 700 : 1200);
    const ports = (navigator.serial.getPorts ? await safe(() => navigator.serial.getPorts()) : null) || [];
    const cand = portRef && ports.includes(portRef) ? [portRef, ...ports.filter((p) => p !== portRef)] : ports;
    for (const p of cand) {
      try { await monOpen(p); portRef = p; break; } catch (_) {}
    }
  }
  if (mon) setStatus("Готово. Монитор открыт, плата перезапущена.");
  else { monAppend("[Порт после перезагрузки не найден. Нажмите «Открыть монитор».]\n"); setStatus("Готово. Монитор откройте вручную."); }
}

$("btnMon").addEventListener("click", () => (mon ? monStop() : monStart()));
$("btnMonRst").addEventListener("click", async () => {
  if (!mon) return;
  try {
    await mon.port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await sleep(120);
    await mon.port.setSignals({ dataTerminalReady: false, requestToSend: false });
    monAppend("\n[Сброс по RTS]\n");
  } catch (e) { monAppend("\n[Сброс не удался: " + errText(e) + "]\n"); }
});
async function monSend() {
  if (!mon) return;
  const inp = $("monIn");
  const text = inp.value + (EOL[$("monEol").value] || "");
  if (!inp.value && !text) return;
  try {
    const w = mon.port.writable.getWriter();
    try { await w.write(new TextEncoder().encode(text)); } finally { w.releaseLock(); }
    monAppend("> " + inp.value + "\n");
    inp.value = "";
  } catch (e) { monAppend("\n[Не отправлено: " + errText(e) + "]\n"); }
}
$("btnSend").addEventListener("click", monSend);
$("monIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); monSend(); } });
$("btnMonClear").addEventListener("click", () => { monText = ""; monEl.textContent = ""; monLineStart = true; });
$("btnMonCopy").addEventListener("click", (e) => copyText(monText, e.currentTarget));
$("btnMonSave").addEventListener("click", () => download("serial-log.txt", monText, "text/plain"));
if ("serial" in navigator) navigator.serial.addEventListener("disconnect", (e) => { if (mon && e.target === mon.port) { monAppend("\n[Устройство отключено]\n"); } });
window.addEventListener("beforeunload", () => { if (mon) { try { mon.reader.cancel(); } catch (_) {} } });

refresh();
