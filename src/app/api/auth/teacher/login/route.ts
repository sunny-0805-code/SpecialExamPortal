import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { listTeachers } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const teachers = await listTeachers(true);
    const teacher = teachers.find((t) => t.email === email);

    if (!teacher || !(await verifyPassword(password, teacher.password_hash))) {
      return NextResponse.json(
        { error: "Invalid teacher email or password." },
        { status: 401 }
      );
    }

    const token = await signSessionToken({
      id: teacher.teacher_id,
      role: "teacher",
      name: teacher.name,
      identifier: teacher.email,
    });

    const res = NextResponse.json({
      user: {
        id: teacher.teacher_id,
        role: "teacher",
        name: teacher.name,
        identifier: teacher.email,
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
