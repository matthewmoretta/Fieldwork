import type { Mode } from "@/lib/schema";

/**
 * Forgiving parser for the Power Hour paste box: headers or no headers,
 * commas, tabs or semicolons, quoted fields (with "" escapes and line breaks).
 */

export const MAX_BATCH = 15;

export type BatchRow = {
  fullName: string;
  company: string; // company (SDR) or grad year / university (telethon)
  role: string;
  phone: string;
  email: string;
  gradYear: string;
};

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const counts = { "\t": 0, ",": 0, ";": 0, "|": 0 } as Record<string, number>;
  let inQ = false;
  for (const ch of firstLine) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch]!++;
  }
  if (counts["\t"]! > 0) return "\t";
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]!;
  return best[1] > 0 ? best[0] : ",";
}

/** RFC 4180-ish tokenizer that tolerates stray quotes. */
export function parseDelimited(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field.trim() === "") {
      inQuotes = true;
      field = "";
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d\s().-]{7,}$/;
const YEAR = /^(?:19[5-9]\d|20[0-4]\d)$/;

type Field = keyof BatchRow | "firstName" | "lastName";

/**
 * Header names seen in real exports: Salesforce, HubSpot, Raiser's Edge,
 * calling-platform CSVs and hand-made spreadsheets. Unknown columns (IDs,
 * addresses) are ignored.
 */
const HEADER_PATTERNS: [Field, RegExp][] = [
  ["fullName", /^(full name|name|prospect( name)?|contact( name)?|constituent name|display name|preferred full name|first and last name)$/],
  ["firstName", /^(first name|first|forename|given name|preferred name|preferred first name)$/],
  ["lastName", /^(last name|last|surname|family name)$/],
  ["email", /^(e ?mail|e ?mail address|email 1|work email|business email|primary email|email address 1)$/],
  ["phone", /^(phone|phone number|direct phone|direct dial|direct line|mobile|mobile phone|mobile phone number|mobile number|tel|telephone|home phone|work phone|business phone|number)$/],
  ["gradYear", /^(grad year|graduation year|year|class|class of|class year|preferred class year|grad)$/],
  ["company", /^(company|company name|company ?\/ ?grad year|account|account name|organi[sz]ation|organi[sz]ation name|employer|business name|primary business name|university|uni)$/],
  ["role", /^(role|title|job title|position|job|business title|primary business title)$/],
];

function headerField(cell: string): Field | null {
  const c = cell.toLowerCase().replace(/[^a-z/ ]/g, " ").replace(/\s+/g, " ").trim();
  if (!c || c.length > 30) return null;
  for (const [field, re] of HEADER_PATTERNS) if (re.test(c)) return field;
  return null;
}

function looksLikeHeader(row: string[]): boolean {
  if (row.some((c) => EMAIL.test(c) || YEAR.test(c) || (PHONE.test(c) && /\d{6,}/.test(c.replace(/\D/g, ""))))) return false;
  const mapped = row.map(headerField).filter(Boolean);
  return mapped.includes("fullName") || mapped.includes("firstName") || mapped.length >= 2;
}

/** Turns one header-less row into fields by recognising emails, phones and years. */
function classify(cells: string[]): BatchRow {
  const out: BatchRow = { fullName: "", company: "", role: "", phone: "", email: "", gradYear: "" };
  const rest: string[] = [];
  let yearSecond = false;
  cells.forEach((cell, i) => {
    if (!cell) return;
    if (i === 0) out.fullName = cell;
    else if (!out.email && EMAIL.test(cell)) out.email = cell;
    else if (!out.gradYear && YEAR.test(cell)) {
      out.gradYear = cell;
      yearSecond = i === 1;
    } else if (!out.phone && PHONE.test(cell) && /\d{6,}/.test(cell.replace(/\D/g, ""))) out.phone = cell;
    else rest.push(cell);
  });
  if (yearSecond) {
    // Telethon order: Name, Grad Year, Role, … so the first text column is the role.
    out.role = rest[0] ?? "";
    out.company = rest.slice(1).join(", ");
  } else {
    out.company = rest[0] ?? "";
    out.role = rest.slice(1).join(", ");
  }
  return out;
}

export type ParsedBatch = { rows: BatchRow[]; skipped: number; truncated: number; hadHeader: boolean };

export function parseBatch(text: string): ParsedBatch {
  const table = parseDelimited(text);
  if (!table.length) return { rows: [], skipped: 0, truncated: 0, hadHeader: false };
  let rows: BatchRow[];
  let hadHeader = false;
  if (looksLikeHeader(table[0]!)) {
    hadHeader = true;
    const map = table[0]!.map(headerField);
    rows = table.slice(1).map((cells) => {
      const r: BatchRow = { fullName: "", company: "", role: "", phone: "", email: "", gradYear: "" };
      let first = "";
      let last = "";
      cells.forEach((cell, i) => {
        const f = map[i];
        if (!f || !cell) return;
        if (f === "firstName") first ||= cell;
        else if (f === "lastName") last ||= cell;
        else if (!r[f]) r[f] = cell;
      });
      if (!r.fullName) r.fullName = [first, last].filter(Boolean).join(" ");
      // "Company/Grad Year" column: a bare year goes to gradYear.
      if (YEAR.test(r.company) && !r.gradYear) {
        r.gradYear = r.company;
        r.company = "";
      }
      return r;
    });
  } else {
    rows = table.map(classify);
  }
  const valid = rows.filter((r) => r.fullName.trim().length >= 2 && !EMAIL.test(r.fullName));
  const skipped = rows.length - valid.length;
  const truncated = Math.max(0, valid.length - MAX_BATCH);
  return { rows: valid.slice(0, MAX_BATCH), skipped, truncated, hadHeader };
}

export function rowToRoleCompany(row: BatchRow, mode: Mode): string {
  if (mode === "sdr") return [row.role, row.company].filter(Boolean).join(", ");
  return [row.role, row.company].filter(Boolean).join(", ");
}

/* ------------------------------ CSV export ------------------------------ */

/**
 * Escapes one cell for Excel: always quoted, quotes doubled, and cells that
 * start with = + - @ (or tab/CR) are prefixed with ' so Excel won't run them
 * as formulas (CSV injection).
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Excel-friendly CSV: UTF-8 BOM (so £ shows correctly) and CRLF line endings. */
export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
