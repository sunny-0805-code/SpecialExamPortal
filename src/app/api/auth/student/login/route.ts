import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPasscodeConstantTime,
} from "@/lib/auth";
import { listStudents } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      login_id?: string;
      passcode?: string;
    };
    const loginId = (body.login_id || "").trim();
    const passcode = (body.passcode || "").trim();

    if (!loginId || !passcode) {
      return NextResponse.json(
        { error: "Student Login ID and Passcode are required." },
        { status: 400 }
      );
    }

    const students = await listStudents(true);
    const student = students.find(
      (s) => s.login_id.toLowerCase() === loginId.toLowerCase()
    );

    if (!student || !verifyPasscodeConstantTime(passcode, student.passcode)) {
      return NextResponse.json(
        { error: "Invalid Student Login ID or Passcode." },
        { status: 401 }
      );
    }

    const token = await signSessionToken({
      id: student.student_id,
      role: "student",
      name: student.name,
      identifier: student.login_id,
      roll_number: student.roll_number,
    });

    const res = NextResponse.json({
      user: {
        id: student.student_id,
        role: "student",
        name: student.name,
        identifier: student.login_id,
        roll_number: student.roll_number,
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
