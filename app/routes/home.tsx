import { asc, eq, isNull } from "drizzle-orm";

import { getDb, schema } from "~/db";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Good Times – Zeiterfassung" }];
}

export async function loader() {
  const db = getDb();
  const projects = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      color: schema.projects.color,
      externalId: schema.projects.externalId,
      client: schema.clients.name,
    })
    .from(schema.projects)
    .innerJoin(schema.clients, eq(schema.projects.clientId, schema.clients.id))
    .where(isNull(schema.projects.archivedAt))
    .orderBy(asc(schema.projects.name));
  return { projects };
}

// Feste Klassen, damit Tailwind sie beim Build findet.
const blockColors: Record<string, string> = {
  blue: "bg-blue-700",
  green: "bg-green-700",
  teal: "bg-teal-700",
  purple: "bg-purple-700",
  pink: "bg-pink-700",
  red: "bg-red-700",
  amber: "bg-amber-700",
  gray: "bg-gray-700",
};

export default function Home({ loaderData }: Route.ComponentProps) {
  const { projects } = loaderData;

  return (
    <main className="mx-auto max-w-3xl p-8">
      <p className="text-label-12 uppercase tracking-wide text-gray-900">
        Setup-Check
      </p>
      <h1 className="text-heading-32 mt-1">Good Times</h1>
      <p className="text-copy-16 mt-2 text-gray-900">
        Projektgerüst läuft: Cloudflare Workers, React Router, D1, Drizzle und
        Geist-Design. Die Zeiterfassung folgt als Nächstes.
      </p>

      <section className="material-base mt-8 p-4">
        <h2 className="text-heading-16">
          Aktive Projekte aus der Datenbank{" "}
          <span className="text-label-14-mono text-gray-900">
            ({projects.length})
          </span>
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {projects.map((p) => (
            <li
              key={p.id}
              className={`${blockColors[p.color] ?? blockColors.blue} rounded-medium p-3 text-white`}
            >
              <div className="text-heading-14">
                {p.externalId ? `${p.externalId}, ${p.name}` : p.name}
              </div>
              <div className="text-label-13 text-white/70">{p.client}</div>
              <div className="text-label-14-mono mt-6 text-right">0h 00m</div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
