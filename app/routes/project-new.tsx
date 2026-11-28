import { data, Link, redirect } from "react-router";

import { ChevronLeftIcon } from "~/components/icons";
import { ProjectForm } from "~/components/project-form";
import { getDb } from "~/db";
import { requireUser } from "~/lib/auth.server";
import {
  createProject,
  listClients,
  listUsersForAssignment,
  ProjectError,
  readProjectInput,
} from "~/lib/projects.server";
import { listTeamsForAssignment } from "~/lib/people.server";
import { listActiveCategories } from "~/lib/tags.server";
import type { Route } from "./+types/project-new";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Neues Projekt – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const url = new URL(request.url);
  const [clients, users, categories, teams] = await Promise.all([listClients(db), listUsersForAssignment(db), listActiveCategories(db), listTeamsForAssignment(db)]);
  return {
    currentUserId: user.id,
    clients: clients.map((c) => ({ id: c.id, name: c.name, color: c.color })),
    users,
    teams,
    categories,
    preselectedClientId: url.searchParams.get("kunde") ?? "",
  };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const db = getDb();
  try {
    const id = await createProject(db, user, readProjectInput(await request.formData()));
    return redirect(`/projekte/${id}`);
  } catch (error) {
    if (error instanceof ProjectError) return data({ error: error.message }, { status: 400 });
    throw error;
  }
}

export default function NewProjectPage({ loaderData, actionData }: Route.ComponentProps) {
  const { currentUserId, clients, users, teams, categories, preselectedClientId } = loaderData;
  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <Link to="/projekte" className="text-label-14 inline-flex items-center gap-1 text-gray-900 hover:text-gray-1000">
        <ChevronLeftIcon size={14} />
        Projekte
      </Link>
      <h1 className="text-heading-32 mt-2 mb-6">Neues Projekt</h1>
      <ProjectForm
        defaults={{
          name: "",
          clientId: preselectedClientId,
          color: "blue",
          useClientColor: false,
          description: "",
          externalId: "",
          requireNote: false,
          hourlyRateCents: null,
          members: [{ userId: currentUserId, hourlyRateCents: null, direct: true }],
          teamIds: [],
          budgetType: "none",
          budgetValue: null,
          categoryIds: [],
        }}
        clients={clients}
        users={users}
        categories={categories}
        teams={teams}
        currentUserId={currentUserId}
        submitLabel="Projekt anlegen"
        cancelTo="/projekte"
        error={actionData?.error}
      />
    </div>
  );
}
