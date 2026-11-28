/**
 * Nach einem Deployment gibt es die Skript-Dateien der alten Version nicht
 * mehr. Ein lange offener Tab, der dann ein Modul nachladen will (z. B. den
 * Export), bekommt einen Ladefehler. In dem Fall laden wir die Seite neu –
 * aber höchstens einmal innerhalb kurzer Zeit, damit keine Schleife entsteht.
 */

const KEY = "gt-reloaded-at";
const COOLDOWN_MS = 30_000;

/** Erkennt Fehler beim Nachladen von Modulen (Chrome, Firefox, Safari). */
export function isChunkLoadError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    message,
  );
}

/**
 * Lädt die Seite neu, wenn das nicht gerade schon passiert ist.
 * Gibt false zurück, wenn bereits kürzlich neu geladen wurde.
 */
export function reloadForNewVersion() {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < COOLDOWN_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // sessionStorage nicht verfügbar – trotzdem neu laden.
  }
  window.location.reload();
  return true;
}

/** Globale Absicherung: Ladefehler von Modulen führen zu einem Neuladen. Gibt eine Aufräumfunktion zurück. */
export function installReloadOnStaleAssets() {
  // Vite meldet fehlgeschlagene Vorab-Ladevorgänge über dieses Ereignis.
  const onPreloadError = (event: Event) => {
    event.preventDefault();
    reloadForNewVersion();
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    if (isChunkLoadError(event.reason)) {
      event.preventDefault();
      reloadForNewVersion();
    }
  };
  window.addEventListener("vite:preloadError", onPreloadError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("vite:preloadError", onPreloadError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
