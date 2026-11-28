import type { BatchItem } from "drizzle-orm/batch";

import type { getDb } from "~/db";

type Db = ReturnType<typeof getDb>;

/**
 * Führt mehrere Anweisungen atomar aus (D1-Batch = eine Transaktion).
 * Entweder alle gelingen oder keine – und parallele Batches überschneiden
 * sich nicht, weil D1 sie nacheinander abarbeitet.
 */
export async function runBatch(db: Db, items: (BatchItem<"sqlite"> | null | undefined | false)[]) {
  const list = items.filter(Boolean) as BatchItem<"sqlite">[];
  if (list.length === 0) return;
  await db.batch(list as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
}

function message(error: unknown) {
  const parts: string[] = [];
  let e: unknown = error;
  // Drizzle verpackt den D1-Fehler; die Ursache steckt in `cause`.
  for (let i = 0; e && i < 5; i++) {
    parts.push(e instanceof Error ? e.message : String(e));
    e = e instanceof Error ? e.cause : undefined;
  }
  return parts.join(" | ");
}

/** Verletzung einer Eindeutigkeitsregel (UNIQUE oder Primärschlüssel). */
export function isUniqueViolation(error: unknown) {
  return /UNIQUE constraint failed|PRIMARY KEY/i.test(message(error));
}

export function isForeignKeyViolation(error: unknown) {
  return /FOREIGN KEY constraint failed/i.test(message(error));
}
