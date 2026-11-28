import { redirect } from "react-router";

import type { Route } from "./+types/people-redirect";

/** Alte Adresse „/mitarbeiter“ → „/team“ (Lesezeichen bleiben gültig). */
export function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return redirect(`/team${url.search}`, 301);
}
