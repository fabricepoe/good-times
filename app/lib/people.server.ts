import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getDb, schema } from "~/db";
import type { CurrentUser } from "~/lib/auth.server";

const { projectMembers, projectTeams, teamMembers, teams, users } = schema;

type Db = ReturnType<typeof getDb>;

export class PeopleError extends Error {}

/* -------------------------------------------------------------------------- */
/* Projekt-Mitglieder aus Teams ableiten                                      */
/* -------------------------------------------------------------------------- */

/** Aktive Mitglieder der aktiven Teams eines Projekts. */
export async function teamUserIdsForProject(db: Db, projectId: string) {
  const rows = await db
    .selectDistinct({ userId: teamMembers.userId })
    .from(projectTeams)
    .innerJoin(teams, eq(projectTeams.teamId, teams.id))
    .innerJoin(teamMembers, eq(teamMembers.teamId, teams.id))
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(eq(projectTeams.projectId, projectId), isNull(teams.archivedAt), eq(users.active, true)));
  return rows.map((r) => r.userId);
}

/**
 * Gleicht die Projekt-Mitglieder mit den Teams ab: Team-Mitglieder kommen
 * hinzu (direct = false), wer nur über ein Team drin war und es verlassen hat,
 * fliegt raus. Einzeln zugewiesene Personen bleiben unberührt.
 */
export async function syncProjectMembers(db: Db, projectId: string) {
  const teamUsers = new Set(await teamUserIdsForProject(db, projectId));
  const existing = await db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId));
  const existingIds = new Set(existing.map((m) => m.userId));

  const toAdd = [...teamUsers].filter((id) => !existingIds.has(id));
  if (toAdd.length > 0) {
    await db.insert(projectMembers).values(toAdd.map((userId) => ({ projectId, userId, direct: false })));
  }
  const toRemove = existing.filter((m) => !m.direct && !teamUsers.has(m.userId)).map((m) => m.userId);
  if (toRemove.length > 0) {
    await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), inArray(projectMembers.userId, toRemove)));
  }
}

async function syncProjectsOfTeams(db: Db, teamIds: string[]) {
  if (teamIds.length === 0) return;
  const rows = await db
    .selectDistinct({ projectId: projectTeams.projectId })
    .from(projectTeams)
    .where(inArray(projectTeams.teamId, teamIds));
  for (const r of rows) await syncProjectMembers(db, r.projectId);
}

/* -------------------------------------------------------------------------- */
/* Lesen                                                                      */
/* -------------------------------------------------------------------------- */

export async function listPeopleAndTeams(db: Db) {
  const projectCount = sql<number>`(select count(*) from ${projectTeams} pt where pt.team_id = "teams"."id")`;
  const [userRows, teamRows, links] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active })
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

function assertAdmin(actor: CurrentUser) {
  if (actor.role !== "admin") throw new PeopleError("Nur Admins können Mitarbeiter und Teams verwalten.");
}

function requiredText(form: FormData, key: string, label: string, max = 200) {
  const v = String(form.get(key) ?? "").trim();
  if (!v) throw new PeopleError(`Bitte ${label} eingeben.`);
  if (v.length > max) throw new PeopleError(`${label} ist zu lang.`);
  return v;
}

async function setUserTeams(db: Db, userId: string, teamIds: string[]) {
  const before = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId));
  await db.delete(teamMembers).where(eq(teamMembers.userId, userId));
  if (teamIds.length > 0) await db.insert(teamMembers).values(teamIds.map((teamId) => ({ teamId, userId })));
  await syncProjectsOfTeams(db, [...new Set([...before.map((b) => b.teamId), ...teamIds])]);
}

async function setTeamMembers(db: Db, teamId: string, userIds: string[]) {
  await db.delete(teamMembers).where(eq(teamMembers.teamId, teamId));
  if (userIds.length > 0) await db.insert(teamMembers).values(userIds.map((userId) => ({ teamId, userId })));
  await syncProjectsOfTeams(db, [teamId]);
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
      await assertUniqueEmail(db, email, intent === "update-user" ? id : undefined);
      let userId = id;
      if (intent === "create-user") {
        const [row] = await db.insert(users).values({ name, email, role }).returning({ id: users.id });
        userId = row.id;
      } else {
        const existing = await db.select().from(users).where(eq(users.id, id)).get();
        if (!existing) throw new PeopleError("Diese Person existiert nicht mehr.");
        if (existing.role === "admin" && role !== "admin") await assertAnotherActiveAdmin(db, id);
        await db.update(users).set({ name, email, role }).where(eq(users.id, id));
      }
      await setUserTeams(db, userId, teamIds);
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
      await db.update(users).set({ active: intent === "activate-user" }).where(eq(users.id, id));
      // Team-Zuweisungen in Projekten neu berechnen (deaktivierte fallen aus Teams heraus).
      const memberships = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, id));
      await syncProjectsOfTeams(db, memberships.map((m) => m.teamId));
      return;
    }
    case "create-team":
    case "update-team": {
      const name = requiredText(form, "name", "einen Teamnamen", 80);
      await assertUniqueTeam(db, name, intent === "update-team" ? id : undefined);
      let teamId = id;
      if (intent === "create-team") {
        const [row] = await db.insert(teams).values({ name }).returning({ id: teams.id });
        teamId = row.id;
      } else {
        await db.update(teams).set({ name }).where(eq(teams.id, id));
      }
      await setTeamMembers(db, teamId, memberIds);
      return;
    }
    case "archive-team":
    case "unarchive-team": {
      await db
        .update(teams)
        .set({ archivedAt: intent === "archive-team" ? new Date() : null })
        .where(eq(teams.id, id));
      await syncProjectsOfTeams(db, [id]);
      return;
    }
    default:
      throw new PeopleError("Unbekannte Aktion.");
  }
}
