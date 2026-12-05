import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { batchGetTabs } from "@/lib/sheets-client";
import { SHEET_TABS } from "@/lib/sheets-schema";
import {
  parseAssignmentRow,
  parseExamRow,
  parseQuestionRow,
  parseSectionRow,
  parseSubmissionRow,
  saveFullExam,
} from "@/lib/sheets-repo";
import {
  normalizeExamBundle,
  type SaveExamPayload,
} from "@/lib/exam-normalizer";
import { handleApiError } from "@/lib/api-helpers";
import type { ExamRecord, QuestionRecord, SectionRecord } from "@/types/portal";

export async function GET() {
  try {
    await requireRole("teacher");
    const data = await batchGetTabs(
      [
        SHEET_TABS.EXAMS,
        SHEET_TABS.SECTIONS,
        SHEET_TABS.QUESTIONS,
        SHEET_TABS.EXAM_ASSIGNMENTS,
        SHEET_TABS.SUBMISSIONS,
      ],
      true
    );

    const exams = (data[SHEET_TABS.EXAMS] || [])
      .slice(1)
      .map(parseExamRow)
      .filter((e): e is ExamRecord => Boolean(e));
    const sections = (data[SHEET_TABS.SECTIONS] || [])
      .slice(1)
      .map(parseSectionRow)
      .filter((s): s is SectionRecord => Boolean(s));
    const questions = (data[SHEET_TABS.QUESTIONS] || [])
      .slice(1)
      .map(parseQuestionRow)
      .filter((q): q is QuestionRecord => Boolean(q));
    const assignments = (data[SHEET_TABS.EXAM_ASSIGNMENTS] || [])
      .slice(1)
      .map(parseAssignmentRow)
      .filter((a) => Boolean(a));
    const submissions = (data[SHEET_TABS.SUBMISSIONS] || [])
      .slice(1)
      .map(parseSubmissionRow)
      .filter((s) => Boolean(s));

    const enriched = exams.map((exam) => ({
      ...exam,
      section_count: sections.filter((s) => s.exam_id === exam.exam_id).length,
      question_count: questions.filter((q) => q.exam_id === exam.exam_id).length,
      assigned_count: assignments.filter((a) => a?.exam_id === exam.exam_id)
        .length,
      submission_count: submissions.filter((s) => s?.exam_id === exam.exam_id)
        .length,
    }));

    return NextResponse.json({ exams: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const teacher = await requireRole("teacher");
    const body = (await req.json()) as SaveExamPayload;

    if (!body.title?.trim() || !body.subject_code?.trim() || !body.date?.trim()) {
      return NextResponse.json(
        { error: "Exam title, subject code, and scheduled date are required." },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.sections) || body.sections.length === 0) {
      return NextResponse.json(
        { error: "Add at least one exam section with questions." },
        { status: 400 }
      );
    }

    const totalQuestions = body.sections.reduce(
      (sum, s) => sum + (s.questions?.length || 0),
      0
    );
    if (totalQuestions === 0) {
      return NextResponse.json(
        { error: "Add at least one question to the exam." },
        { status: 400 }
      );
    }

    const examId = `EXM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const bundle = normalizeExamBundle(examId, teacher.identifier, body);
    await saveFullExam({ ...bundle, isNew: true });

    return NextResponse.json(bundle, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
