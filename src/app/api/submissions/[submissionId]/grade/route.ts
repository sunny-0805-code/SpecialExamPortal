import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listSubmissions,
  saveOrUpdateSubmission,
} from "@/lib/sheets-repo";
import {
  computeFinalExamScore,
  gradeObjectiveQuestion,
  isObjectiveType,
  roundScore,
} from "@/lib/grading-engine";
import { handleApiError } from "@/lib/api-helpers";
import type { QuestionScoreBreakdown, SubmissionRecord } from "@/types/portal";

export async function POST(
  req: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  try {
    await requireRole("teacher");
    const { submissionId } = await context.params;
    const body = (await req.json()) as {
      action: "auto_objective" | "save_teacher_grades";
      teacher_scores?: Record<string, QuestionScoreBreakdown>;
      finalize?: boolean;
    };

    const submissions = await listSubmissions(true);
    const existing = submissions.find((s) => s.submission_id === submissionId);
    if (!existing) {
      return NextResponse.json(
        { error: "Submission not found." },
        { status: 404 }
      );
    }

    const bundle = await getExamBundle(existing.exam_id, true);
    if (!bundle.exam) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }

    let updated: SubmissionRecord = { ...existing };

    if (body.action === "auto_objective") {
      const nextTeacherScores: Record<string, QuestionScoreBreakdown> = {
        ...existing.teacher_scores,
      };
      for (const q of bundle.questions) {
        if (isObjectiveType(q.question_type)) {
          const checked = gradeObjectiveQuestion(
            q,
            existing.answers[q.question_id],
            bundle.exam.has_negative_marking
          );
          nextTeacherScores[q.question_id] = {
            ...checked,
            source: "teacher",
          };
        }
      }

      const totals = computeFinalExamScore(
        bundle.exam,
        bundle.questions,
        nextTeacherScores
      );
      const feedback: Record<string, string> = { ...existing.feedback };
      for (const [qId, bd] of Object.entries(nextTeacherScores)) {
        if (bd.feedback) feedback[qId] = bd.feedback;
      }

      updated = {
        ...existing,
        teacher_scores: nextTeacherScores,
        negative_deductions: totals.negativeDeductionsMap,
        final_score: totals.finalScore,
        feedback,
      };
      await saveOrUpdateSubmission(updated);
      return NextResponse.json({ submission: updated, totals });
    }

    if (body.action === "save_teacher_grades") {
      const incoming = body.teacher_scores || {};
      const normalizedTeacherScores: Record<string, QuestionScoreBreakdown> =
        {};
      const feedback: Record<string, string> = {};

      for (const q of bundle.questions) {
        const tEntry = incoming[q.question_id];
        if (tEntry) {
          const pos = roundScore(
            Math.max(0, Number(tEntry.positive_marks || 0))
          );
          const neg = roundScore(
            Math.max(0, Number(tEntry.negative_deduction || 0))
          );
          const net = roundScore(pos - neg);
          const normalized: QuestionScoreBreakdown = {
            positive_marks: pos,
            negative_deduction: neg,
            net_score: net,
            max_marks: q.marks,
            status:
              tEntry.status ||
              (net > 0 ? "correct" : neg > 0 ? "incorrect" : "skipped"),
            feedback: (tEntry.feedback || "").trim(),
            source: "teacher",
          };
          normalizedTeacherScores[q.question_id] = normalized;
          feedback[q.question_id] = normalized.feedback;
        }
      }

      const totals = computeFinalExamScore(
        bundle.exam,
        bundle.questions,
        normalizedTeacherScores
      );

      updated = {
        ...existing,
        ai_scores: {},
        teacher_scores: normalizedTeacherScores,
        negative_deductions: totals.negativeDeductionsMap,
        final_score: totals.finalScore,
        feedback,
      };

      await saveOrUpdateSubmission(
        updated,
        body.finalize !== false ? "Graded" : undefined
      );
      return NextResponse.json({ submission: updated, totals });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
