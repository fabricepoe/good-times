import { useEffect, useState } from "react";
import { data, Link, useFetcher, useSearchParams } from "react-router";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "~/components/icons";
import { ErrorBox, Field, PageHeader, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { addDays, formatRange, isIsoDate, isoWeek, startOfWeek, todayInBerlin } from "~/lib/dates";
import { formatDurationPadded } from "~/lib/format";
import { minutesToHoursInput } from "~/lib/money";
import { handlePeopleAction, listPeopleAndTeams, PeopleError } from "~/lib/people.server";
import type { Route } from "./+types/people";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Mitarbeiter & Teams – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const param = new URL(request.url).searchParams.get("woche");
  const today = todayInBerlin();
  const from = startOfWeek(isIsoDate(param) ? param : today);
  const to = addDays(from, 6);
  const { users, teams } = await listPeopleAndTeams(getDb(), { from, to });
  return {
    users,
    teams,
    canManage: user.role === "admin",
    currentUserId: user.id,
    week: { from, to, isCurrent: from === startOfWeek(today), number: isoWeek(from) },
  };
}

/** Spalten der Mitarbeitertabelle. */
const GRID = "grid min-w-[1100px] grid-cols-[1.3fr_1.6fr_6.5rem_1.2fr_6rem_6rem_9rem_13.5rem] gap-4";

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  try {
    await handlePeopleAction(getDb(), user, await request.formData());
    return { ok: true as const };
  } catch (error) {
    if (error instanceof PeopleError) return data({ ok: false as const, error: error.message }, { status: 400 });
    throw error;
  }
}

type Data = Route.ComponentProps["loaderData"];
type UserRow = Data["users"][number];
type TeamRow = Data["teams"][number];

export default function PeoplePage({ loaderData }: Route.ComponentProps) {
  const { users, teams, canManage, currentUserId, week } = loaderData;
  const [params] = useSearchParams();
  const tab = params.get("tab") === "teams" ? "teams" : "mitarbeiter";
  const [newUser, setNewUser] = useState(false);
  const [newTeam, setNewTeam] = useState(false);
  const activeTeams = teams.filter((t) => !t.archived);
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";

  return (
    <div>
      <PageHeader
        title="Mitarbeiter & Teams"
        actions={
          canManage &&
          (tab === "teams" ? (
            <button type="button" onClick={() => setNewTeam(true)} className={btn.primary}>
              <PlusIcon size={14} />
              Neues Team
            </button>
          ) : (
            <button type="button" onClick={() => setNewUser(true)} className={btn.primary}>
              <PlusIcon size={14} />
              Neuer Mitarbeiter
            </button>
          ))
        }
      >
        <nav className="-mb-px flex gap-1" aria-label="Bereiche">
          {(
            [
              ["mitarbeiter", "Mitarbeiter", users.filter((u) => u.active).length],
              ["teams", "Teams", teams.filter((t) => !t.archived).length],
            ] as const
          ).map(([key, label, count]) => (
            <Link
              key={key}
              to={key === "teams" ? "?tab=teams" : week.isCurrent ? "?" : `?woche=${week.from}`}
              aria-current={tab === key ? "page" : undefined}
              className={`text-label-14 flex items-center gap-2 rounded-t-base border border-b-0 px-4 py-2.5 ${
                tab === key
                  ? "border-gray-alpha-400 bg-background-100 font-medium text-gray-1000"
                  : "border-transparent text-gray-900 hover:text-gray-1000"
              }`}
            >
              {label}
              <span className="text-label-12 rounded-full bg-gray-200 px-1.5 text-gray-900">{count}</span>
            </Link>
          ))}
        </nav>
      </PageHeader>

      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-8 py-6">
        {!canManage && (
          <p className="text-copy-14 text-gray-900">Anlegen und Bearbeiten können nur Admins.</p>
        )}

        {/* Mitarbeiter */}
        {tab === "mitarbeiter" && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-heading-20">Mitarbeiter</h2>
            <div className="flex items-center gap-2">
              <span className="text-label-14 text-gray-900">
                KW {week.number} · {formatRange(week.from, week.to)}
              </span>
              <Link
                to={`?woche=${addDays(week.from, -7)}`}
                aria-label="Vorherige Woche"
                className="flex size-8 items-center justify-center rounded-base border border-gray-alpha-400 hover:bg-gray-100"
              >
                <ChevronLeftIcon />
              </Link>
              <Link
                to={`?woche=${addDays(week.from, 7)}`}
                aria-label="Nächste Woche"
                className="flex size-8 items-center justify-center rounded-base border border-gray-alpha-400 hover:bg-gray-100"
              >
                <ChevronRightIcon />
              </Link>
              {!week.isCurrent && (
                <Link to="?" className={btn.ghost}>
                  Diese Woche
                </Link>
              )}
            </div>
          </div>
          {newUser && (
            <div className="mt-3">
              <UserEditor teams={activeTeams} onDone={() => setNewUser(false)} />
            </div>
          )}
          {/* Bei schmalem Fenster horizontal scrollen statt quetschen. */}
          <div className="material-base mt-3 divide-y divide-gray-alpha-400 overflow-x-auto">
            <div className={`${GRID} text-label-13 bg-background-200 px-4 py-3 text-gray-900`}>
              <span>Name</span>
              <span>E-Mail</span>
              <span>Rolle</span>
              <span>Teams</span>
              <span className="text-right">Wochenkapazität</span>
              <span className="text-right">Erfasst</span>
              <span>Auslastung</span>
              <span />
            </div>
            {users.map((u) => (
              <UserListRow
                key={u.id}
                user={u}
                teams={activeTeams}
                teamName={teamName}
                canManage={canManage}
                isSelf={u.id === currentUserId}
              />
            ))}
          </div>
        </section>
        )}

        {/* Teams */}
        {tab === "teams" && (
        <section>
          <h2 className="text-heading-20">Teams</h2>
          <p className="text-copy-14 mt-1 text-gray-900">
            Wird ein Team einem Projekt zugewiesen, sind alle Team-Mitglieder automatisch im Projekt.
          </p>
          {newTeam && (
            <div className="mt-3">
              <TeamEditor users={users.filter((u) => u.active)} onDone={() => setNewTeam(false)} />
            </div>
          )}
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {teams.map((t) => (
              <TeamCard key={t.id} team={t} users={users} canManage={canManage} />
            ))}
            {teams.length === 0 && (
              <p className="text-copy-14 material-base px-4 py-8 text-center text-gray-900 md:col-span-2">
                Noch keine Teams angelegt.
              </p>
            )}
          </div>
        </section>
        )}
      </div>
    </div>
  );
}

function UserListRow({
  user,
  teams,
  teamName,
  canManage,
  isSelf,
}: {
  user: UserRow;
  teams: TeamRow[];
  teamName: (id: string) => string;
  canManage: boolean;
  isSelf: boolean;
}) {
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <div className="p-3">
        <UserEditor user={user} teams={teams} onDone={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div className={`${GRID} items-center px-4 py-3 ${user.active ? "" : "opacity-60"}`}>
      <span className="text-label-14 font-medium">
        {user.name}
        {isSelf && <span className="font-normal text-gray-900"> (du)</span>}
        {!user.active && (
          <span className="text-label-12 ml-2 rounded-full bg-gray-200 px-2 py-0.5 font-normal text-gray-900">deaktiviert</span>
        )}
      </span>
      <span className="text-label-14 truncate text-gray-900">{user.email}</span>
      <span className="text-label-14">{user.role === "admin" ? "Admin" : "Mitarbeiter"}</span>
      <span className="flex flex-wrap gap-1">
        {user.teamIds.map((id) => (
          <span key={id} className="text-label-12 rounded-full border border-gray-alpha-400 px-2 py-0.5">
            {teamName(id)}
          </span>
        ))}
        {user.teamIds.length === 0 && <span className="text-label-13 text-gray-700">—</span>}
      </span>
      <span className="text-label-14-mono text-right font-medium">{formatDurationPadded(user.weeklyCapacityMinutes)}</span>
      <span className="text-label-14-mono text-right font-medium">{formatDurationPadded(user.loggedMinutes)}</span>
      <CapacityBar logged={user.loggedMinutes} capacity={user.weeklyCapacityMinutes} />
      <span className="flex justify-end gap-1">
        {canManage && (
          <>
            <button type="button" onClick={() => setEditing(true)} className={btn.ghost}>
              Bearbeiten
            </button>
            {!isSelf && (
              <fetcher.Form method="post">
                <input type="hidden" name="id" value={user.id} />
                <button type="submit" name="intent" value={user.active ? "deactivate-user" : "activate-user"} className={btn.ghost}>
                  {user.active ? "Deaktivieren" : "Aktivieren"}
                </button>
              </fetcher.Form>
            )}
          </>
        )}
      </span>
      {fetcher.data && !fetcher.data.ok && (
        <div className="col-span-8">
          <ErrorBox>{fetcher.data.error}</ErrorBox>
        </div>
      )}
    </div>
  );
}

function UserEditor({ user, teams, onDone }: { user?: UserRow; teams: TeamRow[]; onDone: () => void }) {
  const fetcher = useFetcher<typeof action>();
  useDoneOnSuccess(fetcher, onDone);

  return (
    <fetcher.Form method="post" className="material-small flex flex-col gap-4 p-4">
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_12rem_9rem]">
        <Field label="Name">
          <input name="name" defaultValue={user?.name ?? ""} required autoFocus className={input} />
        </Field>
        <Field label="E-Mail">
          <input name="email" type="email" defaultValue={user?.email ?? ""} required className={input} />
        </Field>
        <Field label="Rolle">
          <select name="role" defaultValue={user?.role ?? "member"} className={input}>
            <option value="member">Mitarbeiter</option>
            <option value="admin">Admin</option>
          </select>
        </Field>
        <Field label="Wochenstunden">
          <span className="relative block">
            <input
              name="weeklyHours"
              inputMode="decimal"
              required
              defaultValue={minutesToHoursInput(user?.weeklyCapacityMinutes ?? 2400)}
              aria-label="Wochenstunden"
              className={`${input} pr-8 text-right font-mono`}
            />
            <span className="text-label-13 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-gray-700">h</span>
          </span>
        </Field>
      </div>
      <Field label="Teams">
        <span className="flex flex-wrap gap-1.5">
          {teams.map((t) => (
            <CheckChip key={t.id} name="teamId" value={t.id} label={t.name} defaultChecked={user?.teamIds.includes(t.id) ?? false} />
          ))}
          {teams.length === 0 && <span className="text-copy-13 text-gray-900">Noch keine Teams angelegt.</span>}
        </span>
      </Field>
      <div className="flex gap-2">
        <button type="submit" name="intent" value={user ? "update-user" : "create-user"} disabled={fetcher.state !== "idle"} className={btn.primary}>
          {user ? "Speichern" : "Anlegen"}
        </button>
        <button type="button" onClick={onDone} className={btn.ghost}>
          Abbrechen
        </button>
      </div>
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </fetcher.Form>
  );
}

function TeamCard({ team, users, canManage }: { team: TeamRow; users: UserRow[]; canManage: boolean }) {
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);
  const members = users.filter((u) => team.memberIds.includes(u.id));

  if (editing) {
    return (
      <div className="md:col-span-2">
        <TeamEditor team={team} users={users.filter((u) => u.active || team.memberIds.includes(u.id))} onDone={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <section className={`material-base flex flex-col gap-3 p-4 ${team.archived ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-heading-16 flex items-center gap-2">
            {team.name}
            {team.archived && (
              <span className="text-label-12 rounded-full bg-gray-200 px-2 py-0.5 font-normal text-gray-900">archiviert</span>
            )}
          </h3>
          <p className="text-label-13 text-gray-900">
            {members.length} {members.length === 1 ? "Person" : "Personen"} · {team.projectCount}{" "}
            {team.projectCount === 1 ? "Projekt" : "Projekte"}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-1">
            <button type="button" onClick={() => setEditing(true)} className={btn.ghost}>
              Bearbeiten
            </button>
            <fetcher.Form method="post">
              <input type="hidden" name="id" value={team.id} />
              <button type="submit" name="intent" value={team.archived ? "unarchive-team" : "archive-team"} className={btn.ghost}>
                {team.archived ? "Wiederherstellen" : "Archivieren"}
              </button>
            </fetcher.Form>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {members.map((u) => (
          <span key={u.id} className={`text-label-13 rounded-full border border-gray-alpha-400 px-2.5 py-0.5 ${u.active ? "" : "line-through"}`}>
            {u.name}
          </span>
        ))}
        {members.length === 0 && <span className="text-copy-13 text-gray-900">Noch keine Mitglieder.</span>}
      </div>
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </section>
  );
}

function TeamEditor({ team, users, onDone }: { team?: TeamRow; users: UserRow[]; onDone: () => void }) {
  const fetcher = useFetcher<typeof action>();
  useDoneOnSuccess(fetcher, onDone);

  return (
    <fetcher.Form method="post" className="material-small flex flex-col gap-4 p-4">
      {team && <input type="hidden" name="id" value={team.id} />}
      <Field label="Teamname">
        <input name="name" defaultValue={team?.name ?? ""} required autoFocus placeholder="z. B. Design" className={`${input} max-w-sm`} />
      </Field>
      <Field label="Mitglieder">
        <span className="flex flex-wrap gap-1.5">
          {users.map((u) => (
            <CheckChip key={u.id} name="memberId" value={u.id} label={u.name} defaultChecked={team?.memberIds.includes(u.id) ?? false} />
          ))}
        </span>
      </Field>
      <div className="flex gap-2">
        <button type="submit" name="intent" value={team ? "update-team" : "create-team"} disabled={fetcher.state !== "idle"} className={btn.primary}>
          {team ? "Speichern" : "Anlegen"}
        </button>
        <button type="button" onClick={onDone} className={btn.ghost}>
          Abbrechen
        </button>
      </div>
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </fetcher.Form>
  );
}

/** Auswahl-Chip mit echter Checkbox (für Teams bzw. Mitglieder). */
function CheckChip({ name, value, label, defaultChecked }: { name: string; value: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="text-label-13 cursor-pointer">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="flex h-7 items-center rounded-full border border-gray-alpha-400 px-3 hover:bg-gray-100 peer-checked:border-gray-1000 peer-checked:bg-gray-1000 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-700">
        {label}
      </span>
    </label>
  );
}

function useDoneOnSuccess(fetcher: ReturnType<typeof useFetcher<typeof action>>, onDone: () => void) {
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);
}

/** Auslastung der Woche; mehr als die Kapazität wird rot mit Überstunden angezeigt. */
function CapacityBar({ logged, capacity }: { logged: number; capacity: number }) {
  const over = logged - capacity;
  const percent = capacity > 0 ? (logged / capacity) * 100 : logged > 0 ? Infinity : 0;
  const isOver = over > 0;
  return (
    <span className="flex flex-col gap-1" title={`${Math.round(Number.isFinite(percent) ? percent : 100)} % der Wochenkapazität`}>
      <span className="h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
        <span
          className={`block h-full rounded-full ${isOver ? "bg-red-700" : "bg-green-700"}`}
          style={{ width: `${Math.min(100, Number.isFinite(percent) ? percent : 100)}%` }}
        />
      </span>
      {isOver && (
        <span className="text-label-12-mono text-red-900" title="Über der Wochenkapazität">
          +{formatDurationPadded(over)}
        </span>
      )}
    </span>
  );
}
