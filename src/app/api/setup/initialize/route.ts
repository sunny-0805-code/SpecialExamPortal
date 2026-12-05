import { NextResponse } from "next/server";
import { getSessionUser, hashPassword } from "@/lib/auth";
import {
  getSpreadsheetHealth,
  initializeSpreadsheetTabs,
} from "@/lib/sheets-client";
import { createTeacher, listTeachers } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      setupSecret?: string;
      initialTeacher?: {
        name?: string;
        email?: string;
        password?: string;
      };
    };

    const configuredSecret = process.env.SETUP_SECRET?.trim();
    const health = await getSpreadsheetHealth();
    if (!health.configured) {
      return NextResponse.json(
        {
          error:
            "Google Sheets environment variables are missing. Configure .env.local first.",
        },
        { status: 503 }
      );
    }

    const session = await getSessionUser();
    if (health.teacherCount > 0 && (!session || session.role !== "teacher")) {
      return NextResponse.json(
        {
          error:
            "Teachers already exist in this spreadsheet. Sign in as a Teacher to re-verify or initialize tabs.",
        },
        { status: 401 }
      );
    }

    if (
      configuredSecret &&
      (!session || session.role !== "teacher") &&
      body.setupSecret !== configuredSecret
    ) {
      return NextResponse.json(
        { error: "Invalid setup secret." },
        { status: 403 }
      );
    }

    const report = await initializeSpreadsheetTabs();

    let createdInitialTeacher = false;
    const t = body.initialTeacher;
    if (t && t.name?.trim() && t.email?.trim() && t.password?.trim()) {
      const existingTeachers = await listTeachers(true);
      if (existingTeachers.length === 0) {
        const password_hash = await hashPassword(t.password.trim());
        await createTeacher({
          teacher_id: `TCH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          name: t.name.trim(),
          email: t.email.trim().toLowerCase(),
          password_hash,
          created_by: "SYSTEM_SETUP",
          created_at: new Date().toISOString(),
        });
        createdInitialTeacher = true;
      }
    }

    return NextResponse.json({
      success: true,
      report,
      createdInitialTeacher,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
