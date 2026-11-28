import { redirect } from "react-router";

import { devUserCookie } from "~/lib/auth.server";
import type { Route } from "./+types/dev-user";

/** VORLÄUFIG: wechselt den Entwicklungs-Nutzer (siehe auth.server.ts). */
export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const userId = String(form.get("userId") ?? "");
  return redirect("/", {
    headers: { "Set-Cookie": await devUserCookie.serialize(userId) },
  });
}

export function loader() {
  return redirect("/");
}
