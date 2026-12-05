export type BloomsLevel =
  | "Remember"
  | "Understand"
  | "Apply"
  | "Analyze"
  | "Evaluate"
  | "Create";

export type QuestionType =
  | "MCQ"
  | "Short Answer"
  | "Long Answer"
  | "Fill in the Blanks"
  | "True/False";

export type GradingMode = "manual";

export type AssignmentStatus = "Pending" | "In-Progress" | "Submitted" | "Graded";

export type NegativeFloorMode = "allow_negative" | "floor_zero";

export interface TeacherRecord {
  teacher_id: string;
  name: string;
  email: string;
  password_hash: string;
  created_by: string;
  created_at: string;
}

export interface StudentRecord {
  student_id: string;
  name: string;
  roll_number: string;
  login_id: string;
  passcode: string;
  created_at: string;
}

export interface ExamRecord {
  exam_id: string;
  title: string;
  subject_code: string;
  scheduled_date: string; // "YYYY-MM-DD" or "YYYY-MM-DD (HH:mm-HH:mm)"
  duration_minutes: number;
  total_marks: number;
  has_negative_marking: boolean;
  negative_floor_mode: NegativeFloorMode;
  grading_mode: GradingMode;
  grades_published: boolean;
  created_by: string;
}

export interface SectionRecord {
  section_id: string;
  exam_id: string;
  section_order: number;
  section_title: string;
  section_instructions: string;
  default_marks_per_question: number;
  default_negative_marks: number;
  section_total_marks: number;
}

export interface QuestionRecord {
  question_id: string;
  exam_id: string;
  section_id: string;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  options: string[];
  blooms_level: BloomsLevel;
  marks: number;
  negative_marks: number;
  answer_key: string;
  rubric: string;
}

export interface ExamAssignmentRecord {
  assignment_id: string;
  exam_id: string;
  student_id: string;
  status: AssignmentStatus;
}

export interface QuestionScoreBreakdown {
  positive_marks: number;
  negative_deduction: number;
  net_score: number;
  max_marks: number;
  status: "correct" | "incorrect" | "partial" | "skipped" | "pending_review";
  feedback: string;
  source: "ai" | "teacher" | "auto";
}

export interface ReevaluationRoundRecord {
  round: 1 | 2;
  status: "pending" | "completed";
  requested_at: string;
  target_question_ids: string[];
  reason: string;
  baseline_scores: Record<string, QuestionScoreBreakdown>;
  baseline_final_score: number;
  reviewed_at?: string;
  teacher_note?: string;
  updated_final_score?: number;
}

export interface ReevaluationState {
  current_round: 0 | 1 | 2;
  round1?: ReevaluationRoundRecord;
  round1_accepted?: boolean;
  round2?: ReevaluationRoundRecord;
  disqualified?: boolean;
  disqualification_reason?: string;
  disqualified_at?: string;
}

export interface SubmissionRecord {
  submission_id: string;
  exam_id: string;
  student_id: string;
  answers: Record<string, string>;
  ai_scores: Record<string, QuestionScoreBreakdown>;
  teacher_scores: Record<string, QuestionScoreBreakdown>;
  negative_deductions: Record<string, number>;
  final_score: number;
  feedback: Record<string, string>;
  reevaluation?: ReevaluationState;
  violation_count: number;
  submitted_at: string;
}

export interface SessionUser {
  id: string;
  role: "teacher" | "student";
  name: string;
  identifier: string; // email for teacher, login_id for student
  roll_number?: string;
}

export interface ParsedExamSchedule {
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
}
