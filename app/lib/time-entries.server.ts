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
import { isUniqueViolation, runBatch } from "~/db/batch";
import { elapsedMinutes } from "~/lib/format";
import type { TagOption } from "~/lib/tags.server";

const {
  clients,
  projectMembers,
  projectTagCategories,
  tagCategories,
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
  /** Für dieses Projekt erlaubte Tags (aus den zugewiesenen Kategorien). */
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


/** Aktive Projekte, denen die Person zugewiesen ist (nur darauf darf sie buchen). */
export async function listBookableProjects(
  db: Db,
  userId: string,
  activeTags: TagOption[],
): Promise<BookableProject[]> {
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      externalId: projects.externalId,
      color: projects.color,
      useClientColor: projects.useClientColor,
      requireNote: projects.requireNote,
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

  // Tags eines Projekts = aktive Tags der ihm zugewiesenen Kategorien.
  const categoriesByProject = new Map<string, Set<string>>();
  for (const ids of chunks(rows.map((r) => r.id))) {
    const links = await db
      .select()
      .from(projectTagCategories)
      .where(inArray(projectTagCategories.projectId, ids));
    for (const l of links) {
      const set = categoriesByProject.get(l.projectId) ?? new Set<string>();
      set.add(l.categoryId);
      categoriesByProject.set(l.projectId, set);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    externalId: r.externalId,
    clientName: r.clientName,
    color: r.useClientColor ? r.clientColor : r.color,
    requireNote: r.requireNote,
    tagIds: activeTags.filter((t) => categoriesByProject.get(r.id)?.has(t.categoryId)).map((t) => t.id),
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
    .select({ requireNote: projects.requireNote })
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
    // Erlaubt: aktive Tags aus den Kategorien, die dem Projekt zugewiesen sind.
    const allowed = await db
      .select({ id: tags.id })
      .from(tags)
      .innerJoin(projectTagCategories, eq(projectTagCategories.categoryId, tags.categoryId))
      .innerJoin(tagCategories, eq(tagCategories.id, tags.categoryId))
      .where(
        and(
          eq(projectTagCategories.projectId, input.projectId),
          isNull(tags.archivedAt),
          isNull(tagCategories.archivedAt),
        ),
      );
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

/** Anweisungen, die die Tags eines Eintrags ersetzen (für einen Batch). */
function tagStatements(db: Db, entryId: string, tagIds: string[]) {
  return [
    db.delete(timeEntryTags).where(eq(timeEntryTags.timeEntryId, entryId)),
    tagIds.length > 0 && db.insert(timeEntryTags).values(tagIds.map((tagId) => ({ timeEntryId: entryId, tagId }))),
  ];
}

/**
 * Anweisung, die den laufenden Timer der Person stoppt und die Zeit gutschreibt
 * (oder null, wenn keiner läuft). Die Bedingung auf `timerStartedAt` sorgt
 * dafür, dass ein parallel schon gestoppter Timer nicht doppelt gezählt wird.
 */
async function stopTimerStatement(db: Db, userId: string, actorId: string, now: Date) {
  // Rückgabe verpackt in { query }, sonst würde `await` die Abfrage sofort ausführen.
  const running = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.userId, userId), isNotNull(timeEntries.timerStartedAt)))
    .get();
  if (!running?.timerStartedAt) return { query: null };
  // Mindestens 1 Minute, damit kein leerer Eintrag entsteht.
  const durationMinutes = Math.min(
    MAX_MINUTES,
    Math.max(1, running.durationMinutes + elapsedMinutes(running.timerStartedAt.getTime(), now.getTime())),
  );
  return {
    query: db
      .update(timeEntries)
      .set({
        durationMinutes,
        endTime: running.startTime ? minutesToTime(timeToMinutes(running.startTime) + durationMinutes) : running.endTime,
        timerStartedAt: null,
        updatedAt: now,
        updatedBy: actorId,
      })
      .where(and(eq(timeEntries.id, running.id), eq(timeEntries.timerStartedAt, running.timerStartedAt))),
  };
}

export async function createEntry(db: Db, actor: CurrentUser, raw: EntryInput) {
  const input = await validate(db, actor, raw, { allowZero: false });
  const id = crypto.randomUUID();
  await runBatch(db, [
    db.insert(timeEntries).values({
      id,
      userId: input.userId,
      projectId: input.projectId,
      date: input.date,
      durationMinutes: input.durationMinutes,
      startTime: input.startTime,
      endTime: input.endTime,
      note: input.note,
      createdBy: actor.id,
    }),
    ...tagStatements(db, id, input.tagIds),
  ]);
  return id;
}

export async function updateEntry(db: Db, actor: CurrentUser, id: string, raw: EntryInput) {
  const existing = await loadEditable(db, actor, id);
  const input = await validate(
    db,
    actor,
    { ...raw, userId: existing.userId },
    { allowZero: existing.timerStartedAt !== null },
  );
  await runBatch(db, [
    db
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
      .where(eq(timeEntries.id, id)),
    ...tagStatements(db, id, input.tagIds),
  ]);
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
  const { query: stop } = await stopTimerStatement(db, input.userId, actor.id, now);
  const entryId = id ?? crypto.randomUUID();

  const write = id
    ? db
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
        .where(eq(timeEntries.id, id))
    : db.insert(timeEntries).values({
        id: entryId,
        userId: input.userId,
        projectId: input.projectId,
        date: input.date,
        durationMinutes: input.durationMinutes,
        startTime: input.startTime,
        note: input.note,
        timerStartedAt: now,
        createdBy: actor.id,
      });

  try {
    // Alten Timer stoppen und neuen starten in EINER Transaktion.
    await runBatch(db, [stop, write, ...tagStatements(db, entryId, input.tagIds)]);
  } catch (error) {
    // Parallel wurde schon ein Timer gestartet (z. B. Doppelklick, zweiter Tab).
    if (isUniqueViolation(error)) {
      throw new EntryError("Es läuft bereits ein Timer. Bitte die Seite neu laden.");
    }
    throw error;
  }
  return entryId;
}

export async function stopTimer(db: Db, actor: CurrentUser, id: string) {
  const entry = await db.select().from(timeEntries).where(eq(timeEntries.id, id)).get();
  if (!entry) throw new EntryError("Dieser Eintrag existiert nicht mehr.");
  if (actor.role !== "admin" && entry.userId !== actor.id) {
    throw new EntryError("Du kannst nur deine eigenen Timer stoppen.");
  }
  const { query } = await stopTimerStatement(db, entry.userId, actor.id, new Date());
  await runBatch(db, [query]);
}
