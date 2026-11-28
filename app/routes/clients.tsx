import { useEffect, useState } from "react";
import { data, Link, useFetcher, useSearchParams } from "react-router";

import { PlusIcon } from "~/components/icons";
import { ColorPicker, ErrorBox, PageHeader, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { colorDot } from "~/lib/colors";
import { formatDuration } from "~/lib/format";
import { createClient, listClients, ProjectError, setClientArchived, updateClient } from "~/lib/projects.server";
import type { Route } from "./+types/clients";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Kunden – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const showArchived = new URL(request.url).searchParams.get("archiviert") === "1";
  const clients = await listClients(getDb(), { includeArchived: showArchived });
  return {
    clients: clients.map((c) => ({
      ...c,
      canEdit: user.role === "admin" || c.createdBy === user.id,
    })),
    showArchived,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const id = String(form.get("id") ?? "");
  try {
    switch (intent) {
      case "create":
        return { ok: true as const, client: await createClient(db, user, form) };
      case "update":
        await updateClient(db, user, id, form);
        break;
      case "archive":
        await setClientArchived(db, user, id, true);
        break;
      case "unarchive":
        await setClientArchived(db, user, id, false);
        break;
      default:
        throw new ProjectError("Unbekannte Aktion.");
    }
    return { ok: true as const, client: null };
  } catch (error) {
    if (error instanceof ProjectError) return data({ ok: false as const, error: error.message }, { status: 400 });
    throw error;
  }
}

type ClientRow = Route.ComponentProps["loaderData"]["clients"][number];

export default function ClientsPage({ loaderData }: Route.ComponentProps) {
  const { clients, showArchived } = loaderData;
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(false);

  return (
    <div>
      <PageHeader
        title="Kunden"
        actions={
          <>
            <Link to="/projekte" className={btn.secondary}>
              Zu den Projekten
            </Link>
            <button type="button" onClick={() => setCreating(true)} className={btn.primary}>
              <PlusIcon size={14} />
              Neuer Kunde
            </button>
          </>
        }
      />

      <div className="mx-auto max-w-4xl px-8 py-6">
        {creating && <ClientEditor onDone={() => setCreating(false)} />}

        <div className="mt-4 flex justify-end">
          <Link
            to={showArchived ? "?" : `?${new URLSearchParams({ ...Object.fromEntries(params), archiviert: "1" })}`}
            className={btn.ghost}
          >
            {showArchived ? "Archivierte ausblenden" : "Archivierte anzeigen"}
          </Link>
        </div>

        <div className="material-base mt-2 divide-y divide-gray-alpha-400">
          <div className="text-label-13 grid grid-cols-[1fr_120px_120px_200px] gap-4 bg-background-200 px-4 py-3 text-gray-900">
            <span>Kunde</span>
            <span className="text-right">Aktive Projekte</span>
            <span className="text-right">Erfasst</span>
            <span />
          </div>
          {clients.map((c) => (
            <ClientListRow key={c.id} client={c} />
          ))}
          {clients.length === 0 && (
            <p className="text-copy-14 px-4 py-10 text-center text-gray-900">Noch keine Kunden angelegt.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function ClientListRow({ client }: { client: ClientRow }) {
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);

  if (editing) return <ClientEditor client={client} onDone={() => setEditing(false)} />;

  return (
    <div className="grid grid-cols-[1fr_120px_120px_200px] items-center gap-4 px-4 py-3">
      <span className="text-label-14 flex items-center gap-2 font-medium">
        <span className={`size-2.5 rounded-full ${colorDot(client.color)}`} />
        <Link to={`/projekte?kunde=${client.id}&zugewiesen=alle`} className="hover:underline">
          {client.name}
        </Link>
        {client.archived && (
          <span className="text-label-12 rounded-full bg-gray-200 px-2 py-0.5 font-normal text-gray-900">archiviert</span>
        )}
      </span>
      <span className="text-label-14-mono text-right">{client.projectCount}</span>
      <span className="text-label-14-mono text-right">{client.loggedMinutes > 0 ? formatDuration(client.loggedMinutes) : "—"}</span>
      <span className="flex justify-end gap-1">
        {client.canEdit && (
          <>
            <button type="button" onClick={() => setEditing(true)} className={btn.ghost}>
              Bearbeiten
            </button>
            <fetcher.Form method="post">
              <input type="hidden" name="id" value={client.id} />
              <button type="submit" name="intent" value={client.archived ? "unarchive" : "archive"} className={btn.ghost}>
                {client.archived ? "Wiederherstellen" : "Archivieren"}
              </button>
            </fetcher.Form>
          </>
        )}
      </span>
      {fetcher.data && !fetcher.data.ok && (
        <div className="col-span-4">
          <ErrorBox>{fetcher.data.error}</ErrorBox>
        </div>
      )}
    </div>
  );
}

function ClientEditor({ client, onDone }: { client?: ClientRow; onDone: () => void }) {
  const fetcher = useFetcher<typeof action>();
  const [color, setColor] = useState(client?.color ?? "blue");

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) onDone();
  }, [fetcher.state, fetcher.data, onDone]);

  return (
    <fetcher.Form method="post" className="material-small flex flex-col gap-3 p-4">
      {client && <input type="hidden" name="id" value={client.id} />}
      <div className="flex flex-wrap gap-2">
        <input
          name="name"
          defaultValue={client?.name ?? ""}
          placeholder="Name des Kunden"
          aria-label="Name des Kunden"
          required
          autoFocus
          className={`${input} max-w-sm`}
        />
        <button type="submit" name="intent" value={client ? "update" : "create"} disabled={fetcher.state !== "idle"} className={btn.primary}>
          {client ? "Speichern" : "Anlegen"}
        </button>
        <button type="button" onClick={onDone} className={btn.ghost}>
          Abbrechen
        </button>
      </div>
      <ColorPicker name="color" value={color} onChange={setColor} />
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </fetcher.Form>
  );
}
