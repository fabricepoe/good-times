import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb, schema } from "~/db";
import { isUniqueViolation } from "~/db/batch";
import type { CurrentUser } from "~/lib/auth.server";

const { projectTagCategories, tagCategories, tags, timeEntryTags } = schema;

type Db = ReturnType<typeof getDb>;

export class TagError extends Error {}

export type TagOption = { id: string; name: string; categoryId: string; categoryName: string };
export type CategoryWithTags = {
  id: string;
  name: string;
  archived: boolean;
  projectCount: number;
  tags: { id: string; name: string; archived: boolean; usageCount: number }[];
};

/** Aktive Tags in aktiven Kategorien – für Projektformular und Erfassung. */
export async function listActiveTags(db: Db): Promise<TagOption[]> {
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      categoryId: tagCategories.id,
      categoryName: tagCategories.name,
    })
    .from(tags)
    .innerJoin(tagCategories, eq(tags.categoryId, tagCategories.id))
    .where(and(isNull(tags.archivedAt), isNull(tagCategories.archivedAt)))
    .orderBy(asc(tagCategories.name), asc(tags.name));
  return rows;
}

/** Aktive Kategorien mit ihren aktiven Tags. */
export async function listActiveCategories(db: Db) {
  const [categories, tagRows] = await Promise.all([
    db
      .select({ id: tagCategories.id, name: tagCategories.name })
      .from(tagCategories)
      .where(isNull(tagCategories.archivedAt))
      .orderBy(asc(tagCategories.name)),
    listActiveTags(db),
  ]);
  return categories.map((c) => ({
    ...c,
    tags: tagRows.filter((t) => t.categoryId === c.id).map((t) => ({ id: t.id, name: t.name })),
  }));
}

/** Übersicht für die Tag-Verwaltung inkl. archivierter Einträge und Nutzung. */
export async function listCategoriesForAdmin(db: Db, includeArchived: boolean): Promise<CategoryWithTags[]> {
  const projectCount = sql<number>`(select count(*) from ${projectTagCategories} ptc where ptc.category_id = "tag_categories"."id")`;
  const usageCount = sql<number>`(select count(*) from ${timeEntryTags} tet where tet.tag_id = "tags"."id")`;
  const [categories, tagRows] = await Promise.all([
    db
      .select({ id: tagCategories.id, name: tagCategories.name, archivedAt: tagCategories.archivedAt, projectCount })
      .from(tagCategories)
      .orderBy(asc(tagCategories.name)),
    db
      .select({ id: tags.id, name: tags.name, categoryId: tags.categoryId, archivedAt: tags.archivedAt, usageCount })
      .from(tags)
      .orderBy(asc(tags.name)),
  ]);
  return categories
    .filter((c) => includeArchived || c.archivedAt === null)
    .map((c) => ({
      id: c.id,
      name: c.name,
      archived: c.archivedAt !== null,
      projectCount: Number(c.projectCount),
      tags: tagRows
        .filter((t) => t.categoryId === c.id && (includeArchived || t.archivedAt === null))
        .map((t) => ({ id: t.id, name: t.name, archived: t.archivedAt !== null, usageCount: Number(t.usageCount) })),
    }));
}

/* -------------------------------------------------------------------------- */
/* Schreiben (nur Admins, PRD 2)                                              */
/* -------------------------------------------------------------------------- */

function assertAdmin(actor: CurrentUser) {
  if (actor.role !== "admin") throw new TagError("Nur Admins können Tags und Kategorien verwalten.");
}

function cleanName(value: FormDataEntryValue | null, what: string) {
  const name = String(value ?? "").trim();
  if (!name) throw new TagError(`Bitte einen Namen für ${what} eingeben.`);
  if (name.length > 80) throw new TagError("Der Name ist zu lang.");
  return name;
}

async function assertUniqueCategory(db: Db, name: string, exceptId?: string) {
  const existing = await db
    .select({ id: tagCategories.id })
    .from(tagCategories)
    .where(sql`lower(${tagCategories.name}) = lower(${name})`)
    .get();
  if (existing && existing.id !== exceptId) throw new TagError(`Eine Kategorie „${name}“ gibt es schon.`);
}

async function assertUniqueTag(db: Db, name: string, exceptId?: string) {
  const existing = await db
    .select({ id: tags.id, category: tagCategories.name })
    .from(tags)
    .leftJoin(tagCategories, eq(tags.categoryId, tagCategories.id))
    .where(sql`lower(${tags.name}) = lower(${name})`)
    .get();
  if (existing && existing.id !== exceptId) {
    throw new TagError(`Einen Tag „${name}“ gibt es schon${existing.category ? ` (Kategorie „${existing.category}“)` : ""}.`);
  }
}

async function assertCategory(db: Db, id: string) {
  const category = await db.select().from(tagCategories).where(eq(tagCategories.id, id)).get();
  if (!category) throw new TagError("Diese Kategorie existiert nicht mehr.");
  return category;
}

export async function handleTagAction(db: Db, actor: CurrentUser, form: FormData) {
  try {
    await runTagAction(db, actor, form);
  } catch (error) {
    // Paralleles Anlegen mit gleichem Namen: freundlich melden statt Fehler 500.
    if (isUniqueViolation(error)) throw new TagError("Diesen Namen gibt es schon.");
    throw error;
  }
}

async function runTagAction(db: Db, actor: CurrentUser, form: FormData) {
  assertAdmin(actor);
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");

  switch (intent) {
    case "create-category": {
      const name = cleanName(form.get("name"), "die Kategorie");
      await assertUniqueCategory(db, name);
      await db.insert(tagCategories).values({ name });
      return;
    }
    case "rename-category": {
      await assertCategory(db, id);
      const name = cleanName(form.get("name"), "die Kategorie");
      await assertUniqueCategory(db, name, id);
      await db.update(tagCategories).set({ name }).where(eq(tagCategories.id, id));
      return;
    }
    case "archive-category":
    case "unarchive-category": {
      await assertCategory(db, id);
      await db
        .update(tagCategories)
        .set({ archivedAt: intent === "archive-category" ? new Date() : null })
        .where(eq(tagCategories.id, id));
      return;
    }
    case "create-tag": {
      const categoryId = String(form.get("categoryId") ?? "");
      const category = await assertCategory(db, categoryId);
      if (category.archivedAt) throw new TagError("In archivierten Kategorien können keine Tags angelegt werden.");
      const name = cleanName(form.get("name"), "den Tag");
      await assertUniqueTag(db, name);
      await db.insert(tags).values({ name, categoryId });
      return;
    }
    case "rename-tag": {
      const name = cleanName(form.get("name"), "den Tag");
      await assertUniqueTag(db, name, id);
      await db.update(tags).set({ name }).where(eq(tags.id, id));
      return;
    }
    case "archive-tag":
    case "unarchive-tag": {
      await db
        .update(tags)
        .set({ archivedAt: intent === "archive-tag" ? new Date() : null })
        .where(eq(tags.id, id));
      return;
    }
    default:
      throw new TagError("Unbekannte Aktion.");
  }
}
