import { useMemo, useState } from "react";
import { data, Link, useFetcher, useNavigate, useSearchParams } from "react-router";

import { EntryBlock, entryMinutes } from "~/components/entry-block";
import { EntryPanel, type PanelState } from "~/components/entry-panel";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, LockIcon, PlusIcon } from "~/components/icons";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import {
  addDays,
  addMonths,
  formatDayHeader,
  formatMonth,
  monthGridDays,
  formatRange,
  isIsoDate,
  todayInBerlin,
  weekDays,
} from "~/lib/dates";
import { colorDot } from "~/lib/colors";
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
  readEntryInput,
  resizeEntry,
  startTimer,
  stopTimer,
  updateEntry,
} from "~/lib/time-entries.server";
import { listActiveTags } from "~/lib/tags.server";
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
  const ansicht = url.searchParams.get("ansicht");
  const view: "day" | "week" | "month" = ansicht === "tag" ? "day" : ansicht === "monat" ? "month" : "week";
  const days = view === "week" ? weekDays(date) : view === "month" ? monthGridDays(date) : [date];

  const people = user.role === "admin" ? await listActiveUsers(db) : [];
  const personParam = url.searchParams.get("person");
  const person =
    user.role === "admin" && personParam && people.some((p) => p.id === personParam)
      ? personParam
      : user.id;

  const tags = await listActiveTags(db);
  const [entries, projects, recentProjectIds, lockedUntil] = await Promise.all([
    listEntries(db, person, days[0], days[days.length - 1]),
    listBookableProjects(db, person, tags),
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
  // Monatsansicht: nur Tage des Monats zählen, nicht die angrenzenden Wochen.
  const rangeTotal = totalFor(view === "month" ? entries.filter((e) => e.date.startsWith(date.slice(0, 7))) : entries);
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
  const prevDate = view === "month" ? addMonths(date, -1) : addDays(date, -step);
  const nextDate = view === "month" ? addMonths(date, 1) : addDays(date, step);
  const editingEntry = panel?.mode === "edit" ? entries.find((e) => e.id === panel.id) : undefined;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Werkzeugleiste */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-gray-alpha-400 bg-background-100 px-6 py-3">
        <div className="flex rounded-base bg-gray-100 p-0.5">
          {(
            [
              ["tag", "Tag", "day"],
              ["woche", "Woche", "week"],
              ["monat", "Monat", "month"],
            ] as const
          ).map(([key, label, v]) => {
            const active = view === v;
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
        </div>

        <div className="flex items-center">
          <Link
            to={href({ datum: prevDate })}
            aria-label="Zurück"
            className="flex size-8 items-center justify-center rounded-l-base border border-gray-alpha-400 hover:bg-gray-100"
          >
            <ChevronLeftIcon />
          </Link>
          <Link
            to={href({ datum: nextDate })}
            aria-label="Weiter"
            className="-ml-px flex size-8 items-center justify-center border border-gray-alpha-400 hover:bg-gray-100"
          >
            <ChevronRightIcon />
          </Link>
          <span className="text-label-14 -ml-px flex h-8 items-center gap-2 rounded-r-base border border-gray-alpha-400 px-3">
            <CalendarIcon size={14} />
            {view === "month" ? formatMonth(date) : formatRange(days[0], days[days.length - 1])}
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
          title={view === "week" ? "Summe der Woche" : view === "month" ? "Summe des Monats" : "Summe des Tages"}
          suppressHydrationWarning
        >
          {formatDuration(rangeTotal)}
        </span>

        {people.length > 0 && (
          <select
            aria-label="Person"
            value={person}
            onChange={(e) => navigate(href({ person: e.currentTarget.value }))}
            className="text-label-14 ml-auto h-8 rounded-base border border-gray-alpha-400 bg-background-100 hover:bg-gray-100"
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

      {view === "month" && (
        <MonthGrid
          days={days}
          month={date.slice(0, 7)}
          today={today}
          entriesByDay={entriesByDay}
          now={now}
          isLocked={isLocked}
          dayHref={(d) => href({ ansicht: "tag", datum: d })}
        />
      )}

      {/* Tagesspalten */}
      {view !== "month" && (
      <div className={`grid flex-1 ${view === "week" ? "grid-cols-7" : "max-w-xl grid-cols-1"}`}>
        {days.map((d) => {
          const list = entriesByDay.get(d) ?? [];
          const locked = isLocked(d);
          return (
            <section
              key={d}
              className={`flex min-w-0 flex-col border-r border-gray-alpha-400 ${d === today ? "bg-blue-100" : ""}`}
            >
              <div
                className={`sticky top-[57px] z-10 border-b border-gray-alpha-400 px-3 py-2 ${
                  d === today ? "bg-blue-100" : "bg-background-100"
                }`}
              >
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
      )}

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

type DayEntries = Map<string, Route.ComponentProps["loaderData"]["entries"]>;

/** Monatsansicht: kompakte Tageszellen mit Summe und Projekten (PRD 3.1). */
function MonthGrid({
  days,
  month,
  today,
  entriesByDay,
  now,
  isLocked,
  dayHref,
}: {
  days: string[];
  month: string;
  today: string;
  entriesByDay: DayEntries;
  now: number;
  isLocked: (d: string) => boolean;
  dayHref: (d: string) => string;
}) {
  const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  return (
    <div className="flex flex-1 flex-col">
      <div className="grid grid-cols-7 border-b border-gray-alpha-400">
        {weekdays.map((w) => (
          <div key={w} className="text-label-12 px-3 py-2 text-gray-900 uppercase">
            {w}
          </div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-7">
        {days.map((d) => {
          const list = entriesByDay.get(d) ?? [];
          const inMonth = d.startsWith(month);
          const total = list.reduce((sum, e) => sum + entryMinutes(e, now), 0);
          // Pro Projekt zusammenfassen, größte zuerst.
          const byProject = new Map<string, { name: string; color: string; minutes: number }>();
          for (const e of list) {
            const p = byProject.get(e.projectId) ?? {
              name: e.projectName,
              color: e.color,
              minutes: 0,
            };
            p.minutes += entryMinutes(e, now);
            byProject.set(e.projectId, p);
          }
          const projects = [...byProject.values()].sort((a, b) => b.minutes - a.minutes);
          return (
            <Link
              key={d}
              to={dayHref(d)}
              className={`flex min-h-28 flex-col gap-1 border-r border-b border-gray-alpha-400 p-2 hover:bg-gray-100 ${
                d === today ? "bg-blue-100" : inMonth ? "" : "bg-background-200 text-gray-700"
              } ${isLocked(d) ? "bg-gray-100" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-label-13 flex size-6 items-center justify-center rounded-full ${
                    d === today ? "bg-blue-700 font-medium text-white" : ""
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
                {isLocked(d) && <LockIcon size={12} className="text-gray-900" aria-label="gesperrt" />}
                {total > 0 && (
                  <span className="text-label-13-mono font-medium" suppressHydrationWarning>
                    {formatDuration(total)}
                  </span>
                )}
              </div>
              {projects.slice(0, 3).map((p) => (
                <span key={p.name} className="text-label-12 flex items-center gap-1.5">
                  <span className={`size-2 shrink-0 rounded-full ${colorDot(p.color)}`} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-label-12-mono shrink-0 text-gray-900" suppressHydrationWarning>
                    {formatDuration(p.minutes)}
                  </span>
                </span>
              ))}
              {projects.length > 3 && (
                <span className="text-label-12 text-gray-900">+{projects.length - 3} weitere</span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
