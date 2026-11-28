import { useEffect, useState } from "react";
import { data, useFetcher } from "react-router";

import { PlusIcon } from "~/components/icons";
import { ErrorBox, Field, PageHeader, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { handlePeopleAction, listPeopleAndTeams, PeopleError } from "~/lib/people.server";
import type { Route } from "./+types/people";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Mitarbeiter & Teams – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { users, teams } = await listPeopleAndTeams(getDb());
  return { users, teams, canManage: user.role === "admin", currentUserId: user.id };
}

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
  const { users, teams, canManage, currentUserId } = loaderData;
  const [newUser, setNewUser] = useState(false);
  const [newTeam, setNewTeam] = useState(false);
  const activeTeams = teams.filter((t) => !t.archived);
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";

  return (
    <div>
      <PageHeader
        title="Mitarbeiter & Teams"
        actions={
          canManage && (
            <>
              <button type="button" onClick={() => setNewTeam(true)} className={btn.secondary}>
                <PlusIcon size={14} />
                Neues Team
              </button>
              <button type="button" onClick={() => setNewUser(true)} className={btn.primary}>
                <PlusIcon size={14} />
                Neuer Mitarbeiter
              </button>
            </>
          )
        }
      />

      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-8 py-6">
        {!canManage && (
          <p className="text-copy-14 text-gray-900">Anlegen und Bearbeiten können nur Admins.</p>
        )}

        {/* Mitarbeiter */}
        <section>
          <h2 className="text-heading-20">Mitarbeiter</h2>
          {newUser && (
            <div className="mt-3">
              <UserEditor teams={activeTeams} onDone={() => setNewUser(false)} />
            </div>
          )}
          <div className="material-base mt-3 divide-y divide-gray-alpha-400">
            <div className="text-label-13 grid grid-cols-[1.2fr_1.4fr_6rem_1.4fr_11rem] gap-4 bg-background-200 px-4 py-3 text-gray-900">
              <span>Name</span>
              <span>E-Mail</span>
              <span>Rolle</span>
              <span>Teams</span>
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

        {/* Teams */}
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
    <div className={`grid grid-cols-[1.2fr_1.4fr_6rem_1.4fr_11rem] items-center gap-4 px-4 py-3 ${user.active ? "" : "opacity-60"}`}>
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
        <div className="col-span-5">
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
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_12rem]">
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
