import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getExamBundle,
  listAssignments,
  listSubmissions,
  saveOrUpdateSubmission,
} from "@/lib/sheets-repo";
import { isExamPurelyObjective } from "@/lib/grading-engine";
import { handleApiError } from "@/lib/api-helpers";
import type {
  QuestionScoreBreakdown,
  ReevaluationState,
} from "@/types/portal";

export async function POST(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const student = await requireRole("student");
    const { examId } = await context.params;
    const body = (await req.json()) as {
      action: "apply_round_1" | "accept_round_1" | "apply_round_2";
      target_question_ids?: string[];
      reason?: string;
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

    if (!bundle.exam.grades_published) {
      return NextResponse.json(
        { error: "Grades have not been published for this examination yet." },
        { status: 403 }
      );
    }

    if (isExamPurelyObjective(bundle.questions)) {
      return NextResponse.json(
        {
          error:
            "Re-evaluation is not enabled for purely objective examinations.",
        },
        { status: 400 }
      );
    }

    const submission = submissions.find(
      (s) => s.exam_id === examId && s.student_id === student.id
    );
    if (!submission) {
      return NextResponse.json(
        { error: "Submission not found." },
        { status: 404 }
      );
    }

    const currentReeval: ReevaluationState = submission.reevaluation || {
      current_round: 0,
    };

    if (currentReeval.disqualified) {
      return NextResponse.json(
        {
          error:
            "Your examination paper has been disqualified/cancelled. Re-evaluation is no longer permitted.",
        },
        { status: 403 }
      );
    }

    const activeScores: Record<string, QuestionScoreBreakdown> = {};
    for (const q of bundle.questions) {
      const existing =
        submission.teacher_scores?.[q.question_id] ||
        submission.ai_scores?.[q.question_id];
      activeScores[q.question_id] = existing
        ? { ...existing }
        : {
            positive_marks: 0,
            negative_deduction: 0,
            net_score: 0,
            max_marks: q.marks,
            status: "skipped",
            feedback: "",
            source: "teacher",
          };
    }

    if (body.action === "apply_round_1") {
      if (currentReeval.current_round !== 0 || currentReeval.round1) {
        return NextResponse.json(
          { error: "Round 1 re-evaluation has already been requested." },
          { status: 400 }
        );
      }

      const reason = (body.reason || "").trim();
      if (!reason) {
        return NextResponse.json(
          {
            error:
              "Please enter a valid academic reason explaining why the decreased mark areas warrant review.",
          },
          { status: 400 }
        );
      }

      const requestedIds = Array.from(new Set(body.target_question_ids || []));
      if (requestedIds.length === 0) {
        return NextResponse.json(
          {
            error:
              "Select at least one question where marks were decreased/deducted for Round 1 re-evaluation.",
          },
          { status: 400 }
        );
      }

      // Verify every selected question is genuinely a decreased-mark area (< max marks)
      const qMap = new Map(bundle.questions.map((q) => [q.question_id, q]));
      for (const qId of requestedIds) {
        const q = qMap.get(qId);
        if (!q) {
          return NextResponse.json(
            { error: "Invalid question selected." },
            { status: 400 }
          );
        }
        const net = activeScores[qId]?.net_score ?? 0;
        if (net >= q.marks) {
          return NextResponse.json(
            {
              error: `Question Q${q.question_number} already has full marks (${q.marks}). Round 1 evaluates decreased-mark areas only.`,
            },
            { status: 400 }
          );
        }
      }

      const nextReeval: ReevaluationState = {
        ...currentReeval,
        current_round: 1,
        round1: {
          round: 1,
          status: "pending",
          requested_at: new Date().toISOString(),
          target_question_ids: requestedIds,
          reason,
          baseline_scores: activeScores,
          baseline_final_score: submission.final_score,
        },
      };

      const updated = { ...submission, reevaluation: nextReeval };
      await saveOrUpdateSubmission(updated);
      return NextResponse.json({ submission: updated });
    }

    if (body.action === "accept_round_1") {
      if (currentReeval.round1?.status !== "completed" || currentReeval.round2) {
        return NextResponse.json(
          { error: "Round 1 must be completed before accepting its result." },
          { status: 400 }
        );
      }
      const nextReeval: ReevaluationState = {
        ...currentReeval,
        round1_accepted: true,
      };
      const updated = { ...submission, reevaluation: nextReeval };
      await saveOrUpdateSubmission(updated);
      return NextResponse.json({ submission: updated });
    }

    if (body.action === "apply_round_2") {
      if (
        currentReeval.current_round !== 1 ||
        currentReeval.round1?.status !== "completed"
      ) {
        return NextResponse.json(
          {
            error:
              "You may opt in for Round 2 only after completing Round 1 and finding the outcome unsatisfactory.",
          },
          { status: 400 }
        );
      }
      if (currentReeval.round1_accepted) {
        return NextResponse.json(
          { error: "You already accepted the Round 1 re-evaluation result." },
          { status: 400 }
        );
      }
      if (currentReeval.round2) {
        return NextResponse.json(
          { error: "Round 2 re-evaluation has already been requested." },
          { status: 400 }
        );
      }

      const reason = (body.reason || "").trim();
      if (!reason) {
        return NextResponse.json(
          {
            error:
              "Please enter an academic reason for requesting Round 2 whole-paper re-evaluation.",
          },
          { status: 400 }
        );
      }

      const nextReeval: ReevaluationState = {
        ...currentReeval,
        current_round: 2,
        round2: {
          round: 2,
          status: "pending",
          requested_at: new Date().toISOString(),
          target_question_ids: bundle.questions.map((q) => q.question_id),
          reason,
          baseline_scores: activeScores,
          baseline_final_score: submission.final_score,
        },
      };

      const updated = { ...submission, reevaluation: nextReeval };
      await saveOrUpdateSubmission(updated);
      return NextResponse.json({ submission: updated });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
