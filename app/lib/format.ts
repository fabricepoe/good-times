/** „7h 30m“, „45m“, „4h“ – für Summen. */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** „4h 00m“ – für Blöcke, feste Breite. */
export function formatDurationPadded(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

/** „1:02:03“ – für laufende Timer. */
export function formatElapsed(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Laufende Timer-Zeit in ganzen Minuten. */
export function elapsedMinutes(startedAt: number, now: number) {
  return Math.max(0, Math.round((now - startedAt) / 60_000));
}
