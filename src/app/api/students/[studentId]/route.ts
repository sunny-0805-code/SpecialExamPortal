import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { generateSecurePasscode } from "@/lib/credentials";
import { updateStudentPasscode } from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ studentId: string }> }
) {
  try {
    await requireRole("teacher");
    const { studentId } = await context.params;
    const body = (await req.json()) as {
      passcode?: string;
      regenerate?: boolean;
    };

    const nextPasscode = body.regenerate
      ? generateSecurePasscode(8)
      : (body.passcode || "").trim();

    if (nextPasscode.length < 4) {
      return NextResponse.json(
        { error: "Student passcode must be at least 4 characters long." },
        { status: 400 }
      );
    }

    const updated = await updateStudentPasscode(studentId, nextPasscode);
    if (!updated) {
      return NextResponse.json(
        { error: "Student not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ student: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
