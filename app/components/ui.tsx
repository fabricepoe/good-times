import type { ReactNode } from "react";

import { SearchIcon } from "~/components/icons";

import { PROJECT_COLORS } from "~/lib/colors";
import { colorDot } from "~/lib/colors";

/* Gemeinsame Klassen im Geist-Stil. */
export const btn = {
  primary:
    "text-button-14 inline-flex h-9 items-center justify-center gap-1.5 rounded-base bg-gray-1000 px-4 text-white hover:bg-gray-900 disabled:opacity-50",
  secondary:
    "text-button-14 inline-flex h-9 items-center justify-center gap-1.5 rounded-base border border-gray-alpha-400 bg-background-100 px-3 hover:bg-gray-100 disabled:opacity-50",
  ghost:
    "text-button-14 inline-flex h-9 items-center justify-center gap-1.5 rounded-base px-3 text-gray-900 hover:bg-gray-100 hover:text-gray-1000 disabled:opacity-50",
  danger:
    "text-button-14 inline-flex h-9 items-center justify-center gap-1.5 rounded-base bg-red-700 px-3 text-white hover:bg-red-800 disabled:opacity-50",
};

export const input =
  "text-label-14 h-9 w-full rounded-base border border-gray-alpha-400 bg-background-100 px-3 outline-none placeholder:text-gray-700 hover:border-gray-alpha-500 focus:border-gray-1000 disabled:bg-gray-100";

export function PageHeader({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-gray-alpha-400 bg-background-200 px-8 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <h1 className="text-heading-32">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="material-base grid gap-6 p-6 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-heading-16">{title}</h2>
        {description && <p className="text-copy-14 mt-1 text-gray-900">{description}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label-13 font-medium text-gray-900 uppercase">{label}</span>
      {children}
      {hint && <span className="text-copy-13 text-gray-900">{hint}</span>}
    </label>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-copy-14 rounded-base bg-red-100 px-3 py-2 text-red-900">
      {children}
    </p>
  );
}

/** Verbrauchsbalken: neutral bis 80 %, Amber ab 80 %, Rot ab 100 % (PRD 3.4). */
export function BudgetBar({ percent }: { percent: number | null }) {
  if (percent === null) return <span className="text-gray-700">—</span>;
  const width = Math.min(100, Math.max(0, percent));
  const bar = percent >= 100 ? "bg-red-700" : percent >= 80 ? "bg-amber-700" : "bg-gray-1000";
  const label = Number.isFinite(percent) ? `${Math.round(percent)} %` : "> 100 %";
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-gray-200">
        <span className={`block h-full rounded-full ${bar}`} style={{ width: `${width}%` }} />
      </span>
      <span className={`text-label-13 w-12 shrink-0 text-right ${percent >= 100 ? "text-red-900" : "text-gray-900"}`}>
        {label}
      </span>
    </span>
  );
}

export function ColorPicker({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Farbe" className="flex flex-wrap gap-2">
      {PROJECT_COLORS.map((c) => (
        <label key={c} className={disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"} title={c}>
          <input
            type="radio"
            name={name}
            value={c}
            checked={value === c}
            disabled={disabled}
            onChange={() => onChange(c)}
            className="peer sr-only"
          />
          <span
            className={`block size-7 rounded-full ring-offset-2 peer-checked:ring-2 peer-checked:ring-gray-1000 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-700 ${colorDot(c)}`}
          />
        </label>
      ))}
    </div>
  );
}

/** Inhaltsbereich für Listen-Seiten: volle Breite, damit Tabellen nicht je Seite springen. */
export function PageBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`px-8 py-6 ${className}`}>{children}</div>;
}

/**
 * Suchfeld mit Trefferzahl – auf Projekte- und Kundenseite an derselben Stelle.
 * Muss in einem GET-Formular stehen (Parameter `q`).
 */
export function SearchField({
  placeholder,
  defaultValue,
  count,
  singular,
  plural,
}: {
  placeholder: string;
  defaultValue: string;
  count: number;
  singular: string;
  plural: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="relative w-full max-w-sm">
        <SearchIcon className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-900" />
        <input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`${input} pl-9`}
        />
      </label>
      <span className="text-label-14 text-gray-900">
        {count} {count === 1 ? singular : plural}
      </span>
    </div>
  );
}

/** Einheitliche Filter-Auswahl in Listen. */
export const filterSelect =
  "text-label-14 h-9 rounded-base border border-gray-alpha-400 bg-background-100 hover:bg-gray-100";

/**
 * Einheitlicher Rahmen für Tabellen: Bei schmalem Fenster scrollt die Tabelle
 * horizontal, statt Spalten zu quetschen oder umzubrechen. Zeilen setzen die
 * Spalten über `gridClass` (mit Mindestbreite) – Kopf und Zeilen nutzen dieselbe.
 */
export function TableFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`material-base overflow-x-auto ${className}`}>
      <div className="w-max min-w-full divide-y divide-gray-alpha-400">{children}</div>
    </div>
  );
}

/** Kopfzeile einer TableFrame-Tabelle. */
export const tableHead = "text-label-13 bg-background-200 px-4 py-3 text-gray-900";
