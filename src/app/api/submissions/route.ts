import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { batchGetTabs } from "@/lib/sheets-client";
import { SHEET_TABS } from "@/lib/sheets-schema";
import {
  parseAssignmentRow,
  parseExamRow,
  parseStudentRow,
  parseSubmissionRow,
} from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";
import type {
  ExamAssignmentRecord,
  ExamRecord,
  StudentRecord,
  SubmissionRecord,
} from "@/types/portal";

export async function GET(req: Request) {
  try {
    await requireRole("teacher");
    const { searchParams } = new URL(req.url);
    const examIdFilter = searchParams.get("examId");

    const data = await batchGetTabs(
      [
        SHEET_TABS.SUBMISSIONS,
        SHEET_TABS.STUDENTS,
        SHEET_TABS.EXAMS,
        SHEET_TABS.EXAM_ASSIGNMENTS,
      ],
      true
    );

    const studentsMap = new Map(
      (data[SHEET_TABS.STUDENTS] || [])
        .slice(1)
        .map(parseStudentRow)
        .filter((s): s is StudentRecord => Boolean(s))
        .map((s) => [s.student_id, s])
    );

    const examsMap = new Map(
      (data[SHEET_TABS.EXAMS] || [])
        .slice(1)
        .map(parseExamRow)
        .filter((e): e is ExamRecord => Boolean(e))
        .map((e) => [e.exam_id, e])
    );

    const assignments = (data[SHEET_TABS.EXAM_ASSIGNMENTS] || [])
      .slice(1)
      .map(parseAssignmentRow)
      .filter((a): a is ExamAssignmentRecord => Boolean(a));

    const submissions = (data[SHEET_TABS.SUBMISSIONS] || [])
      .slice(1)
      .map(parseSubmissionRow)
      .filter((s): s is SubmissionRecord => Boolean(s))
      .filter((s) => !examIdFilter || s.exam_id === examIdFilter)
      .map((s) => {
        const student = studentsMap.get(s.student_id);
        const exam = examsMap.get(s.exam_id);
        const assignment = assignments.find(
          (a) => a.exam_id === s.exam_id && a.student_id === s.student_id
        );
        return {
          ...s,
          student_name: student?.name || s.student_id,
          student_roll_number: student?.roll_number || "",
          student_login_id: student?.login_id || "",
          exam_title: exam?.title || s.exam_id,
          subject_code: exam?.subject_code || "",
          total_marks: exam?.total_marks ?? 0,
          grades_published: exam?.grades_published ?? false,
          assignment_status: assignment?.status || "Submitted",
        };
      });

    return NextResponse.json({ submissions });
  } catch (err) {
    return handleApiError(err);
  }
}
