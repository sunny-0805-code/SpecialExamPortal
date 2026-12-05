import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listAssignments,
  listSubmissions,
  saveOrUpdateSubmission,
} from "@/lib/sheets-repo";
import {
  computeFinalExamScore,
  gradeObjectiveQuestion,
  isExamPurelyObjective,
  isObjectiveType,
} from "@/lib/grading-engine";
import { handleApiError } from "@/lib/api-helpers";
import type {
  QuestionScoreBreakdown,
  SubmissionRecord,
} from "@/types/portal";

export async function POST(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const student = await requireRole("student");
    const { examId } = await context.params;
    const body = (await req.json()) as {
      answers?: Record<string, string>;
      violation_count?: number;
    };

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
    if (existingSub) {
      return NextResponse.json(
        { error: "Submission already recorded for this examination." },
        { status: 409 }
      );
    }

    const answers = body.answers || {};
    const violationCount = Math.max(0, Number(body.violation_count || 0));

    // Auto-evaluate ALL objective questions (MCQ, True/False, Fill in the Blanks)
    // irrespective of the exam. Teacher may cross-check optionally if desired.
    const autoObjectiveScores: Record<string, QuestionScoreBreakdown> = {};
    const feedback: Record<string, string> = {};

    for (const q of bundle.questions) {
      if (isObjectiveType(q.question_type)) {
        const res = gradeObjectiveQuestion(
          q,
          answers[q.question_id],
          bundle.exam.has_negative_marking
        );
        autoObjectiveScores[q.question_id] = res;
        feedback[q.question_id] = res.feedback;
      }
    }

    const purelyObjective = isExamPurelyObjective(bundle.questions);
    const totals = computeFinalExamScore(
      bundle.exam,
      bundle.questions,
      autoObjectiveScores
    );

    const submission: SubmissionRecord = {
      submission_id: `SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      exam_id: examId,
      student_id: student.id,
      answers,
      ai_scores: autoObjectiveScores,
      teacher_scores: { ...autoObjectiveScores },
      negative_deductions: totals.negativeDeductionsMap,
      final_score: totals.finalScore,
      feedback,
      violation_count: violationCount,
      submitted_at: new Date().toISOString(),
    };

    await saveOrUpdateSubmission(
      submission,
      purelyObjective ? "Graded" : "Submitted"
    );

    return NextResponse.json({
      success: true,
      submission_id: submission.submission_id,
      status: purelyObjective ? "Graded" : "Submitted",
      submitted_at: submission.submitted_at,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
