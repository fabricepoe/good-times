/**
 * Erzeugt Kunden-Exporte im Browser (PRD 3.7).
 * Wird per dynamic import geladen, damit pdf-lib/fflate nur bei Bedarf laden.
 */
import fontkit from "@pdf-lib/fontkit";
import { strToU8, zipSync } from "fflate";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatDate } from "~/lib/dates";
import { formatEuro } from "~/lib/money";
import { EXPORT_COLUMNS, type ExportColumn, type ExportData, type ExportFormat } from "./types";

type Entry = ExportData["entries"][number];

/* -------------------------------------------------------------------------- */
/* Hilfen                                                                     */
/* -------------------------------------------------------------------------- */

const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const deDecimal = (n: number) => n.toFixed(2).replace(".", ",");
const centsDe = (c: number) => deDecimal(c / 100);

function orderedColumns(selected: ExportColumn[], data: ExportData) {
  return EXPORT_COLUMNS.filter((c) => selected.includes(c.key) && (!c.money || data.canSeeMoney)).map((c) => c.key);
}

function totals(data: ExportData) {
  return {
    minutes: data.entries.reduce((s, e) => s + e.durationMinutes, 0),
    cents: data.entries.reduce((s, e) => s + (e.amountCents ?? 0), 0),
  };
}

export function exportFileName(data: ExportData, format: ExportFormat) {
  const label = (data.externalId ? `${data.externalId}_${data.projectName}` : data.projectName)
    .replace(/[^\p{L}\p{N}\-]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return `Zeitnachweis_${label}_${data.from}_bis_${data.to}.${format}`;
}

export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* -------------------------------------------------------------------------- */
/* CSV: UTF-8 mit BOM, Semikolon, Dauer dezimal und als h:mm                   */
/* -------------------------------------------------------------------------- */

export function buildCsv(data: ExportData, selected: ExportColumn[]) {
  const cols = orderedColumns(selected, data);
  const esc = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

  const header: string[] = [];
  for (const c of cols) {
    if (c === "duration") header.push("Dauer (h)", "Dauer (h:mm)");
    else if (c === "rate") header.push("Stundensatz (€)");
    else if (c === "amount") header.push("Betrag (€)");
    else header.push(EXPORT_COLUMNS.find((x) => x.key === c)!.label);
  }

  const cells = (e: Entry) =>
    cols.flatMap((c) => {
      switch (c) {
        case "date":
          return [formatDate(e.date)];
        case "user":
          return [e.userName];
        case "note":
          return [e.note ?? ""];
        case "tags":
          return [e.tags.join(", ")];
        case "duration":
          return [deDecimal(e.durationMinutes / 60), hm(e.durationMinutes)];
        case "rate":
          return [e.rateCents != null ? centsDe(e.rateCents) : ""];
        case "amount":
          return [e.amountCents != null ? centsDe(e.amountCents) : ""];
      }
    });

  const t = totals(data);
  const sum = cols.flatMap((c, i) => {
    if (c === "duration") return [deDecimal(t.minutes / 60), hm(t.minutes)];
    if (c === "amount") return [centsDe(t.cents)];
    return [i === 0 ? "Summe" : ""];
  });

  const lines = [header, ...data.entries.map(cells), sum].map((row) => row.map(esc).join(";"));
  return new Blob([`﻿${lines.join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" });
}

/* -------------------------------------------------------------------------- */
/* XLSX: minimales SpreadsheetML, Zahlen als echte Zahlen                      */
/* -------------------------------------------------------------------------- */

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function colLetter(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function excelSerial(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

// Stil-Indizes in styles.xml
const S = { text: 0, bold: 1, date: 2, hours: 3, euro: 4, boldHours: 5, boldEuro: 6 } as const;

type XCell = { v: string | number; s: number } | null;

export function buildXlsx(data: ExportData, selected: ExportColumn[]) {
  const cols = orderedColumns(selected, data);
  const header: XCell[] = [];
  const widths: number[] = [];
  for (const c of cols) {
    if (c === "duration") {
      header.push({ v: "Dauer (h)", s: S.bold }, { v: "Dauer (h:mm)", s: S.bold });
      widths.push(11, 13);
    } else {
      const label = c === "rate" ? "Stundensatz (€)" : c === "amount" ? "Betrag (€)" : EXPORT_COLUMNS.find((x) => x.key === c)!.label;
      header.push({ v: label, s: S.bold });
      widths.push(c === "note" ? 60 : c === "date" ? 12 : 18);
    }
  }

  const rows: XCell[][] = [header];
  for (const e of data.entries) {
    rows.push(
      cols.flatMap<XCell>((c) => {
        switch (c) {
          case "date":
            return [{ v: excelSerial(e.date), s: S.date }];
          case "user":
            return [{ v: e.userName, s: S.text }];
          case "note":
            return [{ v: e.note ?? "", s: S.text }];
          case "tags":
            return [{ v: e.tags.join(", "), s: S.text }];
          case "duration":
            return [{ v: e.durationMinutes / 60, s: S.hours }, { v: hm(e.durationMinutes), s: S.text }];
          case "rate":
            return [e.rateCents != null ? { v: e.rateCents / 100, s: S.euro } : null];
          case "amount":
            return [e.amountCents != null ? { v: e.amountCents / 100, s: S.euro } : null];
        }
      }),
    );
  }
  const t = totals(data);
  rows.push(
    cols.flatMap<XCell>((c, i) => {
      if (c === "duration") return [{ v: t.minutes / 60, s: S.boldHours }, { v: hm(t.minutes), s: S.bold }];
      if (c === "amount") return [{ v: t.cents / 100, s: S.boldEuro }];
      return [i === 0 ? { v: "Summe", s: S.bold } : null];
    }),
  );

  const sheetRows = rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          if (!cell) return "";
          const ref = `${colLetter(c)}${r + 1}`;
          return typeof cell.v === "number"
            ? `<c r="${ref}" s="${cell.s}"><v>${cell.v}</v></c>`
            : `<c r="${ref}" s="${cell.s}" t="inlineStr"><is><t xml:space="preserve">${xml(cell.v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="0.00"/><numFmt numFmtId="166" formatCode="#,##0.00 &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="166" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`;

  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Zeitnachweis" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
    "xl/styles.xml": strToU8(styles),
  };
  return new Blob([zipSync(files)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/* -------------------------------------------------------------------------- */
/* PDF: A4, Geist-Schrift, Kopf mit Logo/Agentur, Tabelle mit Summenzeile      */
/* -------------------------------------------------------------------------- */

const A4 = { w: 595.28, h: 841.89 };
const M = { x: 48, top: 48, bottom: 56 };
const INK = rgb(0.09, 0.09, 0.09);
const MUTED = rgb(0.4, 0.4, 0.4);
const LINE = rgb(0.88, 0.88, 0.88);
const HEAD_BG = rgb(0.95, 0.95, 0.95);

const PDF_WIDTHS: Record<ExportColumn, number> = {
  date: 74,
  user: 84,
  note: 0, // flexibel
  tags: 70,
  duration: 48,
  rate: 76,
  amount: 78,
};
const RIGHT: ExportColumn[] = ["duration", "rate", "amount"];

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // Sehr lange Wörter hart umbrechen.
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

async function loadFont(doc: PDFDocument, path: string) {
  const bytes = await fetch(path).then((r) => {
    if (!r.ok) throw new Error(`Schrift ${path} konnte nicht geladen werden.`);
    return r.arrayBuffer();
  });
  return doc.embedFont(bytes, { subset: true });
}

async function embedLogo(doc: PDFDocument, dataUrl: string | null) {
  if (!dataUrl) return null;
  try {
    const bytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
    if (dataUrl.startsWith("data:image/png")) return await doc.embedPng(bytes);
    if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) return await doc.embedJpg(bytes);
  } catch {
    // Logo optional – bei Fehlern ohne Logo weiter.
  }
  return null;
}

export async function buildPdf(data: ExportData, selected: ExportColumn[]) {
  const cols = orderedColumns(selected, data);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Zeitnachweis ${data.projectName}`);
  doc.setCreator("Good Times");
  doc.setLanguage("de-DE");

  const [regular, bold, mono] = await Promise.all([
    loadFont(doc, "/fonts/Geist-Regular.ttf"),
    loadFont(doc, "/fonts/Geist-SemiBold.ttf"),
    loadFont(doc, "/fonts/GeistMono-Regular.ttf"),
  ]);
  const logo = await embedLogo(doc, data.agencyLogo);

  // Spaltenbreiten: feste Spalten, Rest an Notiz (oder die erste Textspalte).
  const tableWidth = A4.w - 2 * M.x;
  const flexCol: ExportColumn | undefined =
    cols.find((c) => c === "note") ?? cols.find((c) => c === "user") ?? cols.find((c) => !RIGHT.includes(c)) ?? cols[0];
  const fixed = cols.filter((c) => c !== flexCol).reduce((s, c) => s + PDF_WIDTHS[c], 0);
  const widths = cols.map((c) => (c === flexCol ? Math.max(80, tableWidth - fixed) : PDF_WIDTHS[c]));
  const xs = widths.reduce<number[]>((acc, w, i) => [...acc, (acc[i] ?? M.x) + w], [M.x]);

  const PAD = 6;
  const SIZE = 9;
  const LH = 12;

  let page: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M.top;

  // Kopf
  if (logo) {
    const scale = Math.min(140 / logo.width, 40 / logo.height);
    page.drawImage(logo, { x: M.x, y: y - logo.height * scale, width: logo.width * scale, height: logo.height * scale });
  } else if (data.agencyName) {
    page.drawText(data.agencyName, { x: M.x, y: y - 14, size: 14, font: bold, color: INK });
  }
  const title = "Zeitnachweis";
  page.drawText(title, { x: A4.w - M.x - bold.widthOfTextAtSize(title, 20), y: y - 18, size: 20, font: bold, color: INK });
  y -= 64;

  const meta: [string, string][] = [
    ["Kunde", data.clientName],
    ["Projekt", data.projectName],
    ...(data.externalId ? ([["Angebot Nr.", data.externalId]] as [string, string][]) : []),
    ["Zeitraum", `${formatDate(data.from)} – ${formatDate(data.to)}`],
    ["Erstellt am", formatDate(data.createdOn)],
  ];
  for (const [label, value] of meta) {
    page.drawText(label, { x: M.x, y, size: 9, font: regular, color: MUTED });
    page.drawText(value, { x: M.x + 80, y, size: 10, font: label === "Projekt" ? bold : regular, color: INK });
    y -= 15;
  }
  y -= 14;

  const label = (c: ExportColumn) => EXPORT_COLUMNS.find((x) => x.key === c)!.label;

  function drawCell(text: string, i: number, top: number, font: PDFFont) {
    const c = cols[i];
    const lines = wrap(text, font, SIZE, widths[i] - 2 * PAD);
    lines.forEach((line, n) => {
      const width = font.widthOfTextAtSize(line, SIZE);
      const x = RIGHT.includes(c) ? xs[i] + widths[i] - PAD - width : xs[i] + PAD;
      page.drawText(line, { x, y: top - PAD - SIZE - n * LH + 2, size: SIZE, font, color: INK });
    });
  }

  function drawHeader() {
    const h = LH + 2 * PAD;
    page.drawRectangle({ x: M.x, y: y - h, width: tableWidth, height: h, color: HEAD_BG });
    cols.forEach((c, i) => drawCell(label(c), i, y, bold));
    y -= h;
  }

  function rowHeight(texts: string[], fonts: PDFFont[]) {
    const lines = Math.max(...texts.map((t, i) => wrap(t, fonts[i], SIZE, widths[i] - 2 * PAD).length));
    return lines * LH + 2 * PAD;
  }

  function ensureSpace(h: number) {
    if (y - h < M.bottom) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - M.top;
      drawHeader();
    }
  }

  drawHeader();

  const cellText = (e: Entry, c: ExportColumn) => {
    switch (c) {
      case "date":
        return formatDate(e.date);
      case "user":
        return e.userName;
      case "note":
        return e.note ?? "";
      case "tags":
        return e.tags.join(", ");
      case "duration":
        return hm(e.durationMinutes);
      case "rate":
        return e.rateCents != null ? formatEuro(e.rateCents) : "";
      case "amount":
        return e.amountCents != null ? formatEuro(e.amountCents) : "";
    }
  };

  for (const e of data.entries) {
    const texts = cols.map((c) => cellText(e, c));
    const fonts = cols.map((c) => (RIGHT.includes(c) || c === "date" ? mono : regular));
    const h = rowHeight(texts, fonts);
    ensureSpace(h);
    texts.forEach((t, i) => drawCell(t, i, y, fonts[i]));
    y -= h;
    page.drawLine({ start: { x: M.x, y }, end: { x: M.x + tableWidth, y }, thickness: 0.5, color: LINE });
  }

  if (data.entries.length === 0) {
    ensureSpace(30);
    page.drawText("Keine Einträge im gewählten Zeitraum.", { x: M.x + PAD, y: y - 18, size: SIZE, font: regular, color: MUTED });
    y -= 30;
  }

  // Summenzeile
  const t = totals(data);
  const sumTexts = cols.map((c, i) =>
    c === "duration" ? hm(t.minutes) : c === "amount" ? formatEuro(t.cents) : i === 0 ? "Summe" : "",
  );
  const sumH = rowHeight(sumTexts, cols.map(() => bold));
  ensureSpace(sumH + 4);
  page.drawLine({ start: { x: M.x, y }, end: { x: M.x + tableWidth, y }, thickness: 1, color: INK });
  sumTexts.forEach((s, i) => drawCell(s, i, y, bold));

  // Fußzeile mit Seitenzahlen
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const footer = `Seite ${i + 1} von ${pages.length}`;
    p.drawText(footer, { x: A4.w - M.x - regular.widthOfTextAtSize(footer, 8), y: 28, size: 8, font: regular, color: MUTED });
    const left = [data.agencyName, data.clientName, data.projectName].filter(Boolean).join(" · ");
    p.drawText(left, { x: M.x, y: 28, size: 8, font: regular, color: MUTED });
  });

  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

export async function buildExport(format: ExportFormat, data: ExportData, columns: ExportColumn[]) {
  if (format === "csv") return buildCsv(data, columns);
  if (format === "xlsx") return buildXlsx(data, columns);
  return buildPdf(data, columns);
}
