import { useRef, useState } from "react";

import { ClockIcon, LockIcon, TagIcon } from "~/components/icons";
import { colorHover, colorSurface } from "~/lib/colors";
import { elapsedMinutes, formatDurationPadded } from "~/lib/format";
import type { EntryDTO } from "~/lib/time-entries.server";

/** Höhe pro Minute in px (1 Stunde = 60 px). */
export const PX_PER_MINUTE = 1;
const MIN_HEIGHT = 48;
const RESIZE_STEP = 5;

export function entryMinutes(entry: EntryDTO, now: number) {
  return entry.timerStartedAt
    ? entry.durationMinutes + elapsedMinutes(entry.timerStartedAt, now)
    : entry.durationMinutes;
}

export function EntryBlock({
  entry,
  now,
  locked,
  onOpen,
  onResize,
}: {
  entry: EntryDTO;
  now: number;
  locked: boolean;
  onOpen: () => void;
  onResize: (minutes: number) => void;
}) {
  const running = entry.timerStartedAt !== null;
  const [previewMinutes, setPreviewMinutes] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startMinutes: number; moved: boolean } | null>(null);

  const minutes = previewMinutes ?? entryMinutes(entry, now);
  const height = Math.max(MIN_HEIGHT, minutes * PX_PER_MINUTE);
  /** Kurze Einträge: Titel und Dauer in einer Zeile. */
  const compact = height < 80;
  const canResize = !locked && !running;
  const title = entry.externalId ? `${entry.externalId}, ${entry.projectName}` : entry.projectName;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!canResize) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startMinutes: entry.durationMinutes, moved: false };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const deltaMinutes = (e.clientY - d.startY) / PX_PER_MINUTE;
    const next = Math.round((d.startMinutes + deltaMinutes) / RESIZE_STEP) * RESIZE_STEP;
    const clamped = Math.min(24 * 60, Math.max(RESIZE_STEP, next));
    if (clamped !== d.startMinutes) d.moved = true;
    setPreviewMinutes(clamped);
  }

  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && previewMinutes !== null && previewMinutes !== entry.durationMinutes) {
      onResize(previewMinutes);
      // Vorschau bleibt stehen, bis die neuen Daten geladen sind.
      window.setTimeout(() => setPreviewMinutes(null), 600);
    } else {
      setPreviewMinutes(null);
    }
  }

  return (
    <div className="group/block relative shrink-0">
      <button
        type="button"
        onClick={onOpen}
        style={{ height }}
        className={`flex w-full flex-col overflow-hidden rounded-medium text-left ${compact ? "justify-center px-3" : "p-3"} transition-colors ${colorSurface(entry.color)} ${colorHover(entry.color)} ${
          running ? "ring-2 ring-offset-2 ring-gray-1000" : ""
        }`}
      >
        {compact ? (
          <span className="flex items-center gap-2">
            <span className="text-heading-14 min-w-0 flex-1 truncate">{title}</span>
            {running && <span className="size-2 shrink-0 animate-pulse rounded-full bg-current" />}
            <span className="text-label-13-mono shrink-0 tabular-nums" suppressHydrationWarning>
              {formatDurationPadded(minutes)}
            </span>
          </span>
        ) : (
          <>
            <span className={`text-heading-14 ${height >= 110 ? "line-clamp-2" : "truncate"}`}>{title}</span>
            <span className="text-label-13 truncate opacity-70">{entry.clientName}</span>
          </>
        )}
        {entry.note && height >= 150 && (
          <span className="text-copy-13 mt-1 line-clamp-3 opacity-90">{entry.note}</span>
        )}
        <span className={`mt-auto items-center gap-1.5 pt-1 ${compact ? "hidden" : "flex"}`}>
          {entry.tagIds.length > 0 && <TagIcon size={14} />}
          {(entry.startTime || running) && <ClockIcon size={14} />}
          {locked && <LockIcon size={14} />}
          {running && (
            <span className="text-label-12 rounded-full bg-white/20 px-1.5 font-medium">läuft</span>
          )}
          <span className="text-label-14-mono ml-auto tabular-nums" suppressHydrationWarning>
            {formatDurationPadded(minutes)}
          </span>
        </span>
      </button>

      {canResize && (
        <div
          role="slider"
          aria-label="Dauer ziehen"
          aria-valuenow={minutes}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="flex h-3 cursor-ns-resize items-center justify-center"
        >
          <span
            className={`h-1 w-24 rounded-full transition-colors ${
              previewMinutes !== null ? "bg-gray-700" : "bg-gray-300 group-hover/block:bg-gray-500"
            }`}
          />
        </div>
      )}
    </div>
  );
}
