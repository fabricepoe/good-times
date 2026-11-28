import { Form, Link, useSearchParams, useSubmit } from "react-router";

import { PlusIcon, SearchIcon } from "~/components/icons";
import { BudgetBar, PageHeader, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { colorDot } from "~/lib/colors";
import { formatDuration } from "~/lib/format";
import { formatEuro } from "~/lib/money";
import { listCategoryFilterOptions, listClients, listProjects, type ProjectFilters, type ProjectRow } from "~/lib/projects.server";
import type { Route } from "./+types/projects";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Projekte – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const url = new URL(request.url);
  const p = url.searchParams;

  const budget = p.get("budget");
  const filters: ProjectFilters = {
    q: p.get("q") ?? "",
    status: p.get("status") === "archiviert" ? "archived" : "active",
    // Standard: nur mir zugewiesene Projekte (PRD-Screenshot „Assigned to me“).
    assigned: p.get("zugewiesen") !== "alle",
    clientId: p.get("kunde") ?? "",
    categoryId: p.get("kategorie") ?? "",
    budget: budget === "with" || budget === "without" || budget === "over" ? budget : "",
  };

  const [projects, clients, categories] = await Promise.all([
    listProjects(db, user, filters),
    listClients(db),
    listCategoryFilterOptions(db),
  ]);
  return { projects, clients, categories };
}

type SortKey = "name" | "client" | "hours" | "budget" | "used" | "left";

function sortProjects(rows: ProjectRow[], key: SortKey, dir: "asc" | "desc") {
  const factor = dir === "asc" ? 1 : -1;
  const num = (v: number | null) => (v === null ? Number.NEGATIVE_INFINITY : v);
  return [...rows].sort((a, b) => {
    switch (key) {
      case "client":
        return factor * (a.clientName.localeCompare(b.clientName, "de") || a.name.localeCompare(b.name, "de"));
      case "hours":
        return factor * (a.loggedMinutes - b.loggedMinutes);
      case "budget":
        return factor * (num(a.budget) - num(b.budget));
      case "used":
        return factor * (num(a.percent) - num(b.percent));
      case "left":
        return factor * (num(a.left) - num(b.left));
      default:
        return factor * a.name.localeCompare(b.name, "de");
    }
  });
}

function formatBudgetValue(row: ProjectRow, value: number | null) {
  if (value === null) return "—";
  return row.budgetType === "hours" ? formatDuration(Math.abs(value)) : formatEuro(Math.abs(value));
}

export default function ProjectsPage({ loaderData }: Route.ComponentProps) {
  const { projects, clients, categories } = loaderData;
  const [params] = useSearchParams();
  const submit = useSubmit();

  const sort = (params.get("sort") as SortKey) ?? "client";
  const dir = params.get("dir") === "desc" ? "desc" : "asc";
  const rows = sortProjects(projects, sort, dir);
  const hasFilters = ["q", "status", "zugewiesen", "kunde", "kategorie", "budget"].some((k) => params.has(k));

  function sortHref(key: SortKey) {
    const next = new URLSearchParams(params);
    next.set("sort", key);
    next.set("dir", sort === key && dir === "asc" ? "desc" : "asc");
    return `?${next.toString()}`;
  }

  const SortHeader = ({ k, label, align = "left" }: { k: SortKey; label: string; align?: "left" | "right" }) => (
    <th className={`text-label-13 px-4 py-3 font-normal text-gray-900 ${align === "right" ? "text-right" : "text-left"}`}>
      <Link to={sortHref(k)} className="inline-flex items-center gap-1 hover:text-gray-1000">
        {label}
        {sort === k && <span aria-hidden>{dir === "asc" ? "↑" : "↓"}</span>}
      </Link>
    </th>
  );

  const select = "text-label-14 h-9 rounded-base border border-gray-alpha-400 bg-background-100 hover:bg-gray-100";

  return (
    <div>
      <PageHeader
        title="Projekte"
        actions={
          <>
            <Link to="/kunden" className={btn.secondary}>
              Kunden verwalten
            </Link>
            <Link to="/projekte/neu" className={btn.primary}>
              <PlusIcon size={14} />
              Neues Projekt
            </Link>
          </>
        }
      />

      <div className="px-8 py-6">
        <Form method="get" onChange={(e) => submit(e.currentTarget, { replace: true })} className="flex flex-col gap-3">
          {params.get("sort") && <input type="hidden" name="sort" value={sort} />}
          {params.get("dir") && <input type="hidden" name="dir" value={dir} />}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative w-full max-w-sm">
              <SearchIcon className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-900" />
              <input
                type="search"
                name="q"
                defaultValue={params.get("q") ?? ""}
                placeholder="Projekte durchsuchen …"
                aria-label="Projekte durchsuchen"
                className={`${input} pl-9`}
              />
            </label>
            <span className="text-label-14 text-gray-900">
              {rows.length} {rows.length === 1 ? "Projekt" : "Projekte"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select name="status" defaultValue={params.get("status") ?? ""} aria-label="Status" className={select}>
              <option value="">Aktive Projekte</option>
              <option value="archiviert">Archivierte Projekte</option>
            </select>
            <select name="zugewiesen" defaultValue={params.get("zugewiesen") ?? ""} aria-label="Zuweisung" className={select}>
              <option value="">Mir zugewiesen</option>
              <option value="alle">Alle Projekte</option>
            </select>
            <select name="kategorie" defaultValue={params.get("kategorie") ?? ""} aria-label="Tag-Kategorie" className={select}>
              <option value="">Jede Tag-Kategorie</option>
              {categories.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select name="budget" defaultValue={params.get("budget") ?? ""} aria-label="Budget" className={select}>
              <option value="">Jedes Budget</option>
              <option value="with">Mit Budget</option>
              <option value="without">Ohne Budget</option>
              <option value="over">Budget überschritten</option>
            </select>
            <select name="kunde" defaultValue={params.get("kunde") ?? ""} aria-label="Kunde" className={select}>
              <option value="">Jeder Kunde</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {hasFilters && (
              <Link to="/projekte" className={btn.ghost}>
                Filter zurücksetzen
              </Link>
            )}
          </div>
        </Form>

        <div className="material-base mt-6 overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse">
            <thead className="border-b border-gray-alpha-400 bg-background-200">
              <tr>
                <SortHeader k="name" label="Projekt" />
                <SortHeader k="client" label="Kunde" />
                <SortHeader k="hours" label="Erfasste Stunden" align="right" />
                <SortHeader k="budget" label="Budget" align="right" />
                <SortHeader k="used" label="Verbrauch" />
                <SortHeader k="left" label="Restbudget" align="right" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-b border-gray-alpha-400 last:border-0 hover:bg-gray-100">
                  <td className="px-4 py-3">
                    <Link to={`/projekte/${p.id}`} className="text-label-14 flex items-center gap-2 font-medium hover:underline">
                      <span className={`size-2.5 shrink-0 rounded-full ${colorDot(p.color)}`} />
                      {p.externalId ? `${p.externalId} – ${p.name}` : p.name}
                    </Link>
                  </td>
                  <td className="text-label-14 px-4 py-3 text-gray-900">{p.clientName}</td>
                  <td className="text-label-14-mono px-4 py-3 text-right">
                    {p.loggedMinutes > 0 ? formatDuration(p.loggedMinutes) : "—"}
                  </td>
                  <td className="text-label-14-mono px-4 py-3 text-right">{formatBudgetValue(p, p.budget)}</td>
                  <td className="w-48 px-4 py-3">
                    <BudgetBar percent={p.percent} />
                  </td>
                  <td className={`text-label-14-mono px-4 py-3 text-right ${p.left !== null && p.left < 0 ? "text-red-900" : ""}`}>
                    {p.left !== null && p.left < 0 ? "−" : ""}
                    {formatBudgetValue(p, p.left)}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-copy-14 px-4 py-12 text-center text-gray-900">
                    Keine Projekte gefunden.{" "}
                    {params.get("zugewiesen") !== "alle" && "Du siehst nur Projekte, denen du zugewiesen bist. "}
                    <Link to="/projekte/neu" className="text-gray-1000 underline">
                      Neues Projekt anlegen
                    </Link>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
