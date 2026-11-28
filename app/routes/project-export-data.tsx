import { eq } from "drizzle-orm";

import { getDb, schema } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { isIsoDate, todayInBerlin } from "~/lib/dates";
import type { ExportData } from "~/lib/export/types";
import { getProjectDetail } from "~/lib/projects.server";
import type { Route } from "./+types/project-export-data";

/**
 * Liefert die Daten für einen Kunden-Export als JSON. Die Datei selbst
 * (PDF/CSV/XLSX) entsteht im Browser – so bleibt die Rechenzeit im Worker klein.
 * Exportieren dürfen zugewiesene Personen und Admins (PRD 3.7).
 */
export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const from = url.searchParams.get("von");
  const to = url.searchParams.get("bis");
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
    return Response.json({ error: "Bitte einen gültigen Zeitraum wählen." }, { status: 400 });
  }

  const db = getDb();
  const detail = await getProjectDetail(db, user, params.id, { from, to });
  if (!detail) return Response.json({ error: "Projekt nicht gefunden." }, { status: 404 });
  if (!detail.isMember && user.role !== "admin") {
    return Response.json(
      { error: "Exportieren können nur Personen, die dem Projekt zugewiesen sind, und Admins." },
      { status: 403 },
    );
  }

  const settings = await db
    .select({ agencyName: schema.settings.agencyName, agencyLogo: schema.settings.agencyLogo })
    .from(schema.settings)
    .where(eq(schema.settings.id, 1))
    .get();

  const data: ExportData = {
    agencyName: settings?.agencyName ?? null,
    agencyLogo: settings?.agencyLogo ?? null,
    clientName: detail.project.clientName,
    projectName: detail.project.name,
    externalId: detail.project.externalId,
    from,
    to,
    createdOn: todayInBerlin(),
    canSeeMoney: detail.canSeeMoney,
    entries: detail.entries.map((e) => ({
      date: e.date,
      userName: e.userName,
      note: e.note,
      tags: e.tags,
      durationMinutes: e.durationMinutes,
      rateCents: e.rateCents,
      amountCents: e.amountCents,
    })),
  };
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
