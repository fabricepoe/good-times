import { data, Link, redirect } from "react-router";

import { ChevronLeftIcon } from "~/components/icons";
import { ProjectForm } from "~/components/project-form";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import {
  canEditProject,
  getProjectForEdit,
  listClients,
  listUsersForAssignment,
  ProjectError,
  readProjectInput,
  updateProject,
} from "~/lib/projects.server";
import { listTeamsForAssignment } from "~/lib/people.server";
import { listActiveCategories } from "~/lib/tags.server";
import type { Route } from "./+types/project-edit";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.project.name ?? "Projekt"} bearbeiten – Good Times` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const found = await getProjectForEdit(db, params.id);
  if (!found) throw new Response("Projekt nicht gefunden", { status: 404 });
  if (!canEditProject(user, found.project)) {
    throw new Response("Nur der Ersteller und Admins können dieses Projekt bearbeiten.", { status: 403 });
  }
  const [clients, users, categories, teams] = await Promise.all([
    listClients(db, { includeArchived: true }),
    listUsersForAssignment(db),
    listActiveCategories(db),
    listTeamsForAssignment(db),
  ]);
  return {
    currentUserId: user.id,
    project: found.project,
    members: found.members,
    teamIds: found.teamIds,
    categoryIds: found.categoryIds,
    // Archivierte Kunden nur zeigen, wenn das Projekt gerade an einem hängt.
    clients: clients
      .filter((c) => !c.archived || c.id === found.project.clientId)
      .map((c) => ({ id: c.id, name: c.archived ? `${c.name} (archiviert)` : c.name, color: c.color })),
    users,
    teams,
    categories,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const db = getDb();
  try {
    await updateProject(db, user, params.id, readProjectInput(await request.formData()));
    return redirect(`/projekte/${params.id}`);
  } catch (error) {
    if (error instanceof ProjectError) return data({ error: error.message }, { status: 400 });
    throw error;
  }
}

export default function EditProjectPage({ loaderData, actionData }: Route.ComponentProps) {
  const { currentUserId, project, members, teamIds, categoryIds, clients, users, teams, categories } = loaderData;
  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <Link
        to={`/projekte/${project.id}`}
        className="text-label-14 inline-flex items-center gap-1 text-gray-900 hover:text-gray-1000"
      >
        <ChevronLeftIcon size={14} />
        {project.name}
      </Link>
      <h1 className="text-heading-32 mt-2 mb-6">Projekt bearbeiten</h1>
      <ProjectForm
        defaults={{
          name: project.name,
          clientId: project.clientId,
          color: project.color,
          useClientColor: project.useClientColor,
          description: project.description ?? "",
          externalId: project.externalId ?? "",
          requireNote: project.requireNote,
          hourlyRateCents: project.hourlyRateCents,
          members,
          teamIds,
          budgetType: project.budgetType,
          budgetValue: project.budgetValue,
          categoryIds,
        }}
        clients={clients}
        users={users}
        categories={categories}
        teams={teams}
        currentUserId={currentUserId}
        submitLabel="Änderungen speichern"
        cancelTo={`/projekte/${project.id}`}
        error={actionData?.error}
      />
    </div>
  );
}
