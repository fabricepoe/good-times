import { asc, eq } from "drizzle-orm";
import { createCookie } from "react-router";

import { getDb, schema } from "~/db";

/**
 * VORLÄUFIG: Entwicklungs-Login ohne Passwort.
 *
 * Bis die Login-Methode entschieden ist (PRD 3.10), wählt man den Nutzer über
 * ein Cookie aus (Umschalter unten in der Seitenleiste). Ohne Cookie gilt der
 * erste aktive Admin. Vor echten Daten durch richtige Anmeldung ersetzen.
 */
export const devUserCookie = createCookie("gt_dev_user", {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  maxAge: 60 * 60 * 24 * 365,
});

export type CurrentUser = typeof schema.users.$inferSelect;

export async function requireUser(request: Request): Promise<CurrentUser> {
  const db = getDb();
  const cookieUserId = await devUserCookie.parse(request.headers.get("Cookie"));

  if (typeof cookieUserId === "string") {
    const user = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, cookieUserId))
      .get();
    if (user?.active) return user;
  }

  const fallback = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.active, true))
    .orderBy(asc(schema.users.role), asc(schema.users.name))
    .get();

  if (!fallback) {
    throw new Response(
      "Es gibt noch keine Nutzer. Lokal Beispieldaten laden mit: npm run db:seed:local",
      { status: 503 },
    );
  }
  return fallback;
}
