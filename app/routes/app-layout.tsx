import { NavLink, Outlet, useSubmit } from "react-router";

import { BuildingIcon, ChartIcon, ClockIcon, FolderIcon, TagIcon, UsersIcon } from "~/components/icons";
import { RunningTimer } from "~/components/running-timer";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { getRunningEntry, listActiveUsers } from "~/lib/time-entries.server";
import type { Route } from "./+types/app-layout";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const [running, devUsers] = await Promise.all([
    getRunningEntry(db, user.id),
    listActiveUsers(db),
  ]);
  return {
    user: { id: user.id, name: user.name, role: user.role },
    running,
    devUsers,
  };
}

const nav = [
  { to: "/", label: "Zeiterfassung", icon: ClockIcon, ready: true },
  { to: "/projekte", label: "Projekte", icon: FolderIcon, ready: true },
  { to: "/kunden", label: "Kunden", icon: BuildingIcon, ready: true },
  { to: "/mitarbeiter", label: "Mitarbeiter & Teams", icon: UsersIcon, ready: true },
  { to: "/tags", label: "Tags", icon: TagIcon, ready: true },
  { to: "/reports", label: "Exporte (folgt)", icon: ChartIcon, ready: false },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  const { user, running, devUsers } = loaderData;
  const submit = useSubmit();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-16 shrink-0 flex-col items-center border-r border-gray-alpha-400 py-4">
        <nav className="flex flex-col gap-1">
          {nav.map(({ to, label, icon: IconCmp, ready }) =>
            ready ? (
              <NavLink
                key={to}
                to={to}
                title={label}
                aria-label={label}
                className={({ isActive }) =>
                  `flex size-10 items-center justify-center rounded-base ${
                    isActive ? "bg-gray-200 text-gray-1000" : "text-gray-900 hover:bg-gray-100"
                  }`
                }
              >
                <IconCmp size={20} />
              </NavLink>
            ) : (
              <span
                key={to}
                title={label}
                aria-label={label}
                className="flex size-10 cursor-not-allowed items-center justify-center rounded-base text-gray-600"
              >
                <IconCmp size={20} />
              </span>
            ),
          )}
        </nav>

        {/* VORLÄUFIG: Nutzerwechsel für die Entwicklung, bis es einen Login gibt. */}
        <div className="mt-auto flex flex-col items-center gap-1" title="Angemeldet als (Entwicklung)">
          <NavLink
            to="/einstellungen"
            title={`${user.name} – Einstellungen`}
            aria-label="Einstellungen"
            className={({ isActive }) =>
              `text-label-12 flex size-9 items-center justify-center rounded-full bg-gray-1000 font-medium text-white hover:ring-2 hover:ring-gray-400 hover:ring-offset-2 ${
                isActive ? "ring-2 ring-blue-700 ring-offset-2" : ""
              }`
            }
          >
            {initials(user.name)}
          </NavLink>
          <select
            aria-label="Nutzer wechseln (Entwicklung)"
            value={user.id}
            onChange={(e) =>
              submit({ userId: e.currentTarget.value }, { method: "post", action: "/dev-user" })
            }
            className="select-plain text-label-12 w-14 cursor-pointer truncate rounded-base bg-transparent text-center text-gray-900 hover:bg-gray-100"
          >
            {devUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {u.role === "admin" ? " (Admin)" : ""}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <Outlet />
      </div>

      {running && <RunningTimer entry={running} />}
    </div>
  );
}
