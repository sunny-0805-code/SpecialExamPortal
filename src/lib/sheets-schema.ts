import type { ParsedExamSchedule, NegativeFloorMode } from "@/types/portal";

export const SHEET_TABS = {
  TEACHERS: "Teachers",
  STUDENTS: "Students",
  EXAMS: "Exams",
  SECTIONS: "Sections",
  QUESTIONS: "Questions",
  EXAM_ASSIGNMENTS: "ExamAssignments",
  SUBMISSIONS: "Submissions",
} as const;

export type SheetTabName = (typeof SHEET_TABS)[keyof typeof SHEET_TABS];

export const SHEET_HEADERS: Record<SheetTabName, readonly string[]> = {
  [SHEET_TABS.TEACHERS]: [
    "teacher_id",
    "name",
    "email",
    "password_hash",
    "created_by",
    "created_at",
  ],
  [SHEET_TABS.STUDENTS]: [
    "student_id",
    "name",
    "roll_number",
    "login_id",
    "passcode",
    "created_at",
  ],
  [SHEET_TABS.EXAMS]: [
    "exam_id",
    "title",
    "subject_code",
    "scheduled_date",
    "duration_minutes",
    "total_marks",
    "has_negative_marking",
    "grading_mode",
    "created_by",
  ],
  [SHEET_TABS.SECTIONS]: [
    "section_id",
    "exam_id",
    "section_order",
    "section_title",
    "section_instructions",
    "default_marks_per_question",
    "default_negative_marks",
    "section_total_marks",
  ],
  [SHEET_TABS.QUESTIONS]: [
    "question_id",
    "exam_id",
    "section_id",
    "question_number",
    "question_type",
    "question_text",
    "options_json",
    "blooms_level",
    "marks",
    "negative_marks",
    "answer_key",
    "rubric",
  ],
  [SHEET_TABS.EXAM_ASSIGNMENTS]: [
    "assignment_id",
    "exam_id",
    "student_id",
    "status",
  ],
  [SHEET_TABS.SUBMISSIONS]: [
    "submission_id",
    "exam_id",
    "student_id",
    "answers_json",
    "ai_scores_json",
    "teacher_scores_json",
    "negative_deductions_json",
    "final_score",
    "feedback_json",
    "violation_count",
    "submitted_at",
  ],
};

export const ALL_TAB_NAMES: SheetTabName[] = [
  SHEET_TABS.TEACHERS,
  SHEET_TABS.STUDENTS,
  SHEET_TABS.EXAMS,
  SHEET_TABS.SECTIONS,
  SHEET_TABS.QUESTIONS,
  SHEET_TABS.EXAM_ASSIGNMENTS,
  SHEET_TABS.SUBMISSIONS,
];

export function formatScheduledDate(
  date: string,
  startTime?: string,
  endTime?: string
): string {
  const cleanDate = date.trim().slice(0, 10);
  if (startTime && endTime) {
    return `${cleanDate} (${startTime.trim()}-${endTime.trim()})`;
  }
  if (startTime) {
    return `${cleanDate} (${startTime.trim()})`;
  }
  return cleanDate;
}

export function parseScheduledDate(raw: string): ParsedExamSchedule {
  const trimmed = (raw || "").trim();
  const match = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})(?:\s*\((\d{2}:\d{2})(?:-(\d{2}:\d{2}))?\))?$/
  );
  if (match) {
    return {
      date: match[1],
      startTime: match[2],
      endTime: match[3],
    };
  }
  return { date: trimmed.slice(0, 10) };
}

export function serializeNegativeMarking(
  enabled: boolean,
  floorMode: NegativeFloorMode
): string {
  if (!enabled) return "FALSE";
  return floorMode === "floor_zero" ? "TRUE_FLOOR_0" : "TRUE";
}

export function parseNegativeMarking(raw: string): {
  enabled: boolean;
  floorMode: NegativeFloorMode;
} {
  const normalized = (raw || "").trim().toUpperCase();
  if (normalized === "TRUE_FLOOR_0" || normalized === "FLOOR_0") {
    return { enabled: true, floorMode: "floor_zero" };
  }
  if (normalized === "TRUE" || normalized === "YES" || normalized === "1") {
    return { enabled: true, floorMode: "allow_negative" };
  }
  return { enabled: false, floorMode: "floor_zero" };
}

export function serializeGradingModeAndPublished(
  mode: "manual",
  published: boolean
): string {
  return published ? `${mode}_published` : mode;
}

export function parseGradingModeAndPublished(raw: string): {
  grading_mode: "manual";
  grades_published: boolean;
} {
  const normalized = (raw || "").trim().toLowerCase();
  return {
    grading_mode: "manual",
    grades_published: normalized.includes("published"),
  };
}

export function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
