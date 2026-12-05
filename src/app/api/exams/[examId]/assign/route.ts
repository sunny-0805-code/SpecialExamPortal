import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  listAssignments,
  listStudents,
  replaceExamAssignments,
} from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  _req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    await requireRole("teacher");
    const { examId } = await context.params;
    const assignments = await listAssignments(true);
    const forExam = assignments.filter((a) => a.exam_id === examId);
    return NextResponse.json({ assignments: forExam });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    await requireRole("teacher");
    const { examId } = await context.params;
    const body = (await req.json()) as {
      assignAll?: boolean;
      studentIds?: string[];
    };

    let targetStudentIds: string[] = [];
    if (body.assignAll) {
      const students = await listStudents(true);
      targetStudentIds = students.map((s) => s.student_id);
    } else if (Array.isArray(body.studentIds)) {
      targetStudentIds = body.studentIds;
    }

    await replaceExamAssignments(examId, targetStudentIds);
    const updated = (await listAssignments(true)).filter(
      (a) => a.exam_id === examId
    );
    return NextResponse.json({
      assignedCount: updated.length,
      assignments: updated,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
