/**
 * Datumshilfen. Kalendertage werden als `YYYY-MM-DD` geführt und intern in UTC
 * gerechnet, damit Sommer-/Winterzeit keine Rolle spielt.
 */

const DAY_MS = 86_400_000;
const WEEKDAYS_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function toMs(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function fromMs(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    fromMs(toMs(value)) === value
  );
}

export function addDays(date: string, days: number) {
  return fromMs(toMs(date) + days * DAY_MS);
}

/** 0 = Sonntag … 6 = Samstag */
export function weekday(date: string) {
  return new Date(toMs(date)).getUTCDay();
}

export function startOfWeek(date: string) {
  return addDays(date, -((weekday(date) + 6) % 7));
}

export function weekDays(date: string) {
  const start = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Erster Tag des Monats von `date`, um `months` verschoben. */
export function addMonths(date: string, months: number) {
  const [y, m] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** Alle Tage der Kalenderwochen, die den Monat von `date` abdecken (Mo–So). */
export function monthGridDays(date: string) {
  const first = addMonths(date, 0);
  const last = addDays(addMonths(date, 1), -1);
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

/** „November 2026“ */
export function formatMonth(date: string) {
  return new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(toMs(addMonths(date, 0))),
  );
}

export function todayInBerlin(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** „Mo, 30.“ */
export function formatDayHeader(date: string) {
  return `${WEEKDAYS_SHORT[weekday(date)]}, ${Number(date.slice(8))}.`;
}

/** „30.11.2026“ */
export function formatDate(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

/** „Montag, 30. November 2026“ */
export function formatLongDate(date: string) {
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(toMs(date)));
}

/** „30. Nov. – 6. Dez. 2026“ */
export function formatRange(from: string, to: string) {
  if (from === to) return formatLongDate(from);
  const short = new Intl.DateTimeFormat("de-DE", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return `${short.format(new Date(toMs(from)))} – ${short.format(new Date(toMs(to)))} ${to.slice(0, 4)}`;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function timeToMinutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** ISO-Kalenderwoche (KW) eines Datums. */
export function isoWeek(date: string) {
  // Donnerstag derselben Woche bestimmt das Jahr der KW.
  const thursday = addDays(startOfWeek(date), 3);
  const firstThursday = addDays(startOfWeek(`${thursday.slice(0, 4)}-01-04`), 3);
  return 1 + Math.round((toMs(thursday) - toMs(firstThursday)) / (7 * DAY_MS));
}
