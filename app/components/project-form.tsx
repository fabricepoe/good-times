import { useEffect, useState } from "react";
import { Form, Link, useFetcher, useNavigation } from "react-router";

import { CloseIcon } from "~/components/icons";
import { ColorPicker, ErrorBox, Field, Section, btn, input } from "~/components/ui";
import { colorDot, colorSurface } from "~/lib/colors";
import { centsToInput, minutesToHoursInput } from "~/lib/money";

export type ProjectFormDefaults = {
  name: string;
  clientId: string;
  color: string;
  useClientColor: boolean;
  description: string;
  externalId: string;
  requireNote: boolean;
  hourlyRateCents: number | null;
  members: { userId: string; hourlyRateCents: number | null }[];
  budgetType: "none" | "hours" | "money";
  budgetValue: number | null;
  tagMode: "none" | "all" | "selected";
  tagIds: string[];
};

type ClientOption = { id: string; name: string; color: string };
type ClientResult = { ok: true; client: ClientOption } | { ok: false; error: string };

export function ProjectForm({
  defaults,
  clients: initialClients,
  users,
  tags,
  currentUserId,
  submitLabel,
  cancelTo,
  error,
}: {
  defaults: ProjectFormDefaults;
  clients: ClientOption[];
  users: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  currentUserId: string;
  submitLabel: string;
  cancelTo: string;
  error?: string | null;
}) {
  const navigation = useNavigation();
  const saving = navigation.state === "submitting";

  const [clients, setClients] = useState(initialClients);
  const [clientId, setClientId] = useState(defaults.clientId);
  const [color, setColor] = useState(defaults.color);
  const [useClientColor, setUseClientColor] = useState(defaults.useClientColor);
  const [members, setMembers] = useState(defaults.members);
  const [budgetType, setBudgetType] = useState(defaults.budgetType);
  const [tagMode, setTagMode] = useState(defaults.tagMode);
  const [tagIds, setTagIds] = useState(defaults.tagIds);

  const client = clients.find((c) => c.id === clientId);
  const effectiveColor = useClientColor && client ? client.color : color;
  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? "Unbekannt";
  const addable = users.filter((u) => !members.some((m) => m.userId === u.id));

  return (
    <Form method="post" className="flex flex-col gap-6">
      {error && <ErrorBox>{error}</ErrorBox>}

      <Section title="Projektdetails" description="Die Farbe hilft, Projekte und ihre Zeiten im Kalender zu unterscheiden.">
        <Field label="Projektname">
          <input name="name" required defaultValue={defaults.name} autoFocus className={input} placeholder="z. B. Website-Relaunch" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Kunde">
            <select
              name="clientId"
              required
              value={clientId}
              onChange={(e) => setClientId(e.currentTarget.value)}
              className={input}
            >
              <option value="" disabled>
                Kunde wählen …
              </option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <NewClientInline
            onCreated={(c) => {
              setClients((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name, "de")));
              setClientId(c.id);
            }}
          />
        </div>

        <Field label="Farbe">
          <div className="flex flex-wrap items-center gap-4">
            <ColorPicker name="color" value={color} onChange={setColor} disabled={useClientColor} />
            <label className="text-label-14 flex items-center gap-2">
              <input
                type="checkbox"
                name="useClientColor"
                checked={useClientColor}
                onChange={(e) => setUseClientColor(e.currentTarget.checked)}
              />
              Kundenfarbe verwenden
              {client && <span className={`size-3 rounded-full ${colorDot(client.color)}`} />}
            </label>
          </div>
          {useClientColor && <input type="hidden" name="color" value={color} />}
        </Field>

        <Field label="Beschreibung">
          <textarea name="description" rows={2} defaultValue={defaults.description} className={`${input} h-auto py-2`} />
        </Field>

        <Field label="Externe ID" hint="Optional, z. B. Angebots- oder Auftragsnummer. Erscheint im Kalender und im Export.">
          <input name="externalId" defaultValue={defaults.externalId} className={`${input} font-mono`} placeholder="AG-10_26-2557" />
        </Field>

        <label className="text-label-14 flex items-center gap-2">
          <input type="checkbox" name="requireNote" defaultChecked={defaults.requireNote} />
          Notiz beim Buchen auf dieses Projekt verlangen
        </label>

        <div className="flex items-center gap-3">
          <span className={`text-heading-14 flex h-10 items-center rounded-medium px-3 ${colorSurface(effectiveColor)}`}>
            Vorschau
          </span>
          <span className="text-copy-13 text-gray-900">So erscheint das Projekt im Kalender.</span>
        </div>
      </Section>

      <Section
        title="Personen & Stundensätze"
        description="Nur zugewiesene Personen können auf das Projekt buchen. Ein Personensatz überschreibt den Projektsatz. Geänderte Sätze gelten für alle bisherigen und künftigen Einträge – bereits versendete Exporte können abweichen."
      >
        <Field label="Projekt-Stundensatz (€)" hint="Gilt für alle ohne eigenen Satz. Leer lassen, wenn nicht abgerechnet wird.">
          <input
            name="hourlyRate"
            inputMode="decimal"
            defaultValue={centsToInput(defaults.hourlyRateCents)}
            placeholder="z. B. 120"
            className={`${input} max-w-40 font-mono`}
          />
        </Field>

        <div className="material-base divide-y divide-gray-alpha-400">
          <div className="text-label-13 flex justify-between px-4 py-2 text-gray-900">
            <span>
              {members.length} {members.length === 1 ? "Person" : "Personen"}
            </span>
            <span>Eigener Satz (€)</span>
          </div>
          {members.map((m) => (
            <div key={m.userId} className="flex items-center gap-3 px-4 py-2">
              <input type="hidden" name="memberId" value={m.userId} />
              <span className="text-label-14 flex-1">
                {userName(m.userId)}
                {m.userId === currentUserId && <span className="text-gray-900"> (du)</span>}
              </span>
              <input
                name={`rate_${m.userId}`}
                inputMode="decimal"
                defaultValue={centsToInput(m.hourlyRateCents)}
                placeholder="Projektsatz"
                aria-label={`Stundensatz ${userName(m.userId)}`}
                className={`${input} w-32 font-mono`}
              />
              <button
                type="button"
                onClick={() => setMembers((list) => list.filter((x) => x.userId !== m.userId))}
                aria-label={`${userName(m.userId)} entfernen`}
                className="flex size-8 items-center justify-center rounded-base text-gray-900 hover:bg-gray-100"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          ))}
          {members.length === 0 && (
            <p className="text-copy-14 px-4 py-3 text-gray-900">Noch niemand zugewiesen. Beim Anlegen wirst du automatisch hinzugefügt.</p>
          )}
        </div>

        {addable.length > 0 && (
          <select
            value=""
            aria-label="Person hinzufügen"
            onChange={(e) => {
              const userId = e.currentTarget.value;
              if (userId) setMembers((list) => [...list, { userId, hourlyRateCents: null }]);
            }}
            className={`${input} max-w-xs`}
          >
            <option value="">+ Person hinzufügen …</option>
            {addable.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
      </Section>

      <Section title="Budget" description="Optional: ein Zeit- oder Geldbudget über die gesamte Projektlaufzeit.">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["none", "Kein Budget"],
              ["hours", "Stunden"],
              ["money", "Geld (€)"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={`text-label-14 flex h-9 cursor-pointer items-center gap-2 rounded-base border px-3 ${
                budgetType === value ? "border-gray-1000 bg-gray-100" : "border-gray-alpha-400 hover:bg-gray-100"
              }`}
            >
              <input
                type="radio"
                name="budgetType"
                value={value}
                checked={budgetType === value}
                onChange={() => setBudgetType(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
        {budgetType !== "none" && (
          <Field
            label={budgetType === "hours" ? "Budget in Stunden" : "Budget in Euro"}
            hint={
              budgetType === "money"
                ? "Verbrauch = erfasste Zeit × wirksamer Stundensatz."
                : "Dezimal oder als h:mm, z. B. 40, 12,5 oder 12:30."
            }
          >
            <input
              name="budgetValue"
              required
              inputMode="decimal"
              defaultValue={
                defaults.budgetType === budgetType
                  ? budgetType === "hours"
                    ? minutesToHoursInput(defaults.budgetValue)
                    : centsToInput(defaults.budgetValue)
                  : ""
              }
              className={`${input} max-w-40 font-mono`}
            />
          </Field>
        )}
      </Section>

      <Section title="Tags" description="Tags beschreiben, woran gearbeitet wurde (z. B. Konzept, Design).">
        <div className="flex flex-col gap-2">
          {(
            [
              ["none", "Keine Tags", "Einträge können nicht getaggt werden."],
              ["all", "Alle Tags", "Alle Workspace-Tags sind erlaubt."],
              ["selected", "Ausgewählte Tags", "Nur die unten gewählten Tags sind erlaubt."],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className="text-label-14 flex items-start gap-2">
              <input
                type="radio"
                name="tagMode"
                value={value}
                checked={tagMode === value}
                onChange={() => setTagMode(value)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">{label}</span> <span className="text-gray-900">– {hint}</span>
              </span>
            </label>
          ))}
        </div>
        {tagMode === "selected" && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const active = tagIds.includes(t.id);
              return (
                <label
                  key={t.id}
                  className={`text-label-13 flex h-7 cursor-pointer items-center rounded-full border px-3 ${
                    active ? "border-gray-1000 bg-gray-1000 text-white" : "border-gray-alpha-400 hover:bg-gray-100"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="tagId"
                    value={t.id}
                    checked={active}
                    onChange={() => setTagIds((ids) => (active ? ids.filter((id) => id !== t.id) : [...ids, t.id]))}
                    className="sr-only"
                  />
                  {t.name}
                </label>
              );
            })}
          </div>
        )}
      </Section>

      <div className="flex items-center gap-2">
        <button type="submit" name="intent" value="save" disabled={saving} className={btn.primary}>
          {saving ? "Speichert …" : submitLabel}
        </button>
        <Link to={cancelTo} className={btn.ghost}>
          Abbrechen
        </Link>
      </div>
    </Form>
  );
}

/** Kunde direkt aus dem Projektformular anlegen. */
function NewClientInline({ onCreated }: { onCreated: (client: ClientOption) => void }) {
  const fetcher = useFetcher<ClientResult>();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState("blue");

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      onCreated(fetcher.data.client);
      setOpen(false);
      setName("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={btn.secondary}>
        Neuen Kunden anlegen
      </button>
    );
  }

  return (
    <div className="material-small flex flex-col gap-3 p-3 sm:col-span-2">
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => {
            // Enter darf nicht das Projektformular absenden.
            if (e.key === "Enter") {
              e.preventDefault();
              fetcher.submit({ intent: "create", name, color }, { method: "post", action: "/kunden" });
            }
          }}
          placeholder="Name des Kunden"
          aria-label="Name des neuen Kunden"
          autoFocus
          className={input}
        />
        <button
          type="button"
          disabled={!name.trim() || fetcher.state !== "idle"}
          onClick={() => fetcher.submit({ intent: "create", name, color }, { method: "post", action: "/kunden" })}
          className={btn.primary}
        >
          Anlegen
        </button>
        <button type="button" onClick={() => setOpen(false)} className={btn.ghost}>
          Abbrechen
        </button>
      </div>
      <ColorPicker name="newClientColor" value={color} onChange={setColor} />
      {fetcher.data && !fetcher.data.ok && <ErrorBox>{fetcher.data.error}</ErrorBox>}
    </div>
  );
}
