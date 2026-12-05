import crypto from "node:crypto";
import type { StudentRecord } from "@/types/portal";

const PASSCODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateSecurePasscode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += PASSCODE_ALPHABET[bytes[i] % PASSCODE_ALPHABET.length];
  }
  return out;
}

export function generateUniqueLoginId(
  rollNumber: string,
  name: string,
  existingLoginIds: Set<string>
): string {
  const cleanRoll = rollNumber
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
  const namePrefix = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 4)
    .padEnd(2, "S");

  const base = cleanRoll ? `STU-${cleanRoll}` : `STU-${namePrefix}`;
  if (!existingLoginIds.has(base)) {
    existingLoginIds.add(base);
    return base;
  }

  for (let i = 1; i <= 999; i++) {
    const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
    const candidate = `${base}-${suffix}`;
    if (!existingLoginIds.has(candidate)) {
      existingLoginIds.add(candidate);
      return candidate;
    }
  }

  const fallback = `STU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  existingLoginIds.add(fallback);
  return fallback;
}

export interface ParsedStudentCsvRow {
  name: string;
  roll_number: string;
}

/**
 * Parses CSV text containing student name and roll number columns.
 * Accepts headered CSVs (e.g. "name,roll_number") or 2-column headerless rows.
 */
export function parseStudentsCsv(csvText: string): ParsedStudentCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const splitCsvLine = (line: string): string[] => {
    const cols: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cols.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  };

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  let nameIdx = 0;
  let rollIdx = 1;
  let startRow = 0;

  if (
    firstCols.some((c) => c.includes("name")) ||
    firstCols.some((c) => c.includes("roll"))
  ) {
    startRow = 1;
    const foundName = firstCols.findIndex((c) => c.includes("name"));
    const foundRoll = firstCols.findIndex((c) => c.includes("roll"));
    if (foundName >= 0) nameIdx = foundName;
    if (foundRoll >= 0) rollIdx = foundRoll;
  }

  const parsed: ParsedStudentCsvRow[] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const name = (cols[nameIdx] || "").trim();
    const roll_number = (cols[rollIdx] || "").trim();
    if (name && roll_number) {
      parsed.push({ name, roll_number });
    }
  }
  return parsed;
}

export function studentsToCsv(students: StudentRecord[]): string {
  const escape = (val: string) => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const header = ["student_id", "name", "roll_number", "login_id", "passcode", "created_at"];
  const rows = students.map((s) =>
    [s.student_id, s.name, s.roll_number, s.login_id, s.passcode, s.created_at]
      .map((cell) => escape(String(cell ?? "")))
      .join(",")
  );
  return [header.join(","), ...rows].join("\r\n");
}
