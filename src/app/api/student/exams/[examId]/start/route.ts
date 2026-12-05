import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listAssignments,
  listSubmissions,
  updateAssignmentStatus,
} from "@/lib/sheets-repo";
import { parseScheduledDate } from "@/lib/sheets-schema";
import { getTodayIsoDate, handleApiError } from "@/lib/api-helpers";

export async function POST(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const student = await requireRole("student");
    const { examId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { date?: string };
    const today = getTodayIsoDate(body.date);

    const [bundle, assignments, submissions] = await Promise.all([
      getExamBundle(examId, true),
      listAssignments(true),
      listSubmissions(true),
    ]);

    if (!bundle.exam) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }

    const assignment = assignments.find(
      (a) => a.exam_id === examId && a.student_id === student.id
    );
    if (!assignment) {
      return NextResponse.json(
        { error: "You are not assigned to this examination." },
        { status: 403 }
      );
    }

    const existingSub = submissions.find(
      (s) => s.exam_id === examId && s.student_id === student.id
    );
    if (
      existingSub ||
      assignment.status === "Submitted" ||
      assignment.status === "Graded"
    ) {
      return NextResponse.json(
        { error: "This examination has already been submitted." },
        { status: 409 }
      );
    }

    const schedule = parseScheduledDate(bundle.exam.scheduled_date);
    if (schedule.date !== today) {
      return NextResponse.json(
        {
          error: `This examination is scheduled for ${schedule.date}, not ${today}.`,
        },
        { status: 403 }
      );
    }

    if (assignment.status === "Pending") {
      await updateAssignmentStatus(examId, student.id, "In-Progress");
    }

    return NextResponse.json({
      exam: bundle.exam,
      sections: bundle.sections,
      questions: bundle.questions.map((q) => ({
        ...q,
        answer_key: "",
        rubric: "",
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
