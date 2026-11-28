const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
// Ohne Tausenderpunkte, damit Eingabefelder eindeutig bleiben („5700“ statt „5.700“).
const decimal = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2, useGrouping: false });

/** 570000 → „5.700,00 €“ */
export function formatEuro(cents: number) {
  return euro.format(cents / 100);
}

/** Betrag in Cent aus Dauer (Minuten) × Stundensatz (Cent). */
export function amountCents(minutes: number, rateCents: number) {
  return Math.round((minutes * rateCents) / 60);
}

function parseDecimal(input: string) {
  let s = input.trim().replace(/[€\sh]/gi, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  // „5.700“ oder „1.234.567“ = deutsche Tausenderpunkte, kein Dezimalpunkt.
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** „1.234,50“ → 123450. Leer → null, ungültig → NaN. */
export function parseEuroToCents(input: string) {
  const n = parseDecimal(input);
  return n === null || Number.isNaN(n) ? n : Math.round(n * 100);
}

/** „12,5“ oder „12:30“ → 750 Minuten. Leer → null, ungültig → NaN. */
export function parseHoursToMinutes(input: string) {
  const s = input.trim();
  const clock = /^(\d+):([0-5]\d)$/.exec(s);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const n = parseDecimal(s);
  return n === null || Number.isNaN(n) ? n : Math.round(n * 60);
}

/** 9550 → „95,5“ (für Eingabefelder). */
export function centsToInput(cents: number | null | undefined) {
  return cents == null ? "" : decimal.format(cents / 100);
}

/** 750 → „12,5“ (für Eingabefelder). */
export function minutesToHoursInput(minutes: number | null | undefined) {
  return minutes == null ? "" : decimal.format(minutes / 60);
}
