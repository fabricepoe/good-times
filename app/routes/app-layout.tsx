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
  { to: "/team", label: "Team", icon: UsersIcon, ready: true },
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
      <aside className="sticky top-0 z-30 flex h-screen w-16 shrink-0 flex-col items-center border-r border-gray-alpha-400 bg-background-100 py-4">
        <nav className="flex flex-col gap-1">
          {nav.map(({ to, label, icon: IconCmp, ready }) =>
            ready ? (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                aria-label={label}
                className={({ isActive }) =>
                  `group relative flex size-10 items-center justify-center rounded-base ${
                    isActive ? "bg-gray-200 text-gray-1000" : "text-gray-900 hover:bg-gray-100"
                  }`
                }
              >
                <IconCmp size={20} />
                <NavTooltip label={label} />
              </NavLink>
            ) : (
              <span
                key={to}
                aria-label={label}
                tabIndex={0}
                className="group relative flex size-10 cursor-not-allowed items-center justify-center rounded-base text-gray-600"
              >
                <IconCmp size={20} />
                <NavTooltip label={label} />
              </span>
            ),
          )}
        </nav>

        {/* VORLÄUFIG: Nutzerwechsel für die Entwicklung, bis es einen Login gibt. */}
        <div className="mt-auto flex flex-col items-center gap-1">
          <NavLink
            to="/einstellungen"
            aria-label="Einstellungen"
            className={({ isActive }) =>
              `group text-label-12 relative flex size-9 items-center justify-center rounded-full bg-gray-1000 font-medium text-white hover:ring-2 hover:ring-gray-400 hover:ring-offset-2 ${
                isActive ? "ring-2 ring-blue-700 ring-offset-2" : ""
              }`
            }
          >
            {initials(user.name)}
            <NavTooltip label="Einstellungen" />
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

/** Tooltip rechts neben einem Navigationspunkt (Hover und Tastatur-Fokus). */
function NavTooltip({ label }: { label: string }) {
  return (
    <span
      role="tooltip"
      className="material-tooltip text-label-13 pointer-events-none absolute top-1/2 left-full z-40 ml-3 -translate-y-1/2 px-2.5 py-1.5 font-normal whitespace-nowrap opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {/* Spitze zeigt auf das Icon */}
      <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rotate-45 bg-gray-1000" />
      {label}
    </span>
  );
}
