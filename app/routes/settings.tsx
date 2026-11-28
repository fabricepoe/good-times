import { data, Form, Link, redirect, useNavigation } from "react-router";

import { ErrorBox, Field, PageHeader, Section, btn, input } from "~/components/ui";
import { getDb } from "~/db";
import { devUserCookie, requireUser } from "~/lib/auth.server";
import { deactivateOwnAccount, getOwnAccount, PeopleError, updateOwnProfile } from "~/lib/people.server";
import type { Route } from "./+types/settings";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Einstellungen – Good Times" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const account = await getOwnAccount(getDb(), user.id);
  if (!account) throw new Response("Konto nicht gefunden", { status: 404 });
  return { account };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const db = getDb();
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  try {
    if (intent === "update-profile") {
      await updateOwnProfile(db, user, form);
      return { ok: true as const, intent, message: "Gespeichert." };
    }
    if (intent === "delete-account") {
      await deactivateOwnAccount(db, user);
      // VORLÄUFIG (Dev-Login): Abmelden = Cookie löschen. Mit echtem Login: Sitzung beenden.
      return redirect("/", { headers: { "Set-Cookie": await devUserCookie.serialize("", { maxAge: 0 }) } });
    }
    throw new PeopleError("Unbekannte Aktion.");
  } catch (error) {
    if (error instanceof PeopleError) return data({ ok: false as const, intent, message: error.message }, { status: 400 });
    throw error;
  }
}

export default function SettingsPage({ loaderData, actionData }: Route.ComponentProps) {
  const { account } = loaderData;
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";
  const result = (intent: string) => (actionData?.intent === intent ? actionData : null);

  return (
    <div>
      <PageHeader title="Einstellungen" />
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-8 py-6">
        <Section
          title="Profil"
          description="Dein Name und deine E-Mail gelten überall in der App – auch unter „Mitarbeiter & Teams“, in Projekten und Exporten."
        >
          <Form method="post" className="flex flex-col gap-4">
            <input type="hidden" name="intent" value="update-profile" />
            <Field label="Name">
              <input name="name" defaultValue={account.name} required className={`${input} max-w-sm`} />
            </Field>
            <Field label="E-Mail">
              <input name="email" type="email" defaultValue={account.email} required className={`${input} max-w-sm`} />
            </Field>
            <div className="flex items-center gap-3">
              <button type="submit" disabled={busy} className={btn.primary}>
                Speichern
              </button>
              {result("update-profile")?.ok && <span className="text-copy-14 text-green-900">Gespeichert.</span>}
            </div>
            {result("update-profile") && !result("update-profile")!.ok && (
              <ErrorBox>{result("update-profile")!.message}</ErrorBox>
            )}
          </Form>
        </Section>

        <Section title="Rolle & Teams" description="Ändern kann das nur ein Admin unter „Mitarbeiter & Teams“.">
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
            <dt className="text-label-14 text-gray-900">Rolle</dt>
            <dd className="text-label-14">{account.role === "admin" ? "Admin" : "Mitarbeiter"}</dd>
            <dt className="text-label-14 text-gray-900">Teams</dt>
            <dd className="flex flex-wrap gap-1.5">
              {account.teams.map((t) => (
                <span key={t} className="text-label-13 rounded-full border border-gray-alpha-400 px-2.5 py-0.5">
                  {t}
                </span>
              ))}
              {account.teams.length === 0 && <span className="text-label-14 text-gray-700">—</span>}
            </dd>
          </dl>
          {account.role === "admin" && (
            <Link to="/mitarbeiter" className="text-label-14 text-gray-900 underline hover:text-gray-1000">
              Zu „Mitarbeiter & Teams“
            </Link>
          )}
        </Section>

        <Section title="Passwort" description="Wird verfügbar, sobald der Login eingerichtet ist.">
          <div className="flex flex-col gap-3 opacity-60">
            <Field label="Aktuelles Passwort">
              <input type="password" disabled className={`${input} max-w-sm`} />
            </Field>
            <Field label="Neues Passwort">
              <input type="password" disabled className={`${input} max-w-sm`} />
            </Field>
            <button type="button" disabled className={`${btn.secondary} w-fit`}>
              Passwort ändern
            </button>
          </div>
        </Section>

        <Section
          title="Account löschen"
          description="Dein Account wird gesperrt und verschwindet aus Auswahllisten, Teams und Projekten. Deine erfassten Zeiten bleiben mit deinem Namen erhalten. Ein Admin kann den Account wieder aktivieren."
        >
          <Form
            method="post"
            onSubmit={(e) => {
              if (!window.confirm("Account wirklich löschen? Du kannst dich danach nicht mehr anmelden.")) e.preventDefault();
            }}
          >
            <input type="hidden" name="intent" value="delete-account" />
            <button type="submit" disabled={busy} className={btn.danger}>
              Account löschen
            </button>
          </Form>
          {result("delete-account") && !result("delete-account")!.ok && (
            <ErrorBox>{result("delete-account")!.message}</ErrorBox>
          )}
        </Section>
      </div>
    </div>
  );
}
