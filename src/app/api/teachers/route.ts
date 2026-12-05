import { NextResponse } from "next/server";
import { hashPassword, requireRole } from "@/lib/auth";
import { createTeacher, listTeachers } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    await requireRole("teacher");
    const teachers = await listTeachers(true);
    return NextResponse.json({
      teachers: teachers.map((t) => ({
        teacher_id: t.teacher_id,
        name: t.name,
        email: t.email,
        created_by: t.created_by,
        created_at: t.created_at,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireRole("teacher");
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };

    const name = (body.name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const password = (body.password || "").trim();

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { error: "Name, valid email, and password (min 6 chars) are required." },
        { status: 400 }
      );
    }

    const existing = await listTeachers(true);
    if (existing.some((t) => t.email === email)) {
      return NextResponse.json(
        { error: `A teacher account with email "${email}" already exists.` },
        { status: 409 }
      );
    }

    const password_hash = await hashPassword(password);
    const teacher = {
      teacher_id: `TCH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      name,
      email,
      password_hash,
      created_by: actor.identifier,
      created_at: new Date().toISOString(),
    };

    await createTeacher(teacher);

    return NextResponse.json({
      teacher: {
        teacher_id: teacher.teacher_id,
        name: teacher.name,
        email: teacher.email,
        created_by: teacher.created_by,
        created_at: teacher.created_at,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
