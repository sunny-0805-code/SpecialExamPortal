import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { batchGetTabs } from "@/lib/sheets-client";
import { parseScheduledDate, SHEET_TABS } from "@/lib/sheets-schema";
import {
  parseAssignmentRow,
  parseExamRow,
  parseSubmissionRow,
} from "@/lib/sheets-repo";
import { getTodayIsoDate, handleApiError } from "@/lib/api-helpers";
import type {
  ExamAssignmentRecord,
  ExamRecord,
  SubmissionRecord,
} from "@/types/portal";

export async function GET(req: Request) {
  try {
    const student = await requireRole("student");
    const { searchParams } = new URL(req.url);
    const today = getTodayIsoDate(searchParams.get("date"));

    const data = await batchGetTabs(
      [
        SHEET_TABS.EXAM_ASSIGNMENTS,
        SHEET_TABS.EXAMS,
        SHEET_TABS.SUBMISSIONS,
      ],
      true
    );

    const assignments = (data[SHEET_TABS.EXAM_ASSIGNMENTS] || [])
      .slice(1)
      .map(parseAssignmentRow)
      .filter(
        (a): a is ExamAssignmentRecord =>
          Boolean(a) && a!.student_id === student.id
      );

    const examMap = new Map(
      (data[SHEET_TABS.EXAMS] || [])
        .slice(1)
        .map(parseExamRow)
        .filter((e): e is ExamRecord => Boolean(e))
        .map((e) => [e.exam_id, e])
    );

    const subMap = new Map(
      (data[SHEET_TABS.SUBMISSIONS] || [])
        .slice(1)
        .map(parseSubmissionRow)
        .filter(
          (s): s is SubmissionRecord =>
            Boolean(s) && s!.student_id === student.id
        )
        .map((s) => [s.exam_id, s])
    );

    const todaysExams = assignments
      .map((asg) => {
        const exam = examMap.get(asg.exam_id);
        if (!exam) return null;
        const schedule = parseScheduledDate(exam.scheduled_date);
        if (schedule.date !== today) return null;
        const submission = subMap.get(exam.exam_id);
        return {
          assignment: {
            ...asg,
            // Do not expose "Graded" distinction until exam grades are published
            status:
              asg.status === "Graded" && !exam.grades_published
                ? "Submitted"
                : asg.status,
          },
          exam,
          schedule,
          submitted_at: submission?.submitted_at || null,
          violation_count: submission?.violation_count ?? null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    // Only expose results for examinations whose grades have been published at the exam level
    const publishedResults = assignments
      .map((asg) => {
        const exam = examMap.get(asg.exam_id);
        if (!exam || !exam.grades_published) return null;
        const submission = subMap.get(exam.exam_id);
        if (!submission) return null;
        return {
          exam,
          assignment: asg,
          final_score: submission.final_score,
          violation_count: submission.violation_count,
          submitted_at: submission.submitted_at,
          disqualified: Boolean(submission.reevaluation?.disqualified),
          reeval_round: submission.reevaluation?.current_round ?? 0,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return NextResponse.json({
      today,
      exams: todaysExams,
      publishedResults,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
