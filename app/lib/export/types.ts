export type ExportColumn = "date" | "duration" | "note" | "user" | "rate" | "amount" | "tags";
export type ExportFormat = "pdf" | "csv" | "xlsx";

/** Spalten in fester Reihenfolge mit Standardauswahl (PRD 3.7). */
export const EXPORT_COLUMNS: { key: ExportColumn; label: string; defaultOn: boolean; money?: boolean }[] = [
  { key: "date", label: "Datum", defaultOn: true },
  { key: "user", label: "Mitarbeiter", defaultOn: true },
  { key: "note", label: "Notiz", defaultOn: true },
  { key: "tags", label: "Tags", defaultOn: false },
  { key: "duration", label: "Dauer", defaultOn: true },
  { key: "rate", label: "Stundensatz", defaultOn: false, money: true },
  { key: "amount", label: "Betrag", defaultOn: false, money: true },
];

export type ExportData = {
  agencyName: string | null;
  agencyLogo: string | null;
  clientName: string;
  projectName: string;
  externalId: string | null;
  from: string;
  to: string;
  createdOn: string;
  canSeeMoney: boolean;
  entries: {
    date: string;
    userName: string;
    note: string | null;
    tags: string[];
    durationMinutes: number;
    rateCents: number | null;
    amountCents: number | null;
  }[];
};
