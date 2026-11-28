import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Datenmodell laut docs/PRD.md, Abschnitt 6.
 *
 * Konventionen:
 * - IDs sind UUIDs (Text).
 * - Dauern in ganzen Minuten, Stundensätze in Cent (Integer).
 * - Beträge werden nie gespeichert, sondern aus Dauer × wirksamem Satz berechnet.
 * - Kalendertage als Text `YYYY-MM-DD`, Uhrzeiten als Text `HH:MM`.
 * - Zeitstempel als Unix-Millisekunden.
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** Vertragliche Wochenarbeitszeit in Minuten (Standard 40 h). Mehr buchen ist erlaubt. */
  weeklyCapacityMinutes: integer("weekly_capacity_minutes").notNull().default(2400),
  createdAt: createdAt(),
});

export const clients = sqliteTable("clients", {
  id: id(),
  name: text("name").notNull(),
  /** Name einer Geist-Farbskala, z. B. "blue", "green". */
  color: text("color").notNull().default("blue"),
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  createdBy: text("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id),
    name: text("name").notNull(),
    color: text("color").notNull().default("blue"),
    useClientColor: integer("use_client_color", { mode: "boolean" })
      .notNull()
      .default(false),
    description: text("description"),
    /** z. B. Angebots- oder Auftragsnummer wie "AG-10_26-2557". */
    externalId: text("external_id"),
    requireNote: integer("require_note", { mode: "boolean" })
      .notNull()
      .default(false),
    hourlyRateCents: integer("hourly_rate_cents"),
    budgetType: text("budget_type", { enum: ["none", "hours", "money"] })
      .notNull()
      .default("none"),
    /** Stunden-Budget in Minuten oder Geld-Budget in Cent, je nach budgetType. */
    budgetValue: integer("budget_value"),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdBy: text("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("projects_client_idx").on(t.clientId)],
);

export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    /** Überschreibt den Projektsatz; null = Projektsatz gilt. */
    hourlyRateCents: integer("hourly_rate_cents"),
    /**
     * true = einzeln zugewiesen. false = nur über ein Team des Projekts
     * zugewiesen; verschwindet, wenn die Person das Team verlässt.
     */
    direct: integer("direct", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
  ],
);

/** Teams fassen Mitarbeiter zusammen, z. B. „Design“. */
export const teams = sqliteTable("teams", {
  id: id(),
  name: text("name").notNull().unique(),
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

export const teamMembers = sqliteTable(
  "team_members",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] }), index("team_members_user_idx").on(t.userId)],
);

/** Einem Projekt zugewiesene Teams: alle Team-Mitglieder sind automatisch im Projekt. */
export const projectTeams = sqliteTable(
  "project_teams",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.teamId] })],
);

/** Tag-Kategorien gelten für den ganzen Workspace, z. B. „Leistungsart“. */
export const tagCategories = sqliteTable("tag_categories", {
  id: id(),
  name: text("name").notNull().unique(),
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

export const tags = sqliteTable(
  "tags",
  {
    id: id(),
    name: text("name").notNull().unique(),
    /** Jeder Tag gehört zu genau einer Kategorie (in der App Pflicht). */
    categoryId: text("category_id").references(() => tagCategories.id),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("tags_category_idx").on(t.categoryId)],
);

/** Welche Tag-Kategorien in einem Projekt beim Buchen zur Auswahl stehen. */
export const projectTagCategories = sqliteTable(
  "project_tag_categories",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => tagCategories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.categoryId] })],
);

export const timeEntries = sqliteTable(
  "time_entries",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id),
    date: text("date").notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    startTime: text("start_time"),
    endTime: text("end_time"),
    note: text("note"),
    /** Gesetzt, solange ein Timer läuft. */
    timerStartedAt: integer("timer_started_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    createdBy: text("created_by").references(() => users.id),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
    updatedBy: text("updated_by").references(() => users.id),
  },
  (t) => [
    index("time_entries_user_date_idx").on(t.userId, t.date),
    index("time_entries_project_date_idx").on(t.projectId, t.date),
    // Pro Nutzer höchstens ein laufender Timer.
    uniqueIndex("time_entries_one_timer_per_user")
      .on(t.userId)
      .where(sql`${t.timerStartedAt} is not null`),
    check("duration_range", sql`${t.durationMinutes} between 0 and 1440`),
  ],
);

export const timeEntryTags = sqliteTable(
  "time_entry_tags",
  {
    timeEntryId: text("time_entry_id")
      .notNull()
      .references(() => timeEntries.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.timeEntryId, t.tagId] })],
);

/** Einzeilige Tabelle für Workspace-Einstellungen (id = 1). */
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey().default(1),
  /** Globale Sperre: Einträge bis einschließlich dieses Datums sind gesperrt. */
  lockedUntil: text("locked_until"),
  agencyName: text("agency_name"),
  agencyLogo: text("agency_logo"),
  updatedBy: text("updated_by").references(() => users.id),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});
