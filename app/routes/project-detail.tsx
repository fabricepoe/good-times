import { useState } from "react";
import { data, Form, Link, redirect, useSubmit } from "react-router";

import { ExportDialog } from "~/components/export-dialog";

import { ChevronLeftIcon } from "~/components/icons";
import { BudgetBar, ErrorBox, btn } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { colorDot } from "~/lib/colors";
import { addDays, formatDate, isIsoDate, todayInBerlin } from "~/lib/dates";
import { formatDuration } from "~/lib/format";
import { formatEuro } from "~/lib/money";
import { deleteProject, getProjectDetail, ProjectError, setProjectArchived } from "~/lib/projects.server";
import type { Route } from "./+types/project-detail";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.project.name ?? "Projekt"} – Good Times` }];
}

function monthRange(anyDay: string) {
  const from = `${anyDay.slice(0, 7)}-01`;
  const [y, m] = anyDay.split("-").map(Number);
  const nextFirst = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { from, to: addDays(nextFirst, -1) };
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const url = new URL(request.url);
  const today = todayInBerlin();
  const current = monthRange(today);
  const from = url.searchParams.get("von");
  const to = url.searchParams.get("bis");
  const range = {
    from: isIsoDate(from) ? from : current.from,
    to: isIsoDate(to) ? to : current.to,
  };

  const detail = await getProjectDetail(getDb(), user, params.id, range);
  if (!detail) throw new Response("Projekt nicht gefunden", { status: 404 });
  return {
    ...detail,
    range,
    presets: {
      thisMonth: current,
      lastMonth: monthRange(addDays(current.from, -1)),
    },
    isAdmin: user.role === "admin",
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const intent = String((await request.formData()).get("intent") ?? "");
  try {
    if (intent === "archive") await setProjectArchived(db, user, params.id, true);
    else if (intent === "unarchive") await setProjectArchived(db, user, params.id, false);
    else if (intent === "delete") {
      await deleteProject(db, user, params.id);
      return redirect("/projekte");
    }
    return { error: null };
  } catch (error) {
    if (error instanceof ProjectError) return data({ error: error.message }, { status: 400 });
    throw error;
  }
}

export default function ProjectDetailPage({ loaderData, actionData }: Route.ComponentProps) {
  const d = loaderData;
  const { project } = d;
  const submit = useSubmit();
  const [exporting, setExporting] = useState(false);
  const canExport = d.isMember || d.isAdmin;
  const rangeMinutes = d.entries.reduce((s, e) => s + e.durationMinutes, 0);
  const rangeCents = d.entries.reduce((s, e) => s + (e.amountCents ?? 0), 0);
  const showMoney = d.canSeeMoney && d.entries.some((e) => e.rateCents != null);
  const budgetLabel = (v: number | null) =>
    v === null ? "—" : d.budgetType === "hours" ? formatDuration(Math.abs(v)) : formatEuro(Math.abs(v));

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <Link to="/projekte" className="text-label-14 inline-flex items-center gap-1 text-gray-900 hover:text-gray-1000">
        <ChevronLeftIcon size={14} />
        Projekte
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-heading-32 flex items-center gap-3">
            <span className={`size-4 rounded-full ${colorDot(project.color)}`} />
            {project.name}
            {project.archived && (
              <span className="text-label-13 rounded-full bg-gray-200 px-2 py-0.5 font-normal text-gray-900">archiviert</span>
            )}
          </h1>
          <p className="text-copy-16 mt-1 text-gray-900">
            {project.clientName}
            {project.externalId && <span className="font-mono"> · {project.externalId}</span>}
          </p>
          {project.description && <p className="text-copy-14 mt-2 max-w-2xl">{project.description}</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          {canExport && (
            <button type="button" onClick={() => setExporting(true)} className={btn.secondary}>
              Exportieren
            </button>
          )}
          {d.canEdit && (
            <>
              <Form method="post">
                <button type="submit" name="intent" value={project.archived ? "unarchive" : "archive"} className={btn.secondary}>
                  {project.archived ? "Wiederherstellen" : "Archivieren"}
                </button>
              </Form>
              <Link to={`/projekte/${project.id}/bearbeiten`} className={btn.primary}>
                Bearbeiten
              </Link>
            </>
          )}
          {d.isAdmin && d.totalMinutes === 0 && (
            <Form
              method="post"
              onSubmit={(e) => {
                if (!window.confirm("Projekt endgültig löschen? Das kann nicht rückgängig gemacht werden.")) e.preventDefault();
              }}
            >
              <button type="submit" name="intent" value="delete" className={btn.danger}>
                Löschen
              </button>
            </Form>
          )}
        </div>
      </div>

      {actionData?.error && (
        <div className="mt-4">
          <ErrorBox>{actionData.error}</ErrorBox>
        </div>
      )}

      {/* Kennzahlen */}
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="material-base p-4">
          <div className="text-label-13 text-gray-900">Insgesamt erfasst</div>
          <div className="text-heading-24 mt-1 font-mono">{formatDuration(d.totalMinutes)}</div>
        </div>
        <div className="material-base p-4">
          <div className="text-label-13 text-gray-900">
            Budget {d.budgetType === "hours" ? "(Stunden)" : d.budgetType === "money" ? "(Geld)" : ""}
          </div>
          {d.budget !== null ? (
            <>
              <div className="text-heading-24 mt-1 font-mono">
                {budgetLabel(d.used)} <span className="text-gray-900">/ {budgetLabel(d.budget)}</span>
              </div>
              <div className="mt-2">
                <BudgetBar percent={d.percent} />
              </div>
              <div className={`text-label-13 mt-1 ${d.left !== null && d.left < 0 ? "text-red-900" : "text-gray-900"}`}>
                {d.left !== null && d.left < 0 ? `${budgetLabel(d.left)} überschritten` : `${budgetLabel(d.left)} übrig`}
              </div>
            </>
          ) : (
            <div className="text-heading-24 mt-1 text-gray-700">{d.canSeeMoney ? "Kein Budget" : "—"}</div>
          )}
        </div>
        <div className="material-base p-4">
          <div className="text-label-13 text-gray-900">Stundensatz</div>
          <div className="text-heading-24 mt-1 font-mono">
            {!d.canSeeMoney
              ? "nicht sichtbar"
              : project.hourlyRateCents != null
                ? `${formatEuro(project.hourlyRateCents)} für alle`
                : d.members.some((m) => m.hourlyRateCents != null)
                  ? "Individuell"
                  : "Kein Satz"}
          </div>
          {project.requireNote && <div className="text-label-13 mt-1 text-gray-900">Notiz beim Buchen erforderlich</div>}
        </div>
      </div>

      {/* Personen */}
      <section className="mt-6">
        <h2 className="text-heading-20">Zugewiesene Personen</h2>
        {project.teams.length > 0 && (
          <p className="text-copy-14 mt-1 text-gray-900">
            Über {project.teams.length === 1 ? "Team" : "Teams"}: {project.teams.join(", ")} – deren Mitglieder sind automatisch dabei.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {d.members.map((m) => (
            <span key={m.userId} className="text-label-14 rounded-full border border-gray-alpha-400 px-3 py-1">
              {m.name}
              {d.canSeeMoney && m.hourlyRateCents != null && (
                <span className="font-mono text-gray-900"> · {formatEuro(m.hourlyRateCents)}/h</span>
              )}
            </span>
          ))}
          {d.members.length === 0 && <span className="text-copy-14 text-gray-900">Niemand zugewiesen.</span>}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-heading-20">Tag-Kategorien</h2>
        <p className="text-copy-14 mt-2 text-gray-900">
          {project.tagCategories.length > 0 ? project.tagCategories.join(", ") : "Keine – beim Erfassen stehen keine Tags zur Auswahl."}
        </p>
      </section>

      {/* Einträge im Zeitraum */}
      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-heading-20">Einträge</h2>
          <Form method="get" onChange={(e) => submit(e.currentTarget, { replace: true })} className="flex flex-wrap items-center gap-2">
            <Link
              to={`?von=${d.presets.thisMonth.from}&bis=${d.presets.thisMonth.to}`}
              className={btn.ghost}
            >
              Dieser Monat
            </Link>
            <Link
              to={`?von=${d.presets.lastMonth.from}&bis=${d.presets.lastMonth.to}`}
              className={btn.ghost}
            >
              Letzter Monat
            </Link>
            <input type="date" name="von" defaultValue={d.range.from} key={`von-${d.range.from}`} aria-label="Von" className="text-label-14 h-9 w-40 rounded-base border border-gray-alpha-400 bg-background-100 px-2" />
            <span className="text-gray-900">–</span>
            <input type="date" name="bis" defaultValue={d.range.to} key={`bis-${d.range.to}`} aria-label="Bis" className="text-label-14 h-9 w-40 rounded-base border border-gray-alpha-400 bg-background-100 px-2" />
          </Form>
        </div>

        {d.byPerson.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {d.byPerson.map((p) => (
              <span key={p.name} className="text-label-13 rounded-base bg-gray-100 px-2 py-1">
                {p.name}: <span className="font-mono">{formatDuration(p.minutes)}</span>
                {showMoney && <span className="font-mono"> · {formatEuro(p.cents)}</span>}
              </span>
            ))}
          </div>
        )}

        <div className="material-base mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead className="border-b border-gray-alpha-400 bg-background-200">
              <tr className="text-label-13 text-left text-gray-900">
                <th className="px-4 py-3 font-normal">Datum</th>
                <th className="px-4 py-3 font-normal">Person</th>
                <th className="px-4 py-3 font-normal">Notiz</th>
                <th className="px-4 py-3 font-normal">Tags</th>
                <th className="px-4 py-3 text-right font-normal">Dauer</th>
                {showMoney && <th className="px-4 py-3 text-right font-normal">Betrag</th>}
              </tr>
            </thead>
            <tbody>
              {d.entries.map((e) => (
                <tr key={e.id} className="border-b border-gray-alpha-400 last:border-0">
                  <td className="text-label-14-mono px-4 py-2.5 whitespace-nowrap">{formatDate(e.date)}</td>
                  <td className="text-label-14 px-4 py-2.5 whitespace-nowrap">{e.userName}</td>
                  <td className="text-copy-14 px-4 py-2.5">{e.note ?? <span className="text-gray-700">—</span>}</td>
                  <td className="text-label-13 px-4 py-2.5 text-gray-900">{e.tags.join(", ") || "—"}</td>
                  <td className="text-label-14-mono px-4 py-2.5 text-right">{formatDuration(e.durationMinutes)}</td>
                  {showMoney && (
                    <td className="text-label-14-mono px-4 py-2.5 text-right">
                      {e.amountCents != null ? formatEuro(e.amountCents) : "—"}
                    </td>
                  )}
                </tr>
              ))}
              {d.entries.length === 0 && (
                <tr>
                  <td colSpan={showMoney ? 6 : 5} className="text-copy-14 px-4 py-10 text-center text-gray-900">
                    Keine Einträge zwischen {formatDate(d.range.from)} und {formatDate(d.range.to)}.
                  </td>
                </tr>
              )}
            </tbody>
            {d.entries.length > 0 && (
              <tfoot className="border-t border-gray-alpha-400 bg-background-200">
                <tr>
                  <td colSpan={4} className="text-label-14 px-4 py-3 font-medium">
                    Summe {formatDate(d.range.from)} – {formatDate(d.range.to)}
                  </td>
                  <td className="text-label-14-mono px-4 py-3 text-right font-medium">{formatDuration(rangeMinutes)}</td>
                  {showMoney && <td className="text-label-14-mono px-4 py-3 text-right font-medium">{formatEuro(rangeCents)}</td>}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
      {exporting && (
        <ExportDialog
          projectId={project.id}
          canSeeMoney={d.canSeeMoney}
          defaultFrom={d.range.from}
          defaultTo={d.range.to}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  );
}
