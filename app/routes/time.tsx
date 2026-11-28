import { useMemo, useState } from "react";
import { data, Link, useFetcher, useNavigate, useSearchParams } from "react-router";

import { EntryBlock, entryMinutes } from "~/components/entry-block";
import { EntryPanel, type PanelState } from "~/components/entry-panel";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, LockIcon, PlusIcon } from "~/components/icons";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import {
  addDays,
  formatDayHeader,
  formatRange,
  isIsoDate,
  todayInBerlin,
  weekDays,
} from "~/lib/dates";
import { formatDuration } from "~/lib/format";
import {
  createEntry,
  deleteEntry,
  duplicateEntry,
  EntryError,
  getLockedUntil,
  listActiveUsers,
  listBookableProjects,
  listEntries,
  listRecentProjectIds,
  listTags,
  readEntryInput,
  resizeEntry,
  startTimer,
  stopTimer,
  updateEntry,
} from "~/lib/time-entries.server";
import { useNow } from "~/lib/use-now";
import type { Route } from "./+types/time";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Zeiterfassung – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const url = new URL(request.url);

  const today = todayInBerlin();
  const dateParam = url.searchParams.get("datum");
  const date = isIsoDate(dateParam) ? dateParam : today;
  const view = url.searchParams.get("ansicht") === "tag" ? "day" : "week";
  const days = view === "week" ? weekDays(date) : [date];

  const people = user.role === "admin" ? await listActiveUsers(db) : [];
  const personParam = url.searchParams.get("person");
  const person =
    user.role === "admin" && personParam && people.some((p) => p.id === personParam)
      ? personParam
      : user.id;

  const tags = await listTags(db);
  const [entries, projects, recentProjectIds, lockedUntil] = await Promise.all([
    listEntries(db, person, days[0], days[days.length - 1]),
    listBookableProjects(db, person, tags.map((t) => t.id)),
    listRecentProjectIds(db, person),
    getLockedUntil(db),
  ]);

  return {
    today,
    date,
    view,
    days,
    person,
    currentUserId: user.id,
    people,
    entries,
    projects,
    recentProjectIds,
    tags,
    lockedUntil,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const actor = await requireUser(request);
  const db = getDb();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");

  try {
    switch (intent) {
      case "create":
        await createEntry(db, actor, readEntryInput(form, actor));
        break;
      case "update":
        await updateEntry(db, actor, id, readEntryInput(form, actor));
        break;
      case "delete":
        await deleteEntry(db, actor, id);
        break;
      case "duplicate":
        await duplicateEntry(db, actor, id);
        break;
      case "resize":
        await resizeEntry(db, actor, id, Number(form.get("durationMinutes")));
        break;
      case "start-timer":
        await startTimer(db, actor, readEntryInput(form, actor), id || undefined);
        break;
      case "stop-timer":
        await stopTimer(db, actor, id);
        break;
      default:
        throw new EntryError("Unbekannte Aktion.");
    }
    return { ok: true as const, intent };
  } catch (error) {
    if (error instanceof EntryError) {
      return data({ ok: false as const, intent, error: error.message }, { status: 400 });
    }
    throw error;
  }
}

export default function TimePage({ loaderData }: Route.ComponentProps) {
  const { today, date, view, days, person, currentUserId, people, entries, projects, recentProjectIds, tags, lockedUntil } =
    loaderData;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const resizeFetcher = useFetcher<typeof action>();
  const [panel, setPanel] = useState<PanelState | null>(null);

  const hasRunning = entries.some((e) => e.timerStartedAt !== null);
  const now = useNow(hasRunning);

  const entriesByDay = useMemo(() => {
    const map = new Map<string, typeof entries>();
    for (const d of days) map.set(d, []);
    for (const e of entries) map.get(e.date)?.push(e);
    return map;
  }, [days, entries]);

  const totalFor = (list: typeof entries) => list.reduce((sum, e) => sum + entryMinutes(e, now), 0);
  const rangeTotal = totalFor(entries);
  const isLocked = (d: string) => lockedUntil !== null && d <= lockedUntil;

  function href(changes: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  }

  const step = view === "week" ? 7 : 1;
  const editingEntry = panel?.mode === "edit" ? entries.find((e) => e.id === panel.id) : undefined;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Werkzeugleiste */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-gray-alpha-400 bg-background-100 px-6 py-3">
        <div className="flex rounded-base bg-gray-100 p-0.5">
          {(
            [
              ["tag", "Tag"],
              ["woche", "Woche"],
            ] as const
          ).map(([key, label]) => {
            const active = (key === "tag") === (view === "day");
            return (
              <Link
                key={key}
                to={href({ ansicht: key === "woche" ? null : key })}
                className={`text-button-14 rounded-[5px] px-3 py-1 ${
                  active ? "bg-background-100 shadow-sm" : "text-gray-900 hover:text-gray-1000"
                }`}
              >
                {label}
              </Link>
            );
          })}
          <span title="Monatsansicht folgt" className="text-button-14 cursor-not-allowed px-3 py-1 text-gray-600">
            Monat
          </span>
        </div>

        <div className="flex items-center">
          <Link
            to={href({ datum: addDays(date, -step) })}
            aria-label="Zurück"
            className="flex size-8 items-center justify-center rounded-l-base border border-gray-alpha-400 hover:bg-gray-100"
          >
            <ChevronLeftIcon />
          </Link>
          <Link
            to={href({ datum: addDays(date, step) })}
            aria-label="Weiter"
            className="-ml-px flex size-8 items-center justify-center border border-gray-alpha-400 hover:bg-gray-100"
          >
            <ChevronRightIcon />
          </Link>
          <span className="text-label-14 -ml-px flex h-8 items-center gap-2 rounded-r-base border border-gray-alpha-400 px-3">
            <CalendarIcon size={14} />
            {formatRange(days[0], days[days.length - 1])}
          </span>
        </div>

        <Link
          to={href({ datum: null })}
          className="text-button-14 flex h-8 items-center rounded-base border border-gray-alpha-400 px-3 hover:bg-gray-100"
        >
          Heute
        </Link>

        <span
          className="text-label-14-mono flex h-8 items-center rounded-base border border-gray-alpha-400 px-3"
          title={view === "week" ? "Summe der Woche" : "Summe des Tages"}
          suppressHydrationWarning
        >
          {formatDuration(rangeTotal)}
        </span>

        {people.length > 0 && (
          <select
            aria-label="Person"
            value={person}
            onChange={(e) => navigate(href({ person: e.currentTarget.value }))}
            className="text-label-14 ml-auto h-8 rounded-base border border-gray-alpha-400 bg-background-100 px-2 hover:bg-gray-100"
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === currentUserId ? `${p.name} (ich)` : p.name}
              </option>
            ))}
          </select>
        )}
      </header>

      {resizeFetcher.data && !resizeFetcher.data.ok && (
        <p className="text-copy-14 mx-6 mt-3 rounded-base bg-red-100 px-3 py-2 text-red-900">
          {resizeFetcher.data.error}
        </p>
      )}

      {/* Tagesspalten */}
      <div className={`grid flex-1 ${view === "week" ? "grid-cols-7" : "max-w-xl grid-cols-1"}`}>
        {days.map((d) => {
          const list = entriesByDay.get(d) ?? [];
          const locked = isLocked(d);
          return (
            <section key={d} className="flex min-w-0 flex-col border-r border-gray-alpha-400">
              <div className="sticky top-[57px] z-10 border-b border-gray-alpha-400 bg-background-100 px-3 py-2">
                <div className={`text-label-13 flex items-center gap-1 ${d === today ? "font-medium text-blue-900" : "text-gray-900"}`}>
                  {formatDayHeader(d)}
                  {locked && <LockIcon size={12} aria-label="gesperrt" />}
                </div>
                <div className="text-heading-16" suppressHydrationWarning>
                  {formatDuration(totalFor(list))}
                </div>
              </div>

              <div
                className={`flex flex-1 flex-col gap-1 p-2 ${locked ? "bg-gray-100" : ""}`}
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(to bottom, transparent 0 29px, var(--color-gray-200) 29px 30px)",
                }}
              >
                {list.map((e) => (
                  <EntryBlock
                    key={e.id}
                    entry={e}
                    now={now}
                    locked={locked}
                    onOpen={() => setPanel({ mode: "edit", id: e.id })}
                    onResize={(minutes) =>
                      resizeFetcher.submit(
                        { intent: "resize", id: e.id, durationMinutes: String(minutes) },
                        { method: "post", action: "/?index" },
                      )
                    }
                  />
                ))}

                {!locked && (
                  <button
                    type="button"
                    onClick={() => setPanel({ mode: "new", date: d })}
                    className="group/new flex min-h-14 flex-1 flex-col justify-start text-left"
                    aria-label={`Neuer Eintrag am ${formatDayHeader(d)}`}
                  >
                    <span className="text-button-14 flex h-12 items-center justify-center gap-1.5 rounded-medium bg-blue-700 text-white opacity-0 shadow-md transition-opacity group-hover/new:opacity-100 group-focus-visible/new:opacity-100">
                      <PlusIcon size={14} />
                      Neuer Eintrag
                    </span>
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {panel && (panel.mode === "new" || editingEntry) && (
        <EntryPanel
          key={panel.mode === "edit" ? panel.id : `new-${panel.date}`}
          state={panel}
          entry={editingEntry}
          userId={person}
          projects={projects}
          recentProjectIds={recentProjectIds}
          tags={tags}
          locked={isLocked(editingEntry?.date ?? (panel.mode === "new" ? panel.date : date))}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
