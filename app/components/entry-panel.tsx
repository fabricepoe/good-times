import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";

import {
  ChevronDownIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  LockIcon,
  PlayIcon,
  SearchIcon,
  StopIcon,
  TagIcon,
  TrashIcon,
} from "~/components/icons";
import { colorDot, colorSurface } from "~/lib/colors";
import { formatLongDate, isTime, minutesToTime, timeToMinutes } from "~/lib/dates";
import { formatElapsed } from "~/lib/format";
import type { BookableProject, EntryDTO } from "~/lib/time-entries.server";
import { useNow } from "~/lib/use-now";

export type PanelState = { mode: "new"; date: string } | { mode: "edit"; id: string };

type ActionResult = { ok: true; intent: string } | { ok: false; intent: string; error: string };

const QUICK_ADD = [
  { label: "+15m", minutes: 15 },
  { label: "+30m", minutes: 30 },
  { label: "+1h", minutes: 60 },
];

function projectLabel(p: { name: string; externalId: string | null }) {
  return p.externalId ? `${p.externalId}, ${p.name}` : p.name;
}

export function EntryPanel({
  state,
  entry,
  userId,
  projects,
  recentProjectIds,
  tags,
  locked,
  onClose,
}: {
  state: PanelState;
  entry?: EntryDTO;
  userId: string;
  projects: BookableProject[];
  recentProjectIds: string[];
  tags: { id: string; name: string; categoryName: string }[];
  locked: boolean;
  onClose: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const running = entry?.timerStartedAt != null;
  const now = useNow(running);

  const defaultProjectId =
    entry?.projectId ??
    recentProjectIds.find((id) => projects.some((p) => p.id === id)) ??
    projects[0]?.id ??
    "";

  const [projectId, setProjectId] = useState(defaultProjectId);
  const [note, setNote] = useState(entry?.note ?? "");
  const [date, setDate] = useState(entry?.date ?? (state.mode === "new" ? state.date : ""));
  const [totalMinutes, setTotalMinutes] = useState(entry?.durationMinutes ?? 0);
  const [showTimes, setShowTimes] = useState(Boolean(entry?.startTime));
  const [startTime, setStartTime] = useState(entry?.startTime ?? "");
  const [endTime, setEndTime] = useState(entry?.endTime ?? "");
  const [tagIds, setTagIds] = useState<string[]>(entry?.tagIds ?? []);

  // Projekt kann aus der Liste gefallen sein (z. B. archiviert) – dann Name aus dem Eintrag zeigen.
  const project = projects.find((p) => p.id === projectId);
  const color = project?.color ?? entry?.color ?? "gray";
  const allowedTags = tags.filter((t) => project?.tagIds.includes(t.id));

  // Nach erfolgreichem Speichern schließen.
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) onClose();
  }, [fetcher.state, fetcher.data, onClose]);

  // Tags entfernen, die das neue Projekt nicht erlaubt.
  useEffect(() => {
    if (!project) return;
    setTagIds((ids) => ids.filter((id) => project.tagIds.includes(id)));
  }, [project]);

  function setDuration(minutes: number) {
    const clamped = Math.max(0, Math.min(24 * 60, minutes));
    setTotalMinutes(clamped);
    if (showTimes && isTime(startTime)) {
      setEndTime(minutesToTime(timeToMinutes(startTime) + clamped));
    }
  }

  function onTimesChange(nextStart: string, nextEnd: string) {
    setStartTime(nextStart);
    setEndTime(nextEnd);
    if (isTime(nextStart) && isTime(nextEnd)) {
      const diff = timeToMinutes(nextEnd) - timeToMinutes(nextStart);
      if (diff > 0) setTotalMinutes(diff);
    }
  }

  function submit(intent: string) {
    const form = new FormData();
    form.set("intent", intent);
    if (entry) form.set("id", entry.id);
    form.set("userId", userId);
    form.set("projectId", projectId);
    form.set("date", date);
    form.set("note", note);
    form.set("hours", String(Math.floor(totalMinutes / 60)));
    form.set("minutes", String(totalMinutes % 60));
    if (showTimes && startTime) form.set("startTime", startTime);
    if (showTimes && endTime && intent !== "start-timer") form.set("endTime", endTime);
    for (const id of tagIds) form.append("tagId", id);
    fetcher.submit(form, { method: "post", action: "/?index" });
  }

  function save() {
    if (locked || busy) return;
    submit(entry ? "update" : "create");
  }

  function simple(intent: "delete" | "duplicate" | "stop-timer") {
    if (!entry) return;
    if (intent === "delete" && !window.confirm("Diesen Eintrag wirklich löschen?")) return;
    fetcher.submit({ intent, id: entry.id }, { method: "post", action: "/?index" });
  }

  // Tastatur: Esc schließt, Cmd/Ctrl+Enter speichert.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        saveRef.current();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const error = fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;

  return (
    <div className="fixed inset-0 z-40">
      <button
        type="button"
        aria-label="Schließen"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-gray-alpha-200"
      />
      <aside
        role="dialog"
        aria-label={entry ? "Eintrag bearbeiten" : "Neuer Eintrag"}
        className="material-modal absolute inset-y-0 right-0 flex w-full max-w-md flex-col rounded-r-none"
      >
        {/* Kopf */}
        <div className="flex items-center justify-between border-b border-gray-alpha-400 px-5 py-3">
          <div>
            <h2 className="text-heading-16">{entry ? "Eintrag bearbeiten" : "Neuer Eintrag"}</h2>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.currentTarget.value)}
              disabled={locked}
              aria-label="Datum"
              title={date ? formatLongDate(date) : undefined}
              className="text-label-13 -ml-1 rounded-base px-1 text-gray-900 hover:bg-gray-100"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="flex size-8 items-center justify-center rounded-base text-gray-900 hover:bg-gray-100"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {locked && (
            <p className="text-copy-14 flex items-center gap-2 bg-amber-100 px-5 py-2 text-amber-1000">
              <LockIcon size={14} />
              Dieser Tag ist gesperrt und kann nicht bearbeitet werden.
            </p>
          )}

          {/* Notiz */}
          <textarea
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
            placeholder={project?.requireNote ? "Notiz zur Arbeit (erforderlich)" : "Notiz zur Arbeit hinzufügen"}
            rows={3}
            autoFocus
            disabled={locked}
            className="text-copy-16 block w-full resize-none border-b border-gray-alpha-400 px-5 py-4 outline-none placeholder:text-gray-700"
          />

          {/* Projekt */}
          <ProjectPicker
            projects={projects}
            recentProjectIds={recentProjectIds}
            value={projectId}
            fallbackLabel={entry ? `${projectLabel({ name: entry.projectName, externalId: entry.externalId })} (${entry.clientName})` : undefined}
            fallbackColor={entry?.color}
            disabled={locked}
            onChange={setProjectId}
          />

          {/* Erfasste Zeit */}
          <div className={`px-5 py-4 ${colorSurface(color)}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-label-14 opacity-80">Erfasste Zeit</div>
                {running && entry?.timerStartedAt ? (
                  <div className="text-heading-32 mt-1 font-mono tabular-nums" suppressHydrationWarning>
                    {formatElapsed(entry.durationMinutes * 60_000 + (now - entry.timerStartedAt))}
                  </div>
                ) : (
                  <div className="mt-1 flex items-baseline gap-2">
                    <DurationInput
                      label="Stunden"
                      unit="h"
                      value={hours}
                      max={24}
                      disabled={locked}
                      onChange={(h) => setDuration(h * 60 + minutes)}
                    />
                    <DurationInput
                      label="Minuten"
                      unit="m"
                      value={minutes}
                      max={59}
                      disabled={locked}
                      onChange={(m) => setDuration(hours * 60 + m)}
                    />
                  </div>
                )}
              </div>
              {!running && (
                <div className="flex gap-1.5">
                  {QUICK_ADD.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={locked}
                      onClick={() => setDuration(totalMinutes + q.minutes)}
                      className="text-button-12 h-7 rounded-base border border-current/40 px-2 hover:bg-white/15 disabled:opacity-50"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-3">
              {running ? (
                <button
                  type="button"
                  onClick={() => simple("stop-timer")}
                  disabled={busy}
                  className="text-button-14 flex h-8 items-center gap-2 rounded-base bg-white px-3 text-gray-1000 hover:bg-gray-100"
                >
                  <StopIcon size={12} />
                  Timer stoppen
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => submit("start-timer")}
                  disabled={busy || locked || !projectId}
                  className="text-button-14 flex h-8 items-center gap-2 rounded-base bg-white/20 px-3 hover:bg-white/30 disabled:opacity-50"
                >
                  <PlayIcon size={12} />
                  Timer starten
                </button>
              )}
            </div>
          </div>

          {/* Von & Bis */}
          <div className="border-b border-gray-alpha-400 px-5 py-3">
            {showTimes ? (
              <div className="flex items-center gap-2">
                <ClockIcon size={16} className="text-gray-900" />
                <input
                  type="time"
                  value={startTime}
                  disabled={locked}
                  aria-label="Von"
                  onChange={(e) => onTimesChange(e.currentTarget.value, endTime)}
                  className="text-label-14 h-8 rounded-base border border-gray-alpha-400 px-2"
                />
                <span className="text-gray-900">–</span>
                <input
                  type="time"
                  value={endTime}
                  disabled={locked || running}
                  aria-label="Bis"
                  onChange={(e) => onTimesChange(startTime, e.currentTarget.value)}
                  className="text-label-14 h-8 rounded-base border border-gray-alpha-400 px-2"
                />
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setShowTimes(false);
                    setStartTime("");
                    setEndTime("");
                  }}
                  className="text-label-13 ml-auto text-gray-900 hover:text-gray-1000"
                >
                  Entfernen
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={locked}
                onClick={() => setShowTimes(true)}
                className="text-label-14 flex items-center gap-2 text-gray-900 hover:text-gray-1000"
              >
                <ClockIcon size={16} />
                Von & Bis
              </button>
            )}
          </div>

          {/* Tags, gruppiert nach Kategorie */}
          {allowedTags.length > 0 && (
            <div className="flex flex-col gap-3 border-b border-gray-alpha-400 px-5 py-3">
              <div className="text-label-14 flex items-center gap-2 text-gray-900">
                <TagIcon size={16} />
                Tags
              </div>
              {[...new Set(allowedTags.map((t) => t.categoryName))].map((category) => (
                <div key={category}>
                  <div className="text-label-12 mb-1.5 text-gray-900 uppercase">{category}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {allowedTags
                      .filter((t) => t.categoryName === category)
                      .map((t) => {
                        const active = tagIds.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={locked}
                            aria-pressed={active}
                            onClick={() =>
                              setTagIds((ids) => (active ? ids.filter((id) => id !== t.id) : [...ids, t.id]))
                            }
                            className={`text-label-13 h-7 rounded-full border px-3 ${
                              active
                                ? "border-gray-1000 bg-gray-1000 text-white"
                                : "border-gray-alpha-400 hover:bg-gray-100"
                            }`}
                          >
                            {t.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && (
            <p role="alert" className="text-copy-14 mx-5 mt-4 rounded-base bg-red-100 px-3 py-2 text-red-900">
              {error}
            </p>
          )}
        </div>

        {/* Fuß */}
        <div className="flex items-center gap-2 border-t border-gray-alpha-400 px-5 py-3">
          <button
            type="button"
            onClick={save}
            disabled={locked || busy}
            className="text-button-14 h-9 rounded-base bg-gray-1000 px-4 text-white hover:bg-gray-900 disabled:opacity-50"
          >
            {busy ? "Speichert …" : "Speichern"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-button-14 h-9 rounded-base px-3 text-gray-900 hover:bg-gray-100"
          >
            Abbrechen
          </button>
          {entry && !locked && (
            <div className="ml-auto flex gap-1">
              <button
                type="button"
                onClick={() => simple("duplicate")}
                disabled={busy}
                title="Duplizieren"
                aria-label="Duplizieren"
                className="flex size-9 items-center justify-center rounded-base text-gray-900 hover:bg-gray-100"
              >
                <CopyIcon />
              </button>
              <button
                type="button"
                onClick={() => simple("delete")}
                disabled={busy}
                title="Löschen"
                aria-label="Löschen"
                className="flex size-9 items-center justify-center rounded-base text-red-900 hover:bg-red-100"
              >
                <TrashIcon />
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function DurationInput({
  label,
  unit,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-baseline gap-1">
      <span className="sr-only">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={value}
        disabled={disabled}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const n = Number.parseInt(e.currentTarget.value || "0", 10);
          onChange(Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0);
        }}
        className="text-heading-32 w-14 appearance-none border-b-2 border-current/40 bg-transparent text-right font-mono tabular-nums outline-none focus:border-current [&::-webkit-inner-spin-button]:appearance-none"
      />
      <span className="text-heading-24 opacity-80">{unit}</span>
    </label>
  );
}

function ProjectPicker({
  projects,
  recentProjectIds,
  value,
  fallbackLabel,
  fallbackColor,
  disabled,
  onChange,
}: {
  projects: BookableProject[];
  recentProjectIds: string[];
  value: string;
  fallbackLabel?: string;
  fallbackColor?: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = projects.find((p) => p.id === value);

  const ordered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = projects.filter((p) =>
      `${projectLabel(p)} ${p.clientName}`.toLowerCase().includes(q),
    );
    if (q) return { recent: [], rest: matches };
    const recent = recentProjectIds
      .map((id) => matches.find((p) => p.id === id))
      .filter((p): p is BookableProject => Boolean(p));
    return { recent, rest: matches.filter((p) => !recent.includes(p)) };
  }, [projects, recentProjectIds, query]);

  function choose(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  const option = (p: BookableProject) => (
    <li key={p.id}>
      <button
        type="button"
        onClick={() => choose(p.id)}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-100 ${p.id === value ? "bg-gray-100" : ""}`}
      >
        <span className={`size-3 shrink-0 rounded-[3px] ${colorDot(p.color)}`} />
        <span className="text-label-14 truncate font-medium">{projectLabel(p)}</span>
        <span className="text-label-13 truncate text-gray-900">({p.clientName})</span>
      </button>
    </li>
  );

  return (
    <div className="relative border-b border-gray-alpha-400">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-gray-100 disabled:hover:bg-transparent"
      >
        <span className={`size-4 shrink-0 rounded-[4px] ${colorDot(selected?.color ?? fallbackColor ?? "gray")}`} />
        <span className="min-w-0 flex-1 truncate">
          {selected ? (
            <>
              <span className="text-label-16 font-medium">{projectLabel(selected)}</span>{" "}
              <span className="text-label-14 text-gray-900">({selected.clientName})</span>
            </>
          ) : (
            <span className="text-label-16 text-gray-900">{fallbackLabel ?? "Projekt wählen"}</span>
          )}
        </span>
        <ChevronDownIcon className="text-gray-900" />
      </button>

      {open && (
        <div className="material-menu absolute inset-x-3 top-full z-10 mt-1 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-gray-alpha-400 px-3">
            <SearchIcon className="text-gray-900" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setOpen(false);
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  const first = ordered.recent[0] ?? ordered.rest[0];
                  if (first) choose(first.id);
                }
              }}
              placeholder="Projekt suchen …"
              className="text-label-14 h-10 flex-1 outline-none"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {ordered.recent.length > 0 && (
              <>
                <li className="text-label-12 px-3 pt-1 pb-1 text-gray-900 uppercase">Zuletzt genutzt</li>
                {ordered.recent.map(option)}
                <li className="text-label-12 px-3 pt-2 pb-1 text-gray-900 uppercase">Alle Projekte</li>
              </>
            )}
            {ordered.rest.map(option)}
            {ordered.recent.length + ordered.rest.length === 0 && (
              <li className="text-copy-14 px-3 py-3 text-gray-900">
                {projects.length === 0
                  ? "Du bist noch keinem Projekt zugewiesen."
                  : "Kein Projekt gefunden."}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
