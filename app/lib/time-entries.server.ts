import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
} from "drizzle-orm";

import { getDb, schema } from "~/db";
import type { CurrentUser } from "~/lib/auth.server";
import {
  formatDate,
  isIsoDate,
  isTime,
  minutesToTime,
  timeToMinutes,
} from "~/lib/dates";
import { elapsedMinutes } from "~/lib/format";

const {
  clients,
  projectMembers,
  projectTags,
  projects,
  settings,
  tags,
  timeEntries,
  timeEntryTags,
  users,
} = schema;

type Db = ReturnType<typeof getDb>;

const MAX_MINUTES = 24 * 60;
/** D1 erlaubt höchstens 100 gebundene Parameter pro Abfrage. */
const CHUNK = 90;

export class EntryError extends Error {}

/* -------------------------------------------------------------------------- */
/* Lesen                                                                      */
/* -------------------------------------------------------------------------- */

export type EntryDTO = {
  id: string;
  date: string;
  durationMinutes: number;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
  /** Unix-ms, solange der Timer läuft. */
  timerStartedAt: number | null;
  projectId: string;
  projectName: string;
  externalId: string | null;
  clientName: string;
  color: string;
  tagIds: string[];
};

export type BookableProject = {
  id: string;
  name: string;
  externalId: string | null;
  clientName: string;
  color: string;
  requireNote: boolean;
  tagMode: "none" | "all" | "selected";
  /** Für dieses Projekt erlaubte Tags. */
  tagIds: string[];
};

function chunks<T>(items: T[]) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

export async function getLockedUntil(db: Db) {
  const row = await db
    .select({ lockedUntil: settings.lockedUntil })
    .from(settings)
    .where(eq(settings.id, 1))
    .get();
  return row?.lockedUntil ?? null;
}

export async function listEntries(
  db: Db,
  userId: string,
  from: string,
  to: string,
): Promise<EntryDTO[]> {
  const rows = await db
    .select({
      id: timeEntries.id,
      date: timeEntries.date,
      durationMinutes: timeEntries.durationMinutes,
      startTime: timeEntries.startTime,
      endTime: timeEntries.endTime,
      note: timeEntries.note,
      timerStartedAt: timeEntries.timerStartedAt,
      projectId: projects.id,
      projectName: projects.name,
      externalId: projects.externalId,
      projectColor: projects.color,
      useClientColor: projects.useClientColor,
      clientName: clients.name,
      clientColor: clients.color,
    })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(
      and(
        eq(timeEntries.userId, userId),
        gte(timeEntries.date, from),
        lte(timeEntries.date, to),
      ),
    )
    .orderBy(asc(timeEntries.date), asc(timeEntries.createdAt));

  const tagsByEntry = new Map<string, string[]>();
  for (const ids of chunks(rows.map((r) => r.id))) {
    const tagRows = await db
      .select()
      .from(timeEntryTags)
      .where(inArray(timeEntryTags.timeEntryId, ids));
    for (const t of tagRows) {
      const list = tagsByEntry.get(t.timeEntryId) ?? [];
      list.push(t.tagId);
      tagsByEntry.set(t.timeEntryId, list);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    durationMinutes: r.durationMinutes,
    startTime: r.startTime,
    endTime: r.endTime,
    note: r.note,
    timerStartedAt: r.timerStartedAt?.getTime() ?? null,
    projectId: r.projectId,
    projectName: r.projectName,
    externalId: r.externalId,
    clientName: r.clientName,
    color: r.useClientColor ? r.clientColor : r.projectColor,
    tagIds: tagsByEntry.get(r.id) ?? [],
  }));
}

export async function listTags(db: Db) {
  return db
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(isNull(tags.archivedAt))
    .orderBy(asc(tags.name));
}

/** Aktive Projekte, denen die Person zugewiesen ist (nur darauf darf sie buchen). */
export async function listBookableProjects(
  db: Db,
  userId: string,
  allTagIds: string[],
): Promise<BookableProject[]> {
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      externalId: projects.externalId,
      color: projects.color,
      useClientColor: projects.useClientColor,
      requireNote: projects.requireNote,
      tagMode: projects.tagMode,
      clientName: clients.name,
      clientColor: clients.color,
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(
      and(
        eq(projectMembers.userId, userId),
        isNull(projects.archivedAt),
        isNull(clients.archivedAt),
      ),
    )
    .orderBy(asc(projects.name));

  const selected = rows.filter((r) => r.tagMode === "selected").map((r) => r.id);
  const selectedTags = new Map<string, string[]>();
  for (const ids of chunks(selected)) {
    const tagRows = await db
      .select()
      .from(projectTags)
      .where(inArray(projectTags.projectId, ids));
    for (const t of tagRows) {
      const list = selectedTags.get(t.projectId) ?? [];
      list.push(t.tagId);
      selectedTags.set(t.projectId, list);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    externalId: r.externalId,
    clientName: r.clientName,
    color: r.useClientColor ? r.clientColor : r.color,
    requireNote: r.requireNote,
    tagMode: r.tagMode,
    tagIds:
      r.tagMode === "all"
        ? allTagIds
        : r.tagMode === "selected"
          ? (selectedTags.get(r.id) ?? [])
          : [],
  }));
}

/** Zuletzt bebuchte Projekte, neueste zuerst. */
export async function listRecentProjectIds(db: Db, userId: string, limit = 5) {
  const rows = await db
    .select({ projectId: timeEntries.projectId, last: max(timeEntries.createdAt) })
    .from(timeEntries)
    .where(eq(timeEntries.userId, userId))
    .groupBy(timeEntries.projectId)
    .orderBy(desc(max(timeEntries.createdAt)))
    .limit(limit);
  return rows.map((r) => r.projectId);
}

export async function getRunningEntry(db: Db, userId: string) {
  const row = await db
    .select({
      id: timeEntries.id,
      date: timeEntries.date,
      durationMinutes: timeEntries.durationMinutes,
      timerStartedAt: timeEntries.timerStartedAt,
      projectName: projects.name,
      projectColor: projects.color,
      useClientColor: projects.useClientColor,
      clientName: clients.name,
      clientColor: clients.color,
    })
    .from(timeEntries)
    .innerJoin(projects, eq(timeEntries.projectId, projects.id))
    .innerJoin(clients, eq(projects.clientId, clients.id))
    .where(and(eq(timeEntries.userId, userId), isNotNull(timeEntries.timerStartedAt)))
    .get();
  if (!row?.timerStartedAt) return null;
  return {
    id: row.id,
    date: row.date,
    durationMinutes: row.durationMinutes,
    timerStartedAt: row.timerStartedAt.getTime(),
    projectName: row.projectName,
    clientName: row.clientName,
    color: row.useClientColor ? row.clientColor : row.projectColor,
  };
}

export async function listActiveUsers(db: Db) {
  return db
    .select({ id: users.id, name: users.name, role: users.role })
    .from(users)
    .where(eq(users.active, true))
    .orderBy(asc(users.name));
}

/* -------------------------------------------------------------------------- */
/* Schreiben                                                                  */
/* -------------------------------------------------------------------------- */

export type EntryInput = {
  userId: string;
  projectId: string;
  date: string;
  durationMinutes: number;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
  tagIds: string[];
};

export function readEntryInput(form: FormData, actor: CurrentUser): EntryInput {
  const int = (key: string) => {
    const n = Number.parseInt(String(form.get(key) ?? "0"), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const optional = (key: string) => {
    const v = String(form.get(key) ?? "").trim();
    return v === "" ? null : v;
  };
  return {
    userId: optional("userId") ?? actor.id,
    projectId: String(form.get("projectId") ?? ""),
    date: String(form.get("date") ?? ""),
    durationMinutes: int("hours") * 60 + int("minutes"),
    startTime: optional("startTime"),
    endTime: optional("endTime"),
    note: optional("note"),
    tagIds: form.getAll("tagId").map(String),
  };
}

async function assertNotLocked(db: Db, date: string) {
  const lockedUntil = await getLockedUntil(db);
  if (lockedUntil && date <= lockedUntil) {
    throw new EntryError(
      `Einträge bis einschließlich ${formatDate(lockedUntil)} sind gesperrt.`,
    );
  }
}

/** Prüft Eingaben und normalisiert Von/Bis. Gibt die bereinigte Eingabe zurück. */
async function validate(
  db: Db,
  actor: CurrentUser,
  input: EntryInput,
  { allowZero }: { allowZero: boolean },
): Promise<EntryInput> {
  if (!isIsoDate(input.date)) throw new EntryError("Bitte ein gültiges Datum wählen.");
  if (actor.role !== "admin" && input.userId !== actor.id) {
    throw new EntryError("Du kannst nur deine eigenen Zeiten bearbeiten.");
  }
  await assertNotLocked(db, input.date);

  if (!input.projectId) throw new EntryError("Bitte ein Projekt wählen.");
  const project = await db
    .select({ requireNote: projects.requireNote, tagMode: projects.tagMode })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .where(
      and(
        eq(projectMembers.projectId, input.projectId),
        eq(projectMembers.userId, input.userId),
        isNull(projects.archivedAt),
      ),
    )
    .get();
  if (!project) {
    throw new EntryError("Auf dieses Projekt kann nur gebucht werden, wer ihm zugewiesen ist.");
  }

  let { durationMinutes, startTime, endTime } = input;
  if (startTime && !isTime(startTime)) throw new EntryError("Startzeit ist ungültig.");
  if (endTime && !isTime(endTime)) throw new EntryError("Endzeit ist ungültig.");
  if (startTime && endTime) {
    const diff = timeToMinutes(endTime) - timeToMinutes(startTime);
    if (diff <= 0) throw new EntryError("Die Endzeit muss nach der Startzeit liegen.");
    durationMinutes = diff;
  } else if (startTime) {
    endTime = minutesToTime(timeToMinutes(startTime) + durationMinutes);
  } else {
    endTime = null;
  }

  if (durationMinutes > MAX_MINUTES) throw new EntryError("Ein Eintrag darf höchstens 24 Stunden lang sein.");
  if (!allowZero && durationMinutes <= 0) throw new EntryError("Bitte eine Dauer größer als 0 eintragen.");
  if (project.requireNote && !input.note) {
    throw new EntryError("Für dieses Projekt ist eine Notiz erforderlich.");
  }

  const tagIds = [...new Set(input.tagIds)];
  if (tagIds.length > 0) {
    if (project.tagMode === "none") throw new EntryError("Für dieses Projekt sind keine Tags erlaubt.");
    const allowed =
      project.tagMode === "selected"
        ? await db
            .select({ id: projectTags.tagId })
            .from(projectTags)
            .where(eq(projectTags.projectId, input.projectId))
        : await db.select({ id: tags.id }).from(tags).where(isNull(tags.archivedAt));
    const allowedSet = new Set(allowed.map((t) => t.id));
    if (tagIds.some((id) => !allowedSet.has(id))) {
      throw new EntryError("Mindestens ein Tag ist für dieses Projekt nicht erlaubt.");
    }
  }

  return { ...input, durationMinutes, startTime, endTime, tagIds };
}

/** Lädt einen Eintrag und prüft Berechtigung und Sperre. */
async function loadEditable(db: Db, actor: CurrentUser, id: string) {
  const entry = await db.select().from(timeEntries).where(eq(timeEntries.id, id)).get();
  if (!entry) throw new EntryError("Dieser Eintrag existiert nicht mehr.");
  if (actor.role !== "admin" && entry.userId !== actor.id) {
    throw new EntryError("Du kannst nur deine eigenen Zeiten bearbeiten.");
  }
  await assertNotLocked(db, entry.date);
  return entry;
}

async function replaceTags(db: Db, entryId: string, tagIds: string[]) {
  await db.delete(timeEntryTags).where(eq(timeEntryTags.timeEntryId, entryId));
  if (tagIds.length > 0) {
    await db.insert(timeEntryTags).values(tagIds.map((tagId) => ({ timeEntryId: entryId, tagId })));
  }
}

/** Stoppt einen laufenden Timer der Person und schreibt die Zeit gut. */
async function stopRunningTimer(db: Db, userId: string, actorId: string, now: Date) {
  const running = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.userId, userId), isNotNull(timeEntries.timerStartedAt)))
    .get();
  if (!running?.timerStartedAt) return;
  // Mindestens 1 Minute, damit kein leerer Eintrag entsteht.
  const durationMinutes = Math.min(
    MAX_MINUTES,
    Math.max(
      1,
      running.durationMinutes + elapsedMinutes(running.timerStartedAt.getTime(), now.getTime()),
    ),
  );
  await db
    .update(timeEntries)
    .set({
      durationMinutes,
      endTime: running.startTime
        ? minutesToTime(timeToMinutes(running.startTime) + durationMinutes)
        : running.endTime,
      timerStartedAt: null,
      updatedAt: now,
      updatedBy: actorId,
    })
    .where(eq(timeEntries.id, running.id));
}

export async function createEntry(db: Db, actor: CurrentUser, raw: EntryInput) {
  const input = await validate(db, actor, raw, { allowZero: false });
  const [row] = await db
    .insert(timeEntries)
    .values({
      userId: input.userId,
      projectId: input.projectId,
      date: input.date,
      durationMinutes: input.durationMinutes,
      startTime: input.startTime,
      endTime: input.endTime,
      note: input.note,
      createdBy: actor.id,
    })
    .returning({ id: timeEntries.id });
  await replaceTags(db, row.id, input.tagIds);
  return row.id;
}

export async function updateEntry(db: Db, actor: CurrentUser, id: string, raw: EntryInput) {
  const existing = await loadEditable(db, actor, id);
  const input = await validate(
    db,
    actor,
    { ...raw, userId: existing.userId },
    { allowZero: existing.timerStartedAt !== null },
  );
  await db
    .update(timeEntries)
    .set({
      projectId: input.projectId,
      date: input.date,
      durationMinutes: input.durationMinutes,
      startTime: input.startTime,
      endTime: input.endTime,
      note: input.note,
      updatedAt: new Date(),
      updatedBy: actor.id,
    })
    .where(eq(timeEntries.id, id));
  await replaceTags(db, id, input.tagIds);
}

export async function deleteEntry(db: Db, actor: CurrentUser, id: string) {
  await loadEditable(db, actor, id);
  await db.delete(timeEntries).where(eq(timeEntries.id, id));
}

export async function duplicateEntry(db: Db, actor: CurrentUser, id: string) {
  const entry = await loadEditable(db, actor, id);
  const entryTags = await db
    .select({ tagId: timeEntryTags.tagId })
    .from(timeEntryTags)
    .where(eq(timeEntryTags.timeEntryId, id));
  return createEntry(db, actor, {
    userId: entry.userId,
    projectId: entry.projectId,
    date: entry.date,
    durationMinutes: Math.max(1, entry.durationMinutes),
    startTime: entry.startTime,
    endTime: entry.endTime,
    note: entry.note,
    tagIds: entryTags.map((t) => t.tagId),
  });
}

export async function resizeEntry(db: Db, actor: CurrentUser, id: string, minutes: number) {
  const entry = await loadEditable(db, actor, id);
  if (entry.timerStartedAt) throw new EntryError("Während der Timer läuft, kann die Dauer nicht geändert werden.");
  const durationMinutes = Math.round(minutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > MAX_MINUTES) {
    throw new EntryError("Die Dauer muss zwischen 1 Minute und 24 Stunden liegen.");
  }
  await db
    .update(timeEntries)
    .set({
      durationMinutes,
      endTime: entry.startTime
        ? minutesToTime(timeToMinutes(entry.startTime) + durationMinutes)
        : entry.endTime,
      updatedAt: new Date(),
      updatedBy: actor.id,
    })
    .where(eq(timeEntries.id, id));
}

/**
 * Startet einen Timer. Ohne `id` wird ein neuer Eintrag angelegt, sonst der
 * bestehende gespeichert und gestartet. Ein bereits laufender Timer der Person
 * wird vorher gestoppt (maximal ein Timer pro Person).
 */
export async function startTimer(db: Db, actor: CurrentUser, raw: EntryInput, id?: string) {
  const now = new Date();
  if (id) {
    const existing = await loadEditable(db, actor, id);
    raw = { ...raw, userId: existing.userId };
  }
  const input = await validate(db, actor, { ...raw, endTime: null }, { allowZero: true });
  await stopRunningTimer(db, input.userId, actor.id, now);

  if (id) {
    await db
      .update(timeEntries)
      .set({
        projectId: input.projectId,
        date: input.date,
        durationMinutes: input.durationMinutes,
        startTime: input.startTime,
        endTime: null,
        note: input.note,
        timerStartedAt: now,
        updatedAt: now,
        updatedBy: actor.id,
      })
      .where(eq(timeEntries.id, id));
    await replaceTags(db, id, input.tagIds);
    return id;
  }

  const [row] = await db
    .insert(timeEntries)
    .values({
      userId: input.userId,
      projectId: input.projectId,
      date: input.date,
      durationMinutes: input.durationMinutes,
      startTime: input.startTime,
      note: input.note,
      timerStartedAt: now,
      createdBy: actor.id,
    })
    .returning({ id: timeEntries.id });
  await replaceTags(db, row.id, input.tagIds);
  return row.id;
}

export async function stopTimer(db: Db, actor: CurrentUser, id: string) {
  const entry = await db.select().from(timeEntries).where(eq(timeEntries.id, id)).get();
  if (!entry) throw new EntryError("Dieser Eintrag existiert nicht mehr.");
  if (actor.role !== "admin" && entry.userId !== actor.id) {
    throw new EntryError("Du kannst nur deine eigenen Timer stoppen.");
  }
  await stopRunningTimer(db, entry.userId, actor.id, new Date());
}
