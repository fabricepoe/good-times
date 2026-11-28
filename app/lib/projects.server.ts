import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getDb, schema } from "~/db";
import type { CurrentUser } from "~/lib/auth.server";
import { PROJECT_COLORS } from "~/lib/colors";
import { amountCents, parseEuroToCents, parseHoursToMinutes } from "~/lib/money";
import { isForeignKeyViolation, runBatch } from "~/db/batch";
import { teamUserIdsForTeams } from "~/lib/people.server";

const { clients, projectMembers, projectTagCategories, projectTeams, projects, tagCategories, tags, teams, timeEntries, timeEntryTags, users } = schema;

type Db = ReturnType<typeof getDb>;

export class ProjectError extends Error {}

const CHUNK = 90;
function chunks<T>(items: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** Bearbeiten/Archivieren: Ersteller und Admins (PRD 3.4). */
export function canEditProject(actor: CurrentUser, project: { createdBy: string | null }) {
  return actor.role === "admin" || project.createdBy === actor.id;
}

/** Stundensätze, Beträge, Budgets: Admins und zugewiesene Mitarbeiter (PRD 2). */
export function canSeeMoney(actor: CurrentUser, isMember: boolean) {
  return actor.role === "admin" || isMember;
}

/* -------------------------------------------------------------------------- */
/* Projektliste                                                               */
/* -------------------------------------------------------------------------- */

export type ProjectFilters = {
  q: string;
  status: "active" | "archived";
  assigned: boolean;
  clientId: string;
  categoryId: string;
  budget: "" | "with" | "without" | "over";
};

export type ProjectRow = {
  id: string;
  name: string;
  externalId: string | null;
  color: string;
  clientId: string;
  clientName: string;
  isMember: boolean;
  canSeeMoney: boolean;
  loggedMinutes: number;
  budgetType: "none" | "hours" | "money";
  /** Budget, Verbrauch und Rest in der Einheit des Budgets (Minuten bzw. Cent). */
  budget: number | null;
  used: number | null;
  left: number | null;
  /** Verbrauch in Prozent (0–∞), null ohne Budget. */
  percent: number | null;
};

/** Grunddaten aller Projekte inkl. Summen (Minuten und Betrag in Cent). */
async function projectTotals(db: Db, actorId: string, projectIds?: string[]) {
  const loggedMinutes = sql<number>`coalesce(sum(${timeEntries.durationMinutes}), 0)`;
  // Wirksamer Satz pro Eintrag: Personensatz, sonst Projektsatz. Summe in "Cent × Minuten".
  const centMinutes = sql<number>`coalesce(sum(${timeEntries.durationMinutes} * coalesce(${projectMembers.hourlyRateCents}, ${projects.hourlyRateCents}, 0)), 0)`;
  const isMember = sql<number>`exists (select 1 from ${projectMembers} pm2 where pm2.project_id = "projects"."id" and pm2.user_id = ${actorId})`;

  const query = db
    .select({
      id: projects.id,
      name: projects.name,
      externalId: projects.externalId,
      color: projects.color,
      useClientColor: projects.useClientColor,
      clientId: clients.id,
      clientName: clients.name,
      clientColor: clients.color,
      budgetType: projects.budgetType,
      budgetValue: projects.budgetValue,
      archivedAt: projects.archivedAt,
      createdBy: projects.createdBy,
      loggedMinutes,
      centMinutes,
      isMember,
    })
    .from(projects)
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .leftJoin(timeEntries, eq(timeEntries.projectId, projects.id))
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, timeEntries.userId)),
    )
    .groupBy(projects.id);

  const rows = projectIds ? await query.where(inArray(projects.id, projectIds)) : await query;
  return rows.map((r) => ({
    ...r,
    color: r.useClientColor ? r.clientColor : r.color,
    loggedMinutes: Number(r.loggedMinutes),
    loggedCents: Math.round(Number(r.centMinutes) / 60),
    isMember: Boolean(r.isMember),
  }));
}

function budgetFigures(r: {
  budgetType: "none" | "hours" | "money";
  budgetValue: number | null;
  loggedMinutes: number;
  loggedCents: number;
}) {
  if (r.budgetType === "none" || r.budgetValue == null) {
    return { budget: null, used: null, left: null, percent: null };
  }
  const used = r.budgetType === "hours" ? r.loggedMinutes : r.loggedCents;
  return {
    budget: r.budgetValue,
    used,
    left: r.budgetValue - used,
    percent: r.budgetValue > 0 ? (used / r.budgetValue) * 100 : used > 0 ? Infinity : 0,
  };
}

export async function listProjects(
  db: Db,
  actor: CurrentUser,
  filters: ProjectFilters,
): Promise<ProjectRow[]> {
  const rows = await projectTotals(db, actor.id);

  let categoryProjects: Set<string> | null = null;
  if (filters.categoryId) {
    const links = await db
      .select({ projectId: projectTagCategories.projectId })
      .from(projectTagCategories)
      .where(eq(projectTagCategories.categoryId, filters.categoryId));
    categoryProjects = new Set(links.map((l) => l.projectId));
  }

  const q = filters.q.trim().toLowerCase();
  return rows
    .filter((r) => (filters.status === "archived" ? r.archivedAt !== null : r.archivedAt === null))
    .filter((r) => !filters.assigned || r.isMember)
    .filter((r) => !filters.clientId || r.clientId === filters.clientId)
    .filter((r) => !categoryProjects || categoryProjects.has(r.id))
    .filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        (r.externalId ?? "").toLowerCase().includes(q),
    )
    .map((r) => {
      const money = canSeeMoney(actor, r.isMember);
      const figures = money ? budgetFigures(r) : { budget: null, used: null, left: null, percent: null };
      return {
        id: r.id,
        name: r.name,
        externalId: r.externalId,
        color: r.color,
        clientId: r.clientId,
        clientName: r.clientName,
        isMember: r.isMember,
        canSeeMoney: money,
        loggedMinutes: r.loggedMinutes,
        budgetType: money ? r.budgetType : "none",
        ...figures,
      } satisfies ProjectRow;
    })
    .filter((r) => {
      if (filters.budget === "with") return r.budget !== null;
      if (filters.budget === "without") return r.budget === null;
      if (filters.budget === "over") return r.percent !== null && r.percent > 100;
      return true;
    });
}

/* -------------------------------------------------------------------------- */
/* Kunden, Nutzer, Tags                                                       */
/* -------------------------------------------------------------------------- */

export async function listClients(db: Db, { includeArchived = false } = {}) {
  const projectCount = sql<number>`(select count(*) from ${projects} p where p.client_id = "clients"."id" and p.archived_at is null)`;
  const loggedMinutes = sql<number>`(select coalesce(sum(te.duration_minutes), 0) from ${timeEntries} te join ${projects} p on p.id = te.project_id where p.client_id = "clients"."id")`;
  const rows = await db
    .select({
      id: clients.id,
      name: clients.name,
      color: clients.color,
      archivedAt: clients.archivedAt,
      createdBy: clients.createdBy,
      projectCount,
      loggedMinutes,
    })
    .from(clients)
    .where(includeArchived ? undefined : isNull(clients.archivedAt))
    .orderBy(asc(clients.name));
  return rows.map((r) => ({
    ...r,
    projectCount: Number(r.projectCount),
    loggedMinutes: Number(r.loggedMinutes),
    archived: r.archivedAt !== null,
  }));
}

export async function listUsersForAssignment(db: Db) {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.active, true))
    .orderBy(asc(users.name));
}

export async function listCategoryFilterOptions(db: Db) {
  return db
    .select({ id: tagCategories.id, name: tagCategories.name })
    .from(tagCategories)
    .where(isNull(tagCategories.archivedAt))
    .orderBy(asc(tagCategories.name));
}

/* -------------------------------------------------------------------------- */
/* Einzelnes Projekt                                                          */
/* -------------------------------------------------------------------------- */

export async function getProjectForEdit(db: Db, id: string) {
  const project = await db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return null;
  const [members, categories] = await Promise.all([
    db
      .select({
        userId: projectMembers.userId,
        hourlyRateCents: projectMembers.hourlyRateCents,
        direct: projectMembers.direct,
      })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, id)),
    db
      .select({ categoryId: projectTagCategories.categoryId })
      .from(projectTagCategories)
      .where(eq(projectTagCategories.projectId, id)),
  ]);
  const teamRows = await db.select({ teamId: projectTeams.teamId }).from(projectTeams).where(eq(projectTeams.projectId, id));
  return {
    project,
    members,
    teamIds: teamRows.map((t) => t.teamId),
    categoryIds: categories.map((c) => c.categoryId),
  };
}

export async function getProjectDetail(
  db: Db,
  actor: CurrentUser,
  id: string,
  range: { from: string; to: string },
) {
  const [base] = await projectTotals(db, actor.id, [id]);
  if (!base) return null;
  const money = canSeeMoney(actor, base.isMember);

  const project = await db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return null;

  const members = await db
    .select({
      userId: users.id,
      name: users.name,
      active: users.active,
      hourlyRateCents: projectMembers.hourlyRateCents,
    })
    .from(projectMembers)
    .innerJoin(users, eq(projectMembers.userId, users.id))
    .where(eq(projectMembers.projectId, id))
    .orderBy(asc(users.name));
  const rateByUser = new Map(members.map((m) => [m.userId, m.hourlyRateCents ?? project.hourlyRateCents]));
  const projectTeamNames = await db
    .select({ name: teams.name })
    .from(projectTeams)
    .innerJoin(teams, eq(projectTeams.teamId, teams.id))
    .where(and(eq(projectTeams.projectId, id), isNull(teams.archivedAt)))
    .orderBy(asc(teams.name));

  const projectCategories = await db
    .select({ name: tagCategories.name })
    .from(projectTagCategories)
    .innerJoin(tagCategories, eq(projectTagCategories.categoryId, tagCategories.id))
    .where(eq(projectTagCategories.projectId, id))
    .orderBy(asc(tagCategories.name));

  const entryRows = await db
    .select({
      id: timeEntries.id,
      date: timeEntries.date,
      durationMinutes: timeEntries.durationMinutes,
      note: timeEntries.note,
      userId: users.id,
      userName: users.name,
    })
    .from(timeEntries)
    .innerJoin(users, eq(timeEntries.userId, users.id))
    .where(
      and(
        eq(timeEntries.projectId, id),
        sql`${timeEntries.date} between ${range.from} and ${range.to}`,
      ),
    )
    .orderBy(asc(timeEntries.date), asc(timeEntries.createdAt));

  const tagNames = new Map<string, string[]>();
  for (const ids of chunks(entryRows.map((e) => e.id))) {
    const rows = await db
      .select({ entryId: timeEntryTags.timeEntryId, name: tags.name })
      .from(timeEntryTags)
      .innerJoin(tags, eq(timeEntryTags.tagId, tags.id))
      .where(inArray(timeEntryTags.timeEntryId, ids));
    for (const r of rows) tagNames.set(r.entryId, [...(tagNames.get(r.entryId) ?? []), r.name]);
  }

  const entries = entryRows.map((e) => {
    const rate = rateByUser.get(e.userId) ?? project.hourlyRateCents;
    return {
      ...e,
      tags: tagNames.get(e.id) ?? [],
      rateCents: money ? rate : null,
      amountCents: money && rate != null ? amountCents(e.durationMinutes, rate) : null,
    };
  });

  const byPerson = new Map<string, { name: string; minutes: number; cents: number }>();
  for (const e of entries) {
    const p = byPerson.get(e.userId) ?? { name: e.userName, minutes: 0, cents: 0 };
    p.minutes += e.durationMinutes;
    p.cents += e.amountCents ?? 0;
    byPerson.set(e.userId, p);
  }

  return {
    project: {
      id: project.id,
      name: project.name,
      externalId: project.externalId,
      description: project.description,
      color: base.color,
      clientName: base.clientName,
      requireNote: project.requireNote,
      archived: project.archivedAt !== null,
      hourlyRateCents: money ? project.hourlyRateCents : null,
      tagCategories: projectCategories.map((c) => c.name),
      teams: projectTeamNames.map((t) => t.name),
    },
    isMember: base.isMember,
    canEdit: canEditProject(actor, project),
    canSeeMoney: money,
    totalMinutes: base.loggedMinutes,
    budgetType: money ? base.budgetType : "none",
    ...(money ? budgetFigures(base) : { budget: null, used: null, left: null, percent: null }),
    // Deaktivierte nicht als Mitglied anzeigen – ihre Sätze gelten für alte Einträge aber weiter (rateByUser).
    members: members
      .filter((m) => m.active)
      .map((m) => ({ userId: m.userId, name: m.name, hourlyRateCents: money ? m.hourlyRateCents : null })),
    entries,
    byPerson: [...byPerson.values()].sort((a, b) => b.minutes - a.minutes),
  };
}

/* -------------------------------------------------------------------------- */
/* Projekt speichern                                                          */
/* -------------------------------------------------------------------------- */

type ProjectInput = {
  name: string;
  clientId: string;
  color: string;
  useClientColor: boolean;
  description: string | null;
  externalId: string | null;
  requireNote: boolean;
  hourlyRateCents: number | null;
  /** Einzeln zugewiesene Personen. */
  directUserIds: string[];
  /** Zugewiesene Teams – deren Mitglieder kommen automatisch dazu. */
  teamIds: string[];
  /** Individuelle Sätze je Person (nur im Modus „individuell“). */
  rates: Record<string, number | null>;
  budgetType: "none" | "hours" | "money";
  budgetValue: number | null;
  /** Tag-Kategorien, deren Tags beim Buchen zur Auswahl stehen. */
  categoryIds: string[];
};

function text(form: FormData, key: string) {
  const v = String(form.get(key) ?? "").trim();
  return v === "" ? null : v;
}

function money(value: string | null, label: string) {
  if (value === null) return null;
  const cents = parseEuroToCents(value);
  if (cents === null) return null;
  if (Number.isNaN(cents) || cents < 0) throw new ProjectError(`${label}: bitte einen gültigen Betrag eingeben, z. B. 95,50.`);
  return cents;
}

export function readProjectInput(form: FormData): ProjectInput {
  const budgetType = String(form.get("budgetType") ?? "none");
  const color = String(form.get("color") ?? "blue");

  let budgetValue: number | null = null;
  const rawBudget = text(form, "budgetValue");
  if (budgetType === "hours") {
    const minutes = rawBudget === null ? null : parseHoursToMinutes(rawBudget);
    if (minutes === null || Number.isNaN(minutes) || minutes <= 0) {
      throw new ProjectError("Budget: bitte Stunden eingeben, z. B. 40 oder 12,5.");
    }
    budgetValue = minutes;
  } else if (budgetType === "money") {
    const cents = money(rawBudget, "Budget");
    if (cents === null || cents <= 0) throw new ProjectError("Budget: bitte einen Betrag eingeben, z. B. 5.700.");
    budgetValue = cents;
  }

  const memberIds = [...new Set(form.getAll("memberId").map(String))];

  // Stundensatz-Modus (PRD 3.4): kein Satz, ein Satz für alle oder individuelle Sätze.
  const rateMode = String(form.get("rateMode") ?? "none");
  let hourlyRateCents: number | null = null;
  if (rateMode === "same") {
    hourlyRateCents = money(text(form, "hourlyRate"), "Stundensatz");
    if (hourlyRateCents === null) throw new ProjectError("Bitte einen Stundensatz eingeben, z. B. 120.");
  }
  const rates: Record<string, number | null> = {};
  if (rateMode === "individual") {
    for (const key of new Set(form.keys())) {
      if (key.startsWith("rate_")) rates[key.slice(5)] = money(text(form, key), "Personen-Stundensatz");
    }
  }

  return {
    name: text(form, "name") ?? "",
    clientId: String(form.get("clientId") ?? ""),
    color: (PROJECT_COLORS as readonly string[]).includes(color) ? color : "blue",
    useClientColor: form.get("useClientColor") === "on",
    description: text(form, "description"),
    externalId: text(form, "externalId"),
    requireNote: form.get("requireNote") === "on",
    hourlyRateCents,
    directUserIds: memberIds,
    teamIds: [...new Set(form.getAll("teamId").map(String))],
    rates,
    budgetType: budgetType === "hours" || budgetType === "money" ? budgetType : "none",
    budgetValue,
    categoryIds: [...new Set(form.getAll("tagCategoryId").map(String))],
  };
}

async function validateProject(db: Db, input: ProjectInput) {
  if (!input.name) throw new ProjectError("Bitte einen Projektnamen eingeben.");
  if (input.name.length > 200) throw new ProjectError("Der Projektname ist zu lang.");
  const client = await db.select().from(clients).where(eq(clients.id, input.clientId)).get();
  if (!client || client.archivedAt) throw new ProjectError("Bitte einen Kunden wählen.");

  if (input.directUserIds.length > 0) {
    const ids = input.directUserIds;
    const found = await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, ids), eq(users.active, true)));
    if (found.length !== ids.length) throw new ProjectError("Mindestens eine zugewiesene Person existiert nicht mehr.");
  }
  if (input.teamIds.length > 0) {
    const found = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(inArray(teams.id, input.teamIds), isNull(teams.archivedAt)));
    if (found.length !== input.teamIds.length) throw new ProjectError("Mindestens ein Team existiert nicht mehr.");
  }
  if (input.categoryIds.length > 0) {
    const found = await db
      .select({ id: tagCategories.id })
      .from(tagCategories)
      .where(and(inArray(tagCategories.id, input.categoryIds), isNull(tagCategories.archivedAt)));
    if (found.length !== input.categoryIds.length) throw new ProjectError("Mindestens eine Tag-Kategorie existiert nicht mehr.");
  }
}

/**
 * Anweisungen, die Teams, Mitglieder und Tag-Kategorien eines Projekts setzen.
 * Werden zusammen mit dem Projekt in EINEM Batch ausgeführt (atomar).
 * Mitglieder = einzeln Zugewiesene ∪ aktive Mitglieder der gewählten Teams.
 */
function relationStatements(
  db: Db,
  projectId: string,
  input: ProjectInput,
  teamUserIds: string[],
  /** Zuordnungen deaktivierter Personen, die unverändert erhalten bleiben (Sätze für alte Einträge). */
  keep: { userId: string; direct: boolean; hourlyRateCents: number | null }[] = [],
) {
  const direct = new Set(input.directUserIds);
  const keepIds = new Set(keep.map((k) => k.userId));
  const effective = [...new Set([...direct, ...teamUserIds])].filter((id) => !keepIds.has(id));
  return [
    db.delete(projectTeams).where(eq(projectTeams.projectId, projectId)),
    input.teamIds.length > 0 &&
      db.insert(projectTeams).values(input.teamIds.map((teamId) => ({ projectId, teamId }))),
    db.delete(projectMembers).where(eq(projectMembers.projectId, projectId)),
    effective.length + keep.length > 0 &&
      db.insert(projectMembers).values([
        ...effective.map((userId) => ({
          projectId,
          userId,
          direct: direct.has(userId),
          hourlyRateCents: input.rates[userId] ?? null,
        })),
        ...keep.map((k) => ({ projectId, ...k })),
      ]),
    db.delete(projectTagCategories).where(eq(projectTagCategories.projectId, projectId)),
    input.categoryIds.length > 0 &&
      db.insert(projectTagCategories).values(input.categoryIds.map((categoryId) => ({ projectId, categoryId }))),
  ];
}

function projectValues(input: ProjectInput) {
  return {
    name: input.name,
    clientId: input.clientId,
    color: input.color,
    useClientColor: input.useClientColor,
    description: input.description,
    externalId: input.externalId,
    requireNote: input.requireNote,
    hourlyRateCents: input.hourlyRateCents,
    budgetType: input.budgetType,
    budgetValue: input.budgetValue,
  };
}

export async function createProject(db: Db, actor: CurrentUser, input: ProjectInput) {
  // Ersteller ist automatisch zugewiesen.
  if (!input.directUserIds.includes(actor.id)) {
    input = { ...input, directUserIds: [...input.directUserIds, actor.id] };
  }
  await validateProject(db, input);
  const id = crypto.randomUUID();
  const teamUserIds = await teamUserIdsForTeams(db, input.teamIds);
  await runBatch(db, [
    db.insert(projects).values({ id, ...projectValues(input), createdBy: actor.id }),
    ...relationStatements(db, id, input, teamUserIds),
  ]);
  return id;
}

async function loadEditableProject(db: Db, actor: CurrentUser, id: string) {
  const project = await db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) throw new ProjectError("Dieses Projekt existiert nicht mehr.");
  if (!canEditProject(actor, project)) {
    throw new ProjectError("Nur der Ersteller und Admins können dieses Projekt bearbeiten.");
  }
  return project;
}

export async function updateProject(db: Db, actor: CurrentUser, id: string, input: ProjectInput) {
  await loadEditableProject(db, actor, id);
  await validateProject(db, input);
  const teamUserIds = await teamUserIdsForTeams(db, input.teamIds);
  // Deaktivierte Personen erscheinen nicht im Formular – ihre Zuordnung samt Satz bleibt trotzdem.
  const keep = await db
    .select({ userId: projectMembers.userId, direct: projectMembers.direct, hourlyRateCents: projectMembers.hourlyRateCents })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, id), eq(users.active, false)));
  await runBatch(db, [
    db.update(projects).set(projectValues(input)).where(eq(projects.id, id)),
    ...relationStatements(db, id, input, teamUserIds, keep),
  ]);
}

export async function setProjectArchived(db: Db, actor: CurrentUser, id: string, archived: boolean) {
  await loadEditableProject(db, actor, id);
  await db
    .update(projects)
    .set({ archivedAt: archived ? new Date() : null })
    .where(eq(projects.id, id));
}

export async function deleteProject(db: Db, actor: CurrentUser, id: string) {
  if (actor.role !== "admin") throw new ProjectError("Nur Admins können Projekte endgültig löschen.");
  const entry = await db
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(eq(timeEntries.projectId, id))
    .get();
  if (entry) throw new ProjectError("Projekte mit Zeiteinträgen können nur archiviert, nicht gelöscht werden.");
  try {
    await db.delete(projects).where(eq(projects.id, id));
  } catch (error) {
    // Jemand hat genau jetzt einen Eintrag angelegt.
    if (isForeignKeyViolation(error)) {
      throw new ProjectError("Projekte mit Zeiteinträgen können nur archiviert, nicht gelöscht werden.");
    }
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Kunden speichern                                                           */
/* -------------------------------------------------------------------------- */

function readClientInput(form: FormData) {
  const name = String(form.get("name") ?? "").trim();
  const color = String(form.get("color") ?? "blue");
  if (!name) throw new ProjectError("Bitte einen Kundennamen eingeben.");
  if (name.length > 200) throw new ProjectError("Der Kundenname ist zu lang.");
  return { name, color: (PROJECT_COLORS as readonly string[]).includes(color) ? color : "blue" };
}

async function assertUniqueClientName(db: Db, name: string, exceptId?: string) {
  const existing = await db
    .select({ id: clients.id })
    .from(clients)
    .where(sql`lower(${clients.name}) = lower(${name})`)
    .get();
  if (existing && existing.id !== exceptId) throw new ProjectError(`Einen Kunden „${name}“ gibt es schon.`);
}

export async function createClient(db: Db, actor: CurrentUser, form: FormData) {
  const input = readClientInput(form);
  await assertUniqueClientName(db, input.name);
  const [row] = await db
    .insert(clients)
    .values({ ...input, createdBy: actor.id })
    .returning({ id: clients.id, name: clients.name, color: clients.color });
  return row;
}

async function loadEditableClient(db: Db, actor: CurrentUser, id: string) {
  const client = await db.select().from(clients).where(eq(clients.id, id)).get();
  if (!client) throw new ProjectError("Dieser Kunde existiert nicht mehr.");
  if (actor.role !== "admin" && client.createdBy !== actor.id) {
    throw new ProjectError("Nur der Ersteller und Admins können diesen Kunden bearbeiten.");
  }
  return client;
}

export async function updateClient(db: Db, actor: CurrentUser, id: string, form: FormData) {
  await loadEditableClient(db, actor, id);
  const input = readClientInput(form);
  await assertUniqueClientName(db, input.name, id);
  await db.update(clients).set(input).where(eq(clients.id, id));
}

export async function setClientArchived(db: Db, actor: CurrentUser, id: string, archived: boolean) {
  await loadEditableClient(db, actor, id);
  await db.update(clients).set({ archivedAt: archived ? new Date() : null }).where(eq(clients.id, id));
}
