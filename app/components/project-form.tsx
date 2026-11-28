import { useEffect, useRef, useState } from "react";
import { Form, Link, useFetcher, useNavigation } from "react-router";

import { ChevronDownIcon, CloseIcon, SearchIcon } from "~/components/icons";
import { ColorPicker, ErrorBox, Field, Section, btn, input } from "~/components/ui";
import { colorDot } from "~/lib/colors";
import { centsToInput, formatEuro, minutesToHoursInput, parseEuroToCents } from "~/lib/money";

export type ProjectFormDefaults = {
  name: string;
  clientId: string;
  color: string;
  useClientColor: boolean;
  description: string;
  externalId: string;
  requireNote: boolean;
  hourlyRateCents: number | null;
  /** Alle Projekt-Mitglieder; direct = einzeln zugewiesen (sonst nur über ein Team). */
  members: { userId: string; hourlyRateCents: number | null; direct: boolean }[];
  teamIds: string[];
  budgetType: "none" | "hours" | "money";
  budgetValue: number | null;
  categoryIds: string[];
};

type RateMode = "none" | "same" | "individual";

type ClientOption = { id: string; name: string; color: string };
type ClientResult = { ok: true; client: ClientOption } | { ok: false; error: string };

export function ProjectForm({
  defaults,
  clients: initialClients,
  users,
  teams,
  categories,
  currentUserId,
  submitLabel,
  cancelTo,
  error,
}: {
  defaults: ProjectFormDefaults;
  clients: ClientOption[];
  users: { id: string; name: string }[];
  teams: { id: string; name: string; memberIds: string[] }[];
  categories: { id: string; name: string; tags: { id: string; name: string }[] }[];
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
  const [directIds, setDirectIds] = useState(defaults.members.filter((m) => m.direct).map((m) => m.userId));
  const [teamIds, setTeamIds] = useState(defaults.teamIds);

  // Wer ist über welche ausgewählten Teams im Projekt?
  const teamsByUser = new Map<string, string[]>();
  for (const t of teams.filter((t) => teamIds.includes(t.id))) {
    for (const u of t.memberIds) teamsByUser.set(u, [...(teamsByUser.get(u) ?? []), t.name]);
  }
  // Effektive Mitglieder in der Reihenfolge der Nutzerliste.
  const members = users
    .filter((u) => directIds.includes(u.id) || teamsByUser.has(u.id))
    .map((u) => ({ userId: u.id, direct: directIds.includes(u.id), viaTeams: teamsByUser.get(u.id) ?? [] }));
  const [budgetType, setBudgetType] = useState(defaults.budgetType);
  const [categoryIds, setCategoryIds] = useState(defaults.categoryIds);

  const client = clients.find((c) => c.id === clientId);
  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? "Unbekannt";

  // Stundensatz-Modus aus den gespeicherten Werten ableiten.
  const initialRateMode: RateMode = defaults.members.some((m) => m.hourlyRateCents != null)
    ? "individual"
    : defaults.hourlyRateCents != null
      ? "same"
      : "none";
  const [rateMode, setRateMode] = useState<RateMode>(initialRateMode);
  const [sameRate, setSameRate] = useState(centsToInput(defaults.hourlyRateCents));
  const [memberRates, setMemberRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      defaults.members.map((m) => [m.userId, centsToInput(m.hourlyRateCents ?? defaults.hourlyRateCents)]),
    ),
  );
  const sameRateCents = parseEuroToCents(sameRate);
  const sameRateLabel = sameRateCents != null && !Number.isNaN(sameRateCents) ? formatEuro(sameRateCents) : "—";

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

        <Field label="Angebot Nr." hint="Optional. Erscheint im Kalender und im Export.">
          <input name="externalId" defaultValue={defaults.externalId} className={`${input} font-mono`} placeholder="AG-10_26-2557" />
        </Field>

        <label className="text-label-14 flex items-center gap-2">
          <input type="checkbox" name="requireNote" defaultChecked={defaults.requireNote} />
          Notiz beim Buchen auf dieses Projekt verlangen
        </label>
      </Section>

      <Section
        title="Personen & Stundensätze"
        description="Nur zugewiesene Personen können auf das Projekt buchen. Geänderte Sätze gelten für alle bisherigen und künftigen Einträge – bereits versendete Exporte können abweichen."
      >
        <div className="flex flex-wrap gap-2">
          <MultiPicker
            label={`${members.length} ${members.length === 1 ? "Person" : "Personen"}`}
            searchPlaceholder="Personen suchen …"
            options={users.map((u) => ({
              id: u.id,
              name: u.id === currentUserId ? `${u.name} (du)` : u.name,
              lockedHint: !directIds.includes(u.id) && teamsByUser.has(u.id) ? `über ${teamsByUser.get(u.id)!.join(", ")}` : undefined,
            }))}
            selected={members.map((m) => m.userId)}
            onChange={(ids) => setDirectIds(ids.filter((id) => directIds.includes(id) || !teamsByUser.has(id)))}
          />
          <MultiPicker
            label={teamIds.length === 0 ? "Keine Teams" : `${teamIds.length} ${teamIds.length === 1 ? "Team" : "Teams"}`}
            searchPlaceholder="Teams suchen …"
            options={teams.map((t) => ({ id: t.id, name: t.name, hint: `${t.memberIds.length} Pers.` }))}
            selected={teamIds}
            onChange={setTeamIds}
            emptyText="Noch keine Teams angelegt."
          />
        </div>
        {teamIds.length > 0 && (
          <p className="text-copy-13 -mt-2 text-gray-900">
            Alle Mitglieder der gewählten Teams sind automatisch im Projekt – auch wer später ins Team kommt. Wer das Team verlässt, wird wieder entfernt.
          </p>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <Field label="Standard-Stundensatz">
            <select
              name="rateMode"
              value={rateMode}
              onChange={(e) => setRateMode(e.currentTarget.value as RateMode)}
              className={`${input} w-60`}
            >
              <option value="none">Kein Stundensatz</option>
              <option value="same">Gleich für alle</option>
              <option value="individual">Individuelle Sätze</option>
            </select>
          </Field>
          {rateMode === "same" && (
            <Field label="Satz">
              <span className="relative block">
                <input
                  name="hourlyRate"
                  inputMode="decimal"
                  required
                  value={sameRate}
                  onChange={(e) => setSameRate(e.currentTarget.value)}
                  placeholder="0"
                  aria-label="Stundensatz für alle"
                  className={`${input} w-36 pr-12 text-right font-mono`}
                />
                <span className="text-label-13 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-gray-700">€/h</span>
              </span>
            </Field>
          )}
        </div>

        {teamIds.map((id) => (
          <input key={id} type="hidden" name="teamId" value={id} />
        ))}
        <div className="material-base divide-y divide-gray-alpha-400">
          <div className="text-label-13 grid grid-cols-[1fr_9rem_2rem] items-center gap-3 px-4 py-2 text-gray-900">
            <span>
              {members.length} {members.length === 1 ? "Person" : "Personen"}
            </span>
            <span className="text-right">Stundensatz/h</span>
            <span />
          </div>
          {members.map((m) => (
            <div key={m.userId} className="grid grid-cols-[1fr_9rem_2rem] items-center gap-3 px-4 py-2">
              {m.direct && <input type="hidden" name="memberId" value={m.userId} />}
              <span className="text-label-14 flex flex-wrap items-center gap-x-2">
                <span>
                  {userName(m.userId)}
                  {m.userId === currentUserId && <span className="text-gray-900"> (du)</span>}
                </span>
                {!m.direct && (
                  <span className="text-label-12 rounded-full bg-gray-100 px-2 py-0.5 text-gray-900">
                    über {m.viaTeams.join(", ")}
                  </span>
                )}
              </span>
              {rateMode === "individual" ? (
                <span className="relative block">
                  <input
                    name={`rate_${m.userId}`}
                    inputMode="decimal"
                    value={memberRates[m.userId] ?? ""}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      setMemberRates((r) => ({ ...r, [m.userId]: value }));
                    }}
                    placeholder="—"
                    aria-label={`Stundensatz ${userName(m.userId)}`}
                    className={`${input} pr-8 text-right font-mono`}
                  />
                  <span className="text-label-13 pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-gray-700">€</span>
                </span>
              ) : (
                <span className="text-label-14-mono text-right">
                  {rateMode === "same" ? sameRateLabel : <span className="text-gray-700">—</span>}
                </span>
              )}
              {m.direct ? (
                <button
                  type="button"
                  onClick={() => setDirectIds((ids) => ids.filter((id) => id !== m.userId))}
                  aria-label={`${userName(m.userId)} entfernen`}
                  className="flex size-8 items-center justify-center rounded-base text-gray-900 hover:bg-gray-100"
                >
                  <CloseIcon size={14} />
                </button>
              ) : (
                <span title="Über ein Team zugewiesen – zum Entfernen das Team abwählen." />
              )}
            </div>
          ))}
          {members.length === 0 && (
            <p className="text-copy-14 px-4 py-3 text-gray-900">Noch niemand zugewiesen. Beim Anlegen wirst du automatisch hinzugefügt.</p>
          )}
        </div>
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

      <Section
        title="Tags"
        description="Wähle die Tag-Kategorien, deren Tags beim Erfassen auf dieses Projekt zur Auswahl stehen. Ohne Kategorie gibt es keine Tags."
      >
        <div className="flex flex-col gap-2">
          {categories.map((c) => {
            const active = categoryIds.includes(c.id);
            return (
              <label
                key={c.id}
                className={`flex cursor-pointer items-start gap-3 rounded-base border px-3 py-2.5 ${
                  active ? "border-gray-1000 bg-gray-100" : "border-gray-alpha-400 hover:bg-gray-100"
                }`}
              >
                <input
                  type="checkbox"
                  name="tagCategoryId"
                  value={c.id}
                  checked={active}
                  onChange={() =>
                    setCategoryIds((ids) => (active ? ids.filter((id) => id !== c.id) : [...ids, c.id]))
                  }
                  className="mt-1"
                />
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-label-14 font-medium">{c.name}</span>
                  <span className="flex flex-wrap gap-1">
                    {c.tags.map((t) => (
                      <span key={t.id} className="text-label-12 rounded-full border border-gray-alpha-400 bg-background-100 px-2 py-0.5">
                        {t.name}
                      </span>
                    ))}
                    {c.tags.length === 0 && <span className="text-label-12 text-gray-900">Noch keine Tags</span>}
                  </span>
                </span>
              </label>
            );
          })}
          {categories.length === 0 && (
            <p className="text-copy-14 text-gray-900">Es gibt noch keine Tag-Kategorien.</p>
          )}
        </div>
        <Link to="/tags" className="text-label-14 text-gray-900 underline hover:text-gray-1000">
          Tags und Kategorien verwalten
        </Link>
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

/** Mehrfachauswahl als Dropdown mit Suche und „Alle / Keine“ (für Personen und Teams). */
function MultiPicker({
  label,
  searchPlaceholder,
  options,
  selected,
  onChange,
  emptyText = "Nichts gefunden.",
}: {
  label: string;
  searchPlaceholder: string;
  /** lockedHint: über ein Team gewählt – Häkchen fest, Hinweis daneben. */
  options: { id: string; name: string; hint?: string; lockedHint?: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const visible = options.filter((o) => o.name.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const lockedIds = options.filter((o) => o.lockedHint).map((o) => o.id);

  return (
    <div ref={ref} className="relative w-fit">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="text-label-14 flex h-9 items-center gap-6 rounded-base border border-gray-alpha-400 bg-background-100 px-3 hover:bg-gray-100"
      >
        {label}
        <ChevronDownIcon size={14} className="text-gray-900" />
      </button>
      {open && (
        <div className="material-menu absolute top-full left-0 z-20 mt-1 w-80 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-gray-alpha-400 pl-3 pr-2">
            <SearchIcon className="text-gray-900" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="text-label-14 h-10 min-w-0 flex-1 outline-none"
            />
            <button
              type="button"
              onClick={() => onChange([...new Set([...selected, ...visible.map((o) => o.id)])])}
              className="text-label-13 rounded-base px-2 py-1 text-blue-900 hover:bg-blue-100"
            >
              Alle
            </button>
            <button
              type="button"
              onClick={() => onChange(selected.filter((id) => lockedIds.includes(id) || !visible.some((o) => o.id === id)))}
              className="text-label-13 rounded-base px-2 py-1 text-blue-900 hover:bg-blue-100"
            >
              Keine
            </button>
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {visible.map((o) => (
              <li key={o.id}>
                <label
                  className={`text-label-14 flex items-center gap-2 px-3 py-2 ${
                    o.lockedHint ? "cursor-default" : "cursor-pointer hover:bg-gray-100"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(o.id)}
                    disabled={Boolean(o.lockedHint)}
                    onChange={() => toggle(o.id)}
                  />
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  {(o.lockedHint ?? o.hint) && (
                    <span className="text-label-12 shrink-0 text-gray-900">{o.lockedHint ?? o.hint}</span>
                  )}
                </label>
              </li>
            ))}
            {visible.length === 0 && <li className="text-copy-14 px-3 py-2 text-gray-900">{emptyText}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
