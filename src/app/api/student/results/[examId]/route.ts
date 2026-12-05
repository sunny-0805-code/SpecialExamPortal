import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listAssignments,
  listSubmissions,
} from "@/lib/sheets-repo";
import {
  computeFinalExamScore,
  isExamPurelyObjective,
} from "@/lib/grading-engine";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  _req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const student = await requireRole("student");
    const { examId } = await context.params;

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

    if (!bundle.exam.grades_published) {
      return NextResponse.json(
        { error: "Grades for this examination have not been published yet." },
        { status: 403 }
      );
    }

    const submission = submissions.find(
      (s) => s.exam_id === examId && s.student_id === student.id
    );
    if (!submission) {
      return NextResponse.json(
        { error: "No submission recorded for this examination." },
        { status: 404 }
      );
    }

    const activeScores =
      Object.keys(submission.teacher_scores || {}).length > 0
        ? submission.teacher_scores
        : submission.ai_scores || {};

    const totals = computeFinalExamScore(
      bundle.exam,
      bundle.questions,
      activeScores
    );

    return NextResponse.json({
      exam: bundle.exam,
      sections: bundle.sections,
      questions: bundle.questions,
      is_purely_objective: isExamPurelyObjective(bundle.questions),
      submission: {
        ...submission,
        scores: activeScores,
      },
      totals,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
