import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listSubmissions,
  saveOrUpdateSubmission,
} from "@/lib/sheets-repo";
import {
  computeFinalExamScore,
  roundScore,
  validateNoDecreaseReevaluation,
} from "@/lib/grading-engine";
import { handleApiError } from "@/lib/api-helpers";
import type {
  QuestionScoreBreakdown,
  ReevaluationState,
  SubmissionRecord,
} from "@/types/portal";

export async function POST(
  req: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  try {
    await requireRole("teacher");
    const { submissionId } = await context.params;
    const body = (await req.json()) as {
      action: "complete_round" | "disqualify";
      teacher_scores?: Record<string, QuestionScoreBreakdown>;
      teacher_note?: string;
      disqualification_reason?: string;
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

    const reeval: ReevaluationState = existing.reevaluation || {
      current_round: 0,
    };

    if (reeval.disqualified) {
      return NextResponse.json(
        { error: "This candidate paper is already disqualified/cancelled." },
        { status: 400 }
      );
    }

    const activeRound =
      reeval.current_round === 2 && reeval.round2?.status === "pending"
        ? reeval.round2
        : reeval.current_round === 1 && reeval.round1?.status === "pending"
          ? reeval.round1
          : null;

    if (!activeRound) {
      return NextResponse.json(
        { error: "There is no pending re-evaluation round for this submission." },
        { status: 400 }
      );
    }

    if (body.action === "disqualify") {
      const reason =
        (body.disqualification_reason || "").trim() ||
        "Disqualified/cancelled due to unjustified mark increase appeal (pleading/begging).";
      const nextReeval: ReevaluationState = {
        ...reeval,
        disqualified: true,
        disqualification_reason: reason,
        disqualified_at: new Date().toISOString(),
        ...(activeRound.round === 1 && reeval.round1
          ? {
              round1: {
                ...reeval.round1,
                status: "completed",
                reviewed_at: new Date().toISOString(),
                teacher_note: reason,
                updated_final_score: 0,
              },
            }
          : {}),
        ...(activeRound.round === 2 && reeval.round2
          ? {
              round2: {
                ...reeval.round2,
                status: "completed",
                reviewed_at: new Date().toISOString(),
                teacher_note: reason,
                updated_final_score: 0,
              },
            }
          : {}),
      };

      const updated: SubmissionRecord = {
        ...existing,
        final_score: 0,
        reevaluation: nextReeval,
      };
      await saveOrUpdateSubmission(updated, "Graded");
      return NextResponse.json({ submission: updated });
    }

    if (body.action === "complete_round") {
      const incoming = body.teacher_scores || {};
      const baseline = activeRound.baseline_scores || {};
      const allowedSet = new Set(activeRound.target_question_ids);
      const nextScores: Record<string, QuestionScoreBreakdown> = {};
      const feedback: Record<string, string> = { ...existing.feedback };

      for (const q of bundle.questions) {
        const baseEntry =
          baseline[q.question_id] ||
          existing.teacher_scores?.[q.question_id] ||
          existing.ai_scores?.[q.question_id];

        // In Round 1, only decreased-mark target questions may change; others stay at baseline
        if (activeRound.round === 1 && !allowedSet.has(q.question_id)) {
          if (baseEntry) {
            nextScores[q.question_id] = { ...baseEntry };
            feedback[q.question_id] = baseEntry.feedback;
          }
          continue;
        }

        const tEntry = incoming[q.question_id];
        if (tEntry) {
          const pos = roundScore(
            Math.min(q.marks, Math.max(0, Number(tEntry.positive_marks || 0)))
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
              (net >= q.marks
                ? "correct"
                : net > 0
                  ? "partial"
                  : neg > 0
                    ? "incorrect"
                    : "skipped"),
            feedback: (tEntry.feedback || "").trim(),
            source: "teacher",
          };
          nextScores[q.question_id] = normalized;
          feedback[q.question_id] = normalized.feedback;
        } else if (baseEntry) {
          nextScores[q.question_id] = { ...baseEntry };
          feedback[q.question_id] = baseEntry.feedback;
        }
      }

      // Enforce strictly non-decreasing marks rule
      const noDecreaseCheck = validateNoDecreaseReevaluation(
        bundle.questions,
        baseline,
        nextScores
      );
      if (!noDecreaseCheck.ok) {
        return NextResponse.json(
          { error: noDecreaseCheck.error },
          { status: 400 }
        );
      }

      const totals = computeFinalExamScore(
        bundle.exam,
        bundle.questions,
        nextScores
      );

      if (totals.finalScore < activeRound.baseline_final_score) {
        return NextResponse.json(
          {
            error: `Total score cannot be decreased during re-evaluation (baseline ${activeRound.baseline_final_score}, proposed ${totals.finalScore}).`,
          },
          { status: 400 }
        );
      }

      const completedRound = {
        ...activeRound,
        status: "completed" as const,
        reviewed_at: new Date().toISOString(),
        teacher_note: (body.teacher_note || "").trim(),
        updated_final_score: totals.finalScore,
      };

      const nextReeval: ReevaluationState = {
        ...reeval,
        ...(activeRound.round === 1 ? { round1: completedRound } : {}),
        ...(activeRound.round === 2 ? { round2: completedRound } : {}),
      };

      const updated: SubmissionRecord = {
        ...existing,
        teacher_scores: nextScores,
        negative_deductions: totals.negativeDeductionsMap,
        final_score: totals.finalScore,
        feedback,
        reevaluation: nextReeval,
      };

      await saveOrUpdateSubmission(updated, "Graded");
      return NextResponse.json({ submission: updated, totals });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
