import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  generateSecurePasscode,
  generateUniqueLoginId,
  parseStudentsCsv,
  studentsToCsv,
} from "@/lib/credentials";
import { createStudentsBatch, listStudents } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";
import type { StudentRecord } from "@/types/portal";

export async function GET(req: Request) {
  try {
    await requireRole("teacher");
    const { searchParams } = new URL(req.url);
    const students = await listStudents(true);

    if (searchParams.get("format") === "csv") {
      const csv = studentsToCsv(students);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="special-examination-portal-students.csv"',
        },
      });
    }

    return NextResponse.json({ students });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireRole("teacher");
    const body = (await req.json()) as {
      name?: string;
      roll_number?: string;
      csvText?: string;
      students?: Array<{ name?: string; roll_number?: string }>;
    };

    let candidates: Array<{ name: string; roll_number: string }> = [];

    if (body.csvText && body.csvText.trim()) {
      candidates = parseStudentsCsv(body.csvText);
    } else if (Array.isArray(body.students)) {
      candidates = body.students
        .map((s) => ({
          name: (s.name || "").trim(),
          roll_number: (s.roll_number || "").trim(),
        }))
        .filter((s) => s.name && s.roll_number);
    } else if (body.name && body.roll_number) {
      candidates = [
        {
          name: body.name.trim(),
          roll_number: body.roll_number.trim(),
        },
      ];
    }

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          error:
            "Provide at least one student with name and roll number (or valid CSV rows).",
        },
        { status: 400 }
      );
    }

    const existing = await listStudents(true);
    const existingRolls = new Set(
      existing.map((s) => s.roll_number.trim().toLowerCase())
    );
    const existingLoginIds = new Set(existing.map((s) => s.login_id));

    const created: StudentRecord[] = [];
    const skipped: Array<{ name: string; roll_number: string; reason: string }> =
      [];
    const now = new Date().toISOString();

    for (const item of candidates) {
      const normRoll = item.roll_number.toLowerCase();
      if (existingRolls.has(normRoll)) {
        skipped.push({
          ...item,
          reason: `Roll number "${item.roll_number}" is already registered.`,
        });
        continue;
      }
      existingRolls.add(normRoll);

      const login_id = generateUniqueLoginId(
        item.roll_number,
        item.name,
        existingLoginIds
      );
      const passcode = generateSecurePasscode(8);

      created.push({
        student_id: `STD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        name: item.name,
        roll_number: item.roll_number,
        login_id,
        passcode,
        created_at: now,
      });
    }

    if (created.length > 0) {
      await createStudentsBatch(created);
    }

    return NextResponse.json({
      created,
      skipped,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
