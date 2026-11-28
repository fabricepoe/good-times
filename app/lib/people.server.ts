import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getDb, schema } from "~/db";
import { isUniqueViolation, runBatch } from "~/db/batch";
import type { CurrentUser } from "~/lib/auth.server";
import { parseHoursToMinutes } from "~/lib/money";

const { projectTeams, teamMembers, teams, timeEntries, users } = schema;

type Db = ReturnType<typeof getDb>;

export class PeopleError extends Error {}

/* -------------------------------------------------------------------------- */
/* Projekt-Mitglieder aus Teams ableiten                                      */
/* -------------------------------------------------------------------------- */

/** Aktive Mitglieder der angegebenen (aktiven) Teams. */
export async function teamUserIdsForTeams(db: Db, teamIds: string[]) {
  if (teamIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ userId: teamMembers.userId })
    .from(teamMembers)
    .innerJoin(teams, eq(teamMembers.teamId, teams.id))
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(inArray(teamMembers.teamId, teamIds), isNull(teams.archivedAt), eq(users.active, true)));
  return rows.map((r) => r.userId);
}

/**
 * Zwei Anweisungen, die ALLE Projekte mit ihren Teams abgleichen – unabhängig
 * davon, wie viele Projekte betroffen sind (kein Abfrage-Limit-Problem):
 * 1. Aktive Mitglieder aktiver Projekt-Teams hinzufügen (direct = false).
 * 2. Nur-über-Team-Zugewiesene entfernen, die kein passendes Team mehr haben
 *    (nur aktive Personen – Zuordnungen Deaktivierter bleiben ausgeblendet erhalten).
 * Einzeln Zugewiesene (direct = true) bleiben unberührt.
 */
export function teamSyncStatements(db: Db) {
  return [
    db.run(sql`
      INSERT OR IGNORE INTO project_members (project_id, user_id, direct)
      SELECT DISTINCT pt.project_id, tm.user_id, 0
      FROM project_teams pt
      JOIN teams t ON t.id = pt.team_id AND t.archived_at IS NULL
      JOIN team_members tm ON tm.team_id = t.id
      JOIN users u ON u.id = tm.user_id AND u.active = 1
    `),
    db.run(sql`
      DELETE FROM project_members
      WHERE direct = 0
        -- Deaktivierte bleiben (ausgeblendet) erhalten, damit ihre Sätze für alte Einträge gelten.
        AND EXISTS (SELECT 1 FROM users u0 WHERE u0.id = project_members.user_id AND u0.active = 1)
        AND NOT EXISTS (
        SELECT 1
        FROM project_teams pt
        JOIN teams t ON t.id = pt.team_id AND t.archived_at IS NULL
        JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = project_members.user_id
        JOIN users u ON u.id = tm.user_id AND u.active = 1
        WHERE pt.project_id = project_members.project_id
      )
    `),
  ];
}

/* -------------------------------------------------------------------------- */
/* Lesen                                                                      */
/* -------------------------------------------------------------------------- */

/** Mitarbeiter und Teams; `week` = Zeitraum für die erfassten Stunden (Mo–So). */
export async function listPeopleAndTeams(db: Db, week: { from: string; to: string }) {
  const projectCount = sql<number>`(select count(*) from ${projectTeams} pt where pt.team_id = "teams"."id")`;
  const loggedMinutes = sql<number>`(select coalesce(sum(te.duration_minutes), 0) from ${timeEntries} te where te.user_id = "users"."id" and te.date between ${week.from} and ${week.to})`;
  const [userRows, teamRows, links] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        active: users.active,
        weeklyCapacityMinutes: users.weeklyCapacityMinutes,
        loggedMinutes,
      })
      .from(users)
      .orderBy(asc(users.name)),
    db
      .select({ id: teams.id, name: teams.name, archivedAt: teams.archivedAt, projectCount })
      .from(teams)
      .orderBy(asc(teams.name)),
    db.select().from(teamMembers),
  ]);
  return {
    users: userRows.map((u) => ({
      ...u,
      loggedMinutes: Number(u.loggedMinutes),
      teamIds: links.filter((l) => l.userId === u.id).map((l) => l.teamId),
    })),
    teams: teamRows.map((t) => ({
      id: t.id,
      name: t.name,
      archived: t.archivedAt !== null,
      projectCount: Number(t.projectCount),
      memberIds: links.filter((l) => l.teamId === t.id).map((l) => l.userId),
    })),
  };
}

/** Aktive Teams mit ihren aktiven Mitgliedern – für die Projekt-Zuweisung. */
export async function listTeamsForAssignment(db: Db) {
  const [teamRows, links] = await Promise.all([
    db.select({ id: teams.id, name: teams.name }).from(teams).where(isNull(teams.archivedAt)).orderBy(asc(teams.name)),
    db
      .select({ teamId: teamMembers.teamId, userId: teamMembers.userId })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .where(eq(users.active, true)),
  ]);
  return teamRows.map((t) => ({ ...t, memberIds: links.filter((l) => l.teamId === t.id).map((l) => l.userId) }));
}

/* -------------------------------------------------------------------------- */
/* Schreiben (nur Admins, PRD 3.9)                                            */
/* -------------------------------------------------------------------------- */

/** Verletzt ein paralleler Vorgang eine Eindeutigkeitsregel, freundlich melden statt Fehler 500. */
async function uniqueGuard(message: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error) {
    if (isUniqueViolation(error)) throw new PeopleError(message);
    throw error;
  }
}

function assertAdmin(actor: CurrentUser) {
  if (actor.role !== "admin") throw new PeopleError("Nur Admins können Mitarbeiter und Teams verwalten.");
}

function requiredText(form: FormData, key: string, label: string, max = 200) {
  const v = String(form.get(key) ?? "").trim();
  if (!v) throw new PeopleError(`Bitte ${label} eingeben.`);
  if (v.length > max) throw new PeopleError(`${label} ist zu lang.`);
  return v;
}

/** Team-Zuordnung einer Person ersetzen (für einen Batch). */
function userTeamStatements(db: Db, userId: string, teamIds: string[]) {
  return [
    db.delete(teamMembers).where(eq(teamMembers.userId, userId)),
    teamIds.length > 0 && db.insert(teamMembers).values(teamIds.map((teamId) => ({ teamId, userId }))),
  ];
}

/** Mitglieder eines Teams ersetzen (für einen Batch). */
function teamMemberStatements(db: Db, teamId: string, userIds: string[]) {
  return [
    db.delete(teamMembers).where(eq(teamMembers.teamId, teamId)),
    userIds.length > 0 && db.insert(teamMembers).values(userIds.map((userId) => ({ teamId, userId }))),
  ];
}

async function assertUniqueEmail(db: Db, email: string, exceptId?: string) {
  const existing = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = lower(${email})`).get();
  if (existing && existing.id !== exceptId) throw new PeopleError(`Die E-Mail ${email} ist schon vergeben.`);
}

async function assertUniqueTeam(db: Db, name: string, exceptId?: string) {
  const existing = await db.select({ id: teams.id }).from(teams).where(sql`lower(${teams.name}) = lower(${name})`).get();
  if (existing && existing.id !== exceptId) throw new PeopleError(`Ein Team „${name}“ gibt es schon.`);
}

async function assertAnotherActiveAdmin(db: Db, userId: string) {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true)));
  if (!admins.some((a) => a.id !== userId)) {
    throw new PeopleError("Es muss mindestens ein aktiver Admin bleiben.");
  }
}

async function validIds(db: Db, table: typeof teams | typeof users, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: table.id }).from(table).where(inArray(table.id, ids));
  return rows.map((r) => r.id);
}

export async function handlePeopleAction(db: Db, actor: CurrentUser, form: FormData) {
  assertAdmin(actor);
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");
  const teamIds = await validIds(db, teams, [...new Set(form.getAll("teamId").map(String))]);
  const memberIds = await validIds(db, users, [...new Set(form.getAll("memberId").map(String))]);

  switch (intent) {
    case "create-user":
    case "update-user": {
      const name = requiredText(form, "name", "einen Namen");
      const email = requiredText(form, "email", "eine E-Mail-Adresse").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PeopleError("Bitte eine gültige E-Mail-Adresse eingeben.");
      const role = form.get("role") === "admin" ? "admin" : "member";
      const capacity = parseHoursToMinutes(String(form.get("weeklyHours") ?? ""));
      if (capacity === null || Number.isNaN(capacity) || capacity < 0 || capacity > 168 * 60) {
        throw new PeopleError("Bitte die Wochenstunden angeben, z. B. 40 oder 37,5.");
      }
      await assertUniqueEmail(db, email, intent === "update-user" ? id : undefined);
      if (intent === "create-user") {
        const userId = crypto.randomUUID();
        await uniqueGuard("Die E-Mail ist schon vergeben.", () =>
          runBatch(db, [
            db.insert(users).values({ id: userId, name, email, role, weeklyCapacityMinutes: capacity }),
            ...userTeamStatements(db, userId, teamIds),
            ...teamSyncStatements(db),
          ]),
        );
      } else {
        const existing = await db.select().from(users).where(eq(users.id, id)).get();
        if (!existing) throw new PeopleError("Diese Person existiert nicht mehr.");
        if (existing.role === "admin" && role !== "admin") await assertAnotherActiveAdmin(db, id);
        await uniqueGuard("Die E-Mail ist schon vergeben.", () =>
          runBatch(db, [
            db.update(users).set({ name, email, role, weeklyCapacityMinutes: capacity }).where(eq(users.id, id)),
            ...userTeamStatements(db, id, teamIds),
            ...teamSyncStatements(db),
          ]),
        );
      }
      return;
    }
    case "deactivate-user":
    case "activate-user": {
      const existing = await db.select().from(users).where(eq(users.id, id)).get();
      if (!existing) throw new PeopleError("Diese Person existiert nicht mehr.");
      if (intent === "deactivate-user") {
        if (id === actor.id) throw new PeopleError("Du kannst dich nicht selbst deaktivieren.");
        if (existing.role === "admin") await assertAnotherActiveAdmin(db, id);
      }
      // Deaktivierte fallen aus Team-Zuweisungen in Projekten heraus (und kommen beim Aktivieren zurück).
      await runBatch(db, [
        db.update(users).set({ active: intent === "activate-user" }).where(eq(users.id, id)),
        ...teamSyncStatements(db),
      ]);
      return;
    }
    case "create-team":
    case "update-team": {
      const name = requiredText(form, "name", "einen Teamnamen", 80);
      await assertUniqueTeam(db, name, intent === "update-team" ? id : undefined);
      const teamId = intent === "create-team" ? crypto.randomUUID() : id;
      await uniqueGuard(`Ein Team „${name}“ gibt es schon.`, () =>
        runBatch(db, [
          intent === "create-team"
            ? db.insert(teams).values({ id: teamId, name })
            : db.update(teams).set({ name }).where(eq(teams.id, id)),
          ...teamMemberStatements(db, teamId, memberIds),
          ...teamSyncStatements(db),
        ]),
      );
      return;
    }
    case "archive-team":
    case "unarchive-team": {
      await runBatch(db, [
        db.update(teams).set({ archivedAt: intent === "archive-team" ? new Date() : null }).where(eq(teams.id, id)),
        ...teamSyncStatements(db),
      ]);
      return;
    }
    default:
      throw new PeopleError("Unbekannte Aktion.");
  }
}

/* -------------------------------------------------------------------------- */
/* Eigenes Konto (Seite „Einstellungen“) – derselbe Datensatz wie unter        */
/* „Mitarbeiter & Teams“, Änderungen wirken überall.                          */
/* -------------------------------------------------------------------------- */

export async function getOwnAccount(db: Db, userId: string) {
  const user = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      weeklyCapacityMinutes: users.weeklyCapacityMinutes,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!user) return null;
  const teamRows = await db
    .select({ name: teams.name })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.userId, userId), isNull(teams.archivedAt)))
    .orderBy(asc(teams.name));
  return { ...user, teams: teamRows.map((t) => t.name) };
}

/** Name und E-Mail der angemeldeten Person ändern (Rolle/Teams nur über Admins). */
export async function updateOwnProfile(db: Db, actor: CurrentUser, form: FormData) {
  const name = requiredText(form, "name", "einen Namen");
  const email = requiredText(form, "email", "eine E-Mail-Adresse").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PeopleError("Bitte eine gültige E-Mail-Adresse eingeben.");
  await assertUniqueEmail(db, email, actor.id);
  await uniqueGuard("Die E-Mail ist schon vergeben.", async () => {
    await db.update(users).set({ name, email }).where(eq(users.id, actor.id));
  });
}

/**
 * „Account löschen“ = deaktivieren: Die Person kann sich nicht mehr anmelden,
 * verschwindet aus Auswahllisten und aus Team-Zuweisungen in Projekten.
 * Zeiteinträge bleiben mit Namen erhalten. Ein Admin kann sie reaktivieren.
 */
export async function deactivateOwnAccount(db: Db, actor: CurrentUser) {
  if (actor.role === "admin") await assertAnotherActiveAdmin(db, actor.id);
  await runBatch(db, [
    db.update(users).set({ active: false }).where(eq(users.id, actor.id)),
    ...teamSyncStatements(db),
  ]);
}
