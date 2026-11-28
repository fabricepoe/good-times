import { useEffect, useState } from "react";
import { data, Link, useFetcher, useSearchParams } from "react-router";

import { PlusIcon } from "~/components/icons";
import { ErrorBox, PageHeader, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import { handleTagAction, listCategoriesForAdmin, TagError, type CategoryWithTags } from "~/lib/tags.server";
import type { Route } from "./+types/tags";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Tags – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const showArchived = new URL(request.url).searchParams.get("archiviert") === "1";
  return {
    categories: await listCategoriesForAdmin(getDb(), showArchived),
    canManage: user.role === "admin",
    showArchived,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  try {
    await handleTagAction(getDb(), user, await request.formData());
    return { ok: true as const };
  } catch (error) {
    if (error instanceof TagError) return data({ ok: false as const, error: error.message }, { status: 400 });
    throw error;
  }
}

export default function TagsPage({ loaderData }: Route.ComponentProps) {
  const { categories, canManage, showArchived } = loaderData;
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(false);

  return (
    <div>
      <PageHeader
        title="Tags"
        actions={
          canManage && (
            <button type="button" onClick={() => setCreating(true)} className={btn.primary}>
              <PlusIcon size={14} />
              Neue Kategorie
            </button>
          )
        }
      />

      <div className="mx-auto max-w-4xl px-8 py-6">
        <p className="text-copy-14 max-w-2xl text-gray-900">
          Tags gelten für den ganzen Workspace und sind in Kategorien sortiert. Im Projekt wählst du, welche
          Kategorien zur Verfügung stehen – deren Tags lassen sich dann beim Erfassen auswählen.
          {!canManage && " Anlegen und Bearbeiten können nur Admins."}
        </p>

        {creating && (
          <div className="mt-4">
            <NameForm
              intent="create-category"
              placeholder="Name der Kategorie, z. B. Leistungsart"
              submitLabel="Anlegen"
              onDone={() => setCreating(false)}
            />
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <Link
            to={showArchived ? "?" : `?${new URLSearchParams({ ...Object.fromEntries(params), archiviert: "1" })}`}
            className={btn.ghost}
          >
            {showArchived ? "Archivierte ausblenden" : "Archivierte anzeigen"}
          </Link>
        </div>

        <div className="mt-2 flex flex-col gap-4">
          {categories.map((c) => (
            <CategoryCard key={c.id} category={c} canManage={canManage} />
          ))}
          {categories.length === 0 && (
            <p className="text-copy-14 material-base px-4 py-10 text-center text-gray-900">
              Noch keine Kategorien angelegt.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CategoryCard({ category, canManage }: { category: CategoryWithTags; canManage: boolean }) {
  const fetcher = useFetcher<typeof action>();
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);

  return (
    <section className={`material-base p-4 ${category.archived ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renaming ? (
          <NameForm
            intent="rename-category"
            id={category.id}
            defaultValue={category.name}
            submitLabel="Speichern"
            onDone={() => setRenaming(false)}
          />
        ) : (
          <h2 className="text-heading-16 flex items-center gap-2">
            {category.name}
            {category.archived && (
              <span className="text-label-12 rounded-full bg-gray-200 px-2 py-0.5 font-normal text-gray-900">archiviert</span>
            )}
            <span className="text-label-13 font-normal text-gray-900">
              · {category.projectCount} {category.projectCount === 1 ? "Projekt" : "Projekte"}
            </span>
          </h2>
        )}
        {canManage && !renaming && (
          <div className="flex gap-1">
            {!category.archived && (
              <button type="button" onClick={() => setAdding(true)} className={btn.ghost}>
                <PlusIcon size={14} />
                Tag
              </button>
            )}
            <button type="button" onClick={() => setRenaming(true)} className={btn.ghost}>
              Umbenennen
            </button>
            <fetcher.Form method="post">
              <input type="hidden" name="id" value={category.id} />
              <button
                type="submit"
                name="intent"
                value={category.archived ? "unarchive-category" : "archive-category"}
                className={btn.ghost}
              >
                {category.archived ? "Wiederherstellen" : "Archivieren"}
              </button>
            </fetcher.Form>
          </div>
        )}
      </div>

      {fetcher.data && !fetcher.data.ok && (
        <div className="mt-2">
          <ErrorBox>{fetcher.data.error}</ErrorBox>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {category.tags.map((t) => (
          <TagChip key={t.id} tag={t} canManage={canManage} />
        ))}
        {category.tags.length === 0 && !adding && (
          <span className="text-copy-14 text-gray-900">Noch keine Tags in dieser Kategorie.</span>
        )}
      </div>

      {adding && (
        <div className="mt-3">
          <NameForm
            intent="create-tag"
            extra={{ categoryId: category.id }}
            placeholder="Name des Tags, z. B. Konzept"
            submitLabel="Hinzufügen"
            keepOpen
            onDone={() => setAdding(false)}
          />
        </div>
      )}
    </section>
  );
}

function TagChip({ tag, canManage }: { tag: CategoryWithTags["tags"][number]; canManage: boolean }) {
  const fetcher = useFetcher<typeof action>();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return <NameForm intent="rename-tag" id={tag.id} defaultValue={tag.name} submitLabel="Speichern" onDone={() => setEditing(false)} />;
  }

  return (
    <span
      className={`text-label-13 group/tag flex h-8 items-center gap-2 rounded-full border border-gray-alpha-400 pr-1 pl-3 ${
        tag.archived ? "bg-gray-100 text-gray-900 line-through" : ""
      }`}
      title={`${tag.usageCount} ${tag.usageCount === 1 ? "Eintrag" : "Einträge"}`}
    >
      {tag.name}
      <span className="text-label-12 text-gray-900">{tag.usageCount}</span>
      {canManage && (
        <span className="flex gap-0.5 opacity-60 group-hover/tag:opacity-100">
          <button type="button" onClick={() => setEditing(true)} className="text-label-12 rounded-full px-2 py-1 hover:bg-gray-200">
            Ändern
          </button>
          <fetcher.Form method="post">
            <input type="hidden" name="id" value={tag.id} />
            <button
              type="submit"
              name="intent"
              value={tag.archived ? "unarchive-tag" : "archive-tag"}
              className="text-label-12 rounded-full px-2 py-1 hover:bg-gray-200"
            >
              {tag.archived ? "Wiederherstellen" : "Archivieren"}
            </button>
          </fetcher.Form>
        </span>
      )}
    </span>
  );
}

/** Kleines Formular für Namen (anlegen/umbenennen). */
function NameForm({
  intent,
  id,
  extra,
  defaultValue = "",
  placeholder,
  submitLabel,
  keepOpen = false,
  onDone,
}: {
  intent: string;
  id?: string;
  extra?: Record<string, string>;
  defaultValue?: string;
  placeholder?: string;
  submitLabel: string;
  /** Nach dem Speichern offen bleiben (zum Anlegen mehrerer Tags). */
  keepOpen?: boolean;
  onDone: () => void;
}) {
  const fetcher = useFetcher<typeof action>();
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      if (keepOpen) setValue("");
      else onDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  return (
    <fetcher.Form method="post" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="intent" value={intent} />
        {id && <input type="hidden" name="id" value={id} />}
        {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <input
          name="name"
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
          onKeyDown={(e) => e.key === "Escape" && onDone()}
          placeholder={placeholder}
          aria-label={placeholder ?? "Name"}
          required
          autoFocus
          className={`${input} max-w-xs`}
        />
        <button type="submit" disabled={fetcher.state !== "idle"} className={btn.primary}>
          {submitLabel}
        </button>
        <button type="button" onClick={onDone} className={btn.ghost}>
          {keepOpen ? "Fertig" : "Abbrechen"}
        </button>
      </div>
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </fetcher.Form>
  );
}
