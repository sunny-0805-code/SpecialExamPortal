import { formatScheduledDate } from "@/lib/sheets-schema";
import type {
  ExamRecord,
  GradingMode,
  NegativeFloorMode,
  QuestionRecord,
  SectionRecord,
} from "@/types/portal";

export interface SaveExamPayload {
  title: string;
  subject_code: string;
  date: string;
  startTime?: string;
  endTime?: string;
  duration_minutes: number;
  has_negative_marking: boolean;
  negative_floor_mode?: NegativeFloorMode;
  grading_mode: GradingMode;
  sections: Array<{
    section_id?: string;
    section_order: number;
    section_title: string;
    section_instructions: string;
    default_marks_per_question: number;
    default_negative_marks: number;
    questions: Array<{
      question_id?: string;
      question_number: number;
      question_type: QuestionRecord["question_type"];
      question_text: string;
      options?: string[];
      blooms_level: QuestionRecord["blooms_level"];
      marks: number;
      negative_marks: number;
      answer_key: string;
      rubric: string;
    }>;
  }>;
}

export function normalizeExamBundle(
  examId: string,
  createdBy: string,
  payload: SaveExamPayload,
  gradesPublished = false
): {
  exam: ExamRecord;
  sections: SectionRecord[];
  questions: QuestionRecord[];
} {
  const sections: SectionRecord[] = [];
  const questions: QuestionRecord[] = [];
  let grandTotal = 0;

  payload.sections.forEach((sec, sIdx) => {
    const sectionId =
      sec.section_id || `SEC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let sectionTotal = 0;

    sec.questions.forEach((q, qIdx) => {
      const marks = Math.max(
        0,
        Number(q.marks ?? sec.default_marks_per_question ?? 1)
      );
      const neg = payload.has_negative_marking
        ? Math.max(0, Number(q.negative_marks ?? sec.default_negative_marks ?? 0))
        : 0;
      sectionTotal += marks;

      questions.push({
        question_id:
          q.question_id || `QST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        exam_id: examId,
        section_id: sectionId,
        question_number: q.question_number || qIdx + 1,
        question_type: q.question_type,
        question_text: q.question_text.trim(),
        options: Array.isArray(q.options)
          ? q.options.map((o) => o.trim()).filter(Boolean)
          : [],
        blooms_level: q.blooms_level,
        marks: Math.round(marks * 100) / 100,
        negative_marks: Math.round(neg * 100) / 100,
        answer_key: (q.answer_key || "").trim(),
        rubric: (q.rubric || "").trim(),
      });
    });

    sectionTotal = Math.round(sectionTotal * 100) / 100;
    grandTotal += sectionTotal;

    sections.push({
      section_id: sectionId,
      exam_id: examId,
      section_order: sec.section_order || sIdx + 1,
      section_title: sec.section_title.trim(),
      section_instructions: (sec.section_instructions || "").trim(),
      default_marks_per_question: Number(sec.default_marks_per_question || 1),
      default_negative_marks: payload.has_negative_marking
        ? Number(sec.default_negative_marks || 0)
        : 0,
      section_total_marks: sectionTotal,
    });
  });

  const exam: ExamRecord = {
    exam_id: examId,
    title: payload.title.trim(),
    subject_code: payload.subject_code.trim().toUpperCase(),
    scheduled_date: formatScheduledDate(
      payload.date,
      payload.startTime,
      payload.endTime
    ),
    duration_minutes: Math.max(1, Number(payload.duration_minutes || 60)),
    total_marks: Math.round(grandTotal * 100) / 100,
    has_negative_marking: Boolean(payload.has_negative_marking),
    negative_floor_mode: payload.negative_floor_mode || "floor_zero",
    grading_mode: "manual",
    grades_published: gradesPublished,
    created_by: createdBy,
  };

  return { exam, sections, questions };
}
