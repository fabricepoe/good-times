import { useEffect, useState } from "react";

import { CloseIcon } from "~/components/icons";
import { ErrorBox, btn } from "~/components/ui";
import { isChunkLoadError, reloadForNewVersion } from "~/lib/reload";
import { EXPORT_COLUMNS, type ExportColumn, type ExportData, type ExportFormat } from "~/lib/export/types";

const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: "pdf", label: "PDF", hint: "Zum Versenden an Kunden" },
  { key: "xlsx", label: "Excel", hint: "XLSX mit echten Zahlen" },
  { key: "csv", label: "CSV", hint: "Semikolon, UTF-8" },
];

type Saved = { format: ExportFormat; columns: ExportColumn[] };

function storageKey(projectId: string) {
  return `gt-export-${projectId}`;
}

/** Export-Dialog: Zeitraum, Format, Spalten. Letzte Auswahl wird pro Projekt gemerkt. */
export function ExportDialog({
  projectId,
  canSeeMoney,
  defaultFrom,
  defaultTo,
  onClose,
}: {
  projectId: string;
  canSeeMoney: boolean;
  defaultFrom: string;
  defaultTo: string;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [columns, setColumns] = useState<ExportColumn[]>(
    EXPORT_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gemerkte Auswahl laden.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey(projectId)) ?? "null") as Saved | null;
      if (saved?.format) setFormat(saved.format);
      if (Array.isArray(saved?.columns)) setColumns(saved.columns);
    } catch {
      // ignorieren
    }
  }, [projectId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const visibleColumns = EXPORT_COLUMNS.filter((c) => !c.money || canSeeMoney);
  const effective = columns.filter((c) => visibleColumns.some((v) => v.key === c));

  async function run() {
    setError(null);
    if (!from || !to || from > to) return setError("Bitte einen gültigen Zeitraum wählen.");
    if (effective.length === 0) return setError("Bitte mindestens eine Spalte auswählen.");
    setBusy(true);
    try {
      const res = await fetch(`/projekte/${projectId}/export-daten?von=${from}&bis=${to}`, {
        headers: { Accept: "application/json" },
      });
      const json = (await res.json()) as ExportData | { error: string };
      if (!res.ok || "error" in json) throw new Error("error" in json ? json.error : "Export fehlgeschlagen.");

      const { buildExport, download, exportFileName } = await import("~/lib/export/build");
      const blob = await buildExport(format, json, effective);
      download(blob, exportFileName(json, format));
      localStorage.setItem(storageKey(projectId), JSON.stringify({ format, columns } satisfies Saved));
      onClose();
    } catch (e) {
      // Tab war seit einem Deployment offen: Export-Modul der alten Version fehlt.
      if (isChunkLoadError(e)) {
        setError(
          reloadForNewVersion()
            ? "Es gibt eine neue Version der App – die Seite wird neu geladen. Bitte danach erneut exportieren."
            : "Der Export konnte nicht geladen werden. Bitte die Seite neu laden.",
        );
        return;
      }
      setError(e instanceof Error ? e.message : "Export fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  const dateInput = "text-label-14 h-9 rounded-base border border-gray-alpha-400 bg-background-100 px-2";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <button type="button" aria-label="Schließen" onClick={onClose} className="absolute inset-0 cursor-default bg-gray-alpha-300" />
      <div role="dialog" aria-label="Exportieren" className="material-modal relative w-full max-w-lg">
        <div className="flex items-center justify-between border-b border-gray-alpha-400 px-5 py-3">
          <h2 className="text-heading-16">Exportieren</h2>
          <button type="button" onClick={onClose} aria-label="Schließen" className="flex size-8 items-center justify-center rounded-base text-gray-900 hover:bg-gray-100">
            <CloseIcon />
          </button>
        </div>

        <div className="flex flex-col gap-5 px-5 py-4">
          <div>
            <div className="text-label-13 mb-1.5 font-medium text-gray-900 uppercase">Zeitraum</div>
            <div className="flex items-center gap-2">
              <input type="date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} aria-label="Von" className={dateInput} />
              <span className="text-gray-900">–</span>
              <input type="date" value={to} onChange={(e) => setTo(e.currentTarget.value)} aria-label="Bis" className={dateInput} />
            </div>
          </div>

          <div>
            <div className="text-label-13 mb-1.5 font-medium text-gray-900 uppercase">Format</div>
            <div className="grid grid-cols-3 gap-2">
              {FORMATS.map((f) => (
                <label
                  key={f.key}
                  className={`flex cursor-pointer flex-col rounded-base border px-3 py-2 ${
                    format === f.key ? "border-gray-1000 bg-gray-100" : "border-gray-alpha-400 hover:bg-gray-100"
                  }`}
                >
                  <input type="radio" name="format" value={f.key} checked={format === f.key} onChange={() => setFormat(f.key)} className="sr-only" />
                  <span className="text-label-14 font-medium">{f.label}</span>
                  <span className="text-label-12 text-gray-900">{f.hint}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="text-label-13 mb-1.5 font-medium text-gray-900 uppercase">Spalten</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {visibleColumns.map((c) => (
                <label key={c.key} className="text-label-14 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={columns.includes(c.key)}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      setColumns((list) => (on ? [...list, c.key] : list.filter((k) => k !== c.key)));
                    }}
                  />
                  {c.label}
                </label>
              ))}
            </div>
            <p className="text-copy-13 mt-2 text-gray-900">
              Enthält alle Einträge des Projekts im Zeitraum, von allen Mitarbeitern, mit Summenzeile.
            </p>
          </div>

          {error && <ErrorBox>{error}</ErrorBox>}
        </div>

        <div className="flex items-center gap-2 border-t border-gray-alpha-400 px-5 py-3">
          <button type="button" onClick={run} disabled={busy} className={btn.primary}>
            {busy ? "Wird erstellt …" : "Herunterladen"}
          </button>
          <button type="button" onClick={onClose} className={btn.ghost}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  );
}
