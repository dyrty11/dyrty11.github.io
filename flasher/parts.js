// Чистые функции без доступа к порту: разбор таблицы разделов, размеры, производители flash.

const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

const APP_SUB = { 0x00: "factory", 0x20: "test" };
const DATA_SUB = { 0x00: "ota", 0x01: "phy", 0x02: "nvs", 0x03: "coredump", 0x04: "nvs_keys", 0x05: "efuse", 0x80: "esphttpd", 0x81: "fat", 0x82: "spiffs", 0x83: "littlefs" };

export function subName(type, sub) {
  if (type === 0) {
    if (APP_SUB[sub]) return APP_SUB[sub];
    if (sub >= 0x10 && sub <= 0x1f) return "ota_" + (sub - 0x10);
    return "app 0x" + sub.toString(16);
  }
  if (type === 1) return DATA_SUB[sub] || "data 0x" + sub.toString(16);
  return "0x" + type.toString(16) + "/0x" + sub.toString(16);
}

// bytes: содержимое flash начиная с 0x8000. Возвращает { ok, entries, md5, error }
export function parsePartTable(bytes) {
  const entries = [];
  if (!bytes || bytes.length < 32) return { ok: false, entries, error: "Таблица не прочитана" };
  for (let o = 0; o + 32 <= bytes.length; o += 32) {
    if (bytes[o] === 0xEB && bytes[o + 1] === 0xEB) return { ok: entries.length > 0, entries, md5: true };
    if (bytes[o] !== 0xAA || bytes[o + 1] !== 0x50) {
      if (bytes[o] === 0xFF && bytes[o + 1] === 0xFF) break;
      return { ok: entries.length > 0, entries, error: "Повреждена запись №" + (o / 32 + 1) };
    }
    let name = "";
    for (let i = 12; i < 28 && bytes[o + i]; i++) name += String.fromCharCode(bytes[o + i]);
    const type = bytes[o + 2], sub = bytes[o + 3];
    entries.push({ name, type, sub, kind: type === 0 ? "app" : type === 1 ? "data" : "other", subName: subName(type, sub), offset: le32(bytes, o + 4), size: le32(bytes, o + 8), flags: le32(bytes, o + 28) });
  }
  if (!entries.length) return { ok: false, entries, error: "В таблице нет записей: плата не прошита или таблица стёрта" };
  return { ok: true, entries };
}

// otadata: два сектора по 0x1000, запись = seq(4) + метка(20) + состояние(4) + crc(4)
const OTA_STATE = { 0: "new", 1: "pending", 2: "valid", 3: "invalid", 4: "aborted", 0xFFFFFFFF: "undefined" };
export function parseOtaData(bytes) {
  const out = [];
  for (let s = 0; s < 2; s++) {
    const o = s * 0x1000;
    if (bytes.length < o + 32) { out.push(null); continue; }
    const seq = le32(bytes, o);
    if (seq === 0xFFFFFFFF) { out.push({ empty: true }); continue; }
    const st = le32(bytes, o + 24);
    out.push({ empty: false, seq, state: OTA_STATE[st] || "0x" + st.toString(16) });
  }
  return out;
}

export function fmtBytes(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(n % 1048576 ? 2 : 0).replace(/\.?0+$/, (m) => (m.includes(".") ? "" : m)) + " МБ";
  if (n >= 1024) return (n / 1024).toFixed(n % 1024 ? 1 : 0) + " КБ";
  return n + " Б";
}

// "0x1000", "4096", "64KB", "1MB" -> число или NaN
export function parseSize(t) {
  t = String(t).trim();
  let m = /^0x([0-9a-f]+)$/i.exec(t);
  if (m) return parseInt(m[1], 16);
  m = /^(\d+)\s*(kb|k|mb|m)?$/i.exec(t);
  if (!m) return NaN;
  const n = Number(m[1]);
  const u = (m[2] || "").toLowerCase();
  return u.startsWith("m") ? n * 1048576 : u.startsWith("k") ? n * 1024 : n;
}

const VENDORS = { 0xEF: "Winbond", 0xC8: "GigaDevice", 0x20: "XMC / Micron", 0xC2: "Macronix", 0x85: "Puya", 0x0B: "XTX", 0x9D: "ISSI", 0x1C: "EON", 0x5E: "Zbit", 0x68: "Boya", 0xA1: "Fudan", 0x25: "Tsingteng", 0x70: "Elite", 0xE0: "Paragon" };
export function flashVendor(flashId) {
  const man = flashId & 0xFF;
  return (VENDORS[man] || "неизвестный") + " (0x" + man.toString(16).toUpperCase().padStart(2, "0") + ")";
}

export function macOk(mac) { return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac || ""); }

// Предупреждения о типичных ошибках в таблице разделов
export function checkTable(entries, flashBytes) {
  const w = [];
  const sorted = entries.slice().sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].offset < sorted[i - 1].offset + sorted[i - 1].size) w.push(`«${sorted[i - 1].name}» и «${sorted[i].name}» пересекаются`);
  }
  if (flashBytes) for (const e of sorted) if (e.offset + e.size > flashBytes) w.push(`«${e.name}» выходит за пределы flash (${fmtBytes(flashBytes)})`);
  return w;
}
