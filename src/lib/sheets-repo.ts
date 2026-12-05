import {
  appendTabRows,
  batchGetTabs,
  batchUpdateRanges,
  getTabRows,
  replaceTabRows,
} from "@/lib/sheets-client";
import {
  parseGradingModeAndPublished,
  parseNegativeMarking,
  safeJsonParse,
  serializeGradingModeAndPublished,
  serializeNegativeMarking,
  SHEET_TABS,
} from "@/lib/sheets-schema";
import type {
  AssignmentStatus,
  BloomsLevel,
  ExamAssignmentRecord,
  ExamRecord,
  GradingMode,
  QuestionRecord,
  QuestionScoreBreakdown,
  QuestionType,
  ReevaluationState,
  SectionRecord,
  StudentRecord,
  SubmissionRecord,
  TeacherRecord,
} from "@/types/portal";

// ---------------------- Row Mappers ----------------------

export function parseTeacherRow(row: string[]): TeacherRecord | null {
  if (!row[0]) return null;
  return {
    teacher_id: row[0] || "",
    name: row[1] || "",
    email: (row[2] || "").trim().toLowerCase(),
    password_hash: row[3] || "",
    created_by: row[4] || "",
    created_at: row[5] || "",
  };
}

export function serializeTeacherRow(t: TeacherRecord): string[] {
  return [
    t.teacher_id,
    t.name,
    t.email.trim().toLowerCase(),
    t.password_hash,
    t.created_by,
    t.created_at,
  ];
}

export function parseStudentRow(row: string[]): StudentRecord | null {
  if (!row[0]) return null;
  return {
    student_id: row[0] || "",
    name: row[1] || "",
    roll_number: row[2] || "",
    login_id: (row[3] || "").trim(),
    passcode: (row[4] || "").trim(),
    created_at: row[5] || "",
  };
}

export function serializeStudentRow(s: StudentRecord): string[] {
  return [
    s.student_id,
    s.name,
    s.roll_number,
    s.login_id.trim(),
    s.passcode.trim(),
    s.created_at,
  ];
}

export function parseExamRow(row: string[]): ExamRecord | null {
  if (!row[0]) return null;
  const neg = parseNegativeMarking(row[6] || "FALSE");
  const { grading_mode, grades_published } = parseGradingModeAndPublished(
    row[7] || "manual"
  );

  return {
    exam_id: row[0] || "",
    title: row[1] || "",
    subject_code: row[2] || "",
    scheduled_date: row[3] || "",
    duration_minutes: Number(row[4] || 60),
    total_marks: Number(row[5] || 0),
    has_negative_marking: neg.enabled,
    negative_floor_mode: neg.floorMode,
    grading_mode,
    grades_published,
    created_by: row[8] || "",
  };
}

export function serializeExamRow(e: ExamRecord): string[] {
  return [
    e.exam_id,
    e.title,
    e.subject_code,
    e.scheduled_date,
    String(e.duration_minutes),
    String(e.total_marks),
    serializeNegativeMarking(e.has_negative_marking, e.negative_floor_mode),
    serializeGradingModeAndPublished(e.grading_mode, e.grades_published),
    e.created_by,
  ];
}

export function parseSectionRow(row: string[]): SectionRecord | null {
  if (!row[0]) return null;
  return {
    section_id: row[0] || "",
    exam_id: row[1] || "",
    section_order: Number(row[2] || 1),
    section_title: row[3] || "",
    section_instructions: row[4] || "",
    default_marks_per_question: Number(row[5] || 1),
    default_negative_marks: Number(row[6] || 0),
    section_total_marks: Number(row[7] || 0),
  };
}

export function serializeSectionRow(s: SectionRecord): string[] {
  return [
    s.section_id,
    s.exam_id,
    String(s.section_order),
    s.section_title,
    s.section_instructions,
    String(s.default_marks_per_question),
    String(s.default_negative_marks),
    String(s.section_total_marks),
  ];
}

export function parseQuestionRow(row: string[]): QuestionRecord | null {
  if (!row[0]) return null;
  return {
    question_id: row[0] || "",
    exam_id: row[1] || "",
    section_id: row[2] || "",
    question_number: Number(row[3] || 1),
    question_type: (row[4] || "MCQ") as QuestionType,
    question_text: row[5] || "",
    options: safeJsonParse<string[]>(row[6], []),
    blooms_level: (row[7] || "Remember") as BloomsLevel,
    marks: Number(row[8] || 1),
    negative_marks: Number(row[9] || 0),
    answer_key: row[10] || "",
    rubric: row[11] || "",
  };
}

export function serializeQuestionRow(q: QuestionRecord): string[] {
  return [
    q.question_id,
    q.exam_id,
    q.section_id,
    String(q.question_number),
    q.question_type,
    q.question_text,
    JSON.stringify(q.options || []),
    q.blooms_level,
    String(q.marks),
    String(q.negative_marks),
    q.answer_key,
    q.rubric,
  ];
}

export function parseAssignmentRow(row: string[]): ExamAssignmentRecord | null {
  if (!row[0]) return null;
  return {
    assignment_id: row[0] || "",
    exam_id: row[1] || "",
    student_id: row[2] || "",
    status: (row[3] || "Pending") as AssignmentStatus,
  };
}

export function serializeAssignmentRow(a: ExamAssignmentRecord): string[] {
  return [a.assignment_id, a.exam_id, a.student_id, a.status];
}

export function parseSubmissionRow(row: string[]): SubmissionRecord | null {
  if (!row[0]) return null;
  const rawFeedbackObj = safeJsonParse<Record<string, unknown>>(row[8], {});
  let reevaluation: ReevaluationState | undefined;
  const feedback: Record<string, string> = {};

  for (const [k, v] of Object.entries(rawFeedbackObj)) {
    if (k === "__reeval" && v && typeof v === "object") {
      reevaluation = v as ReevaluationState;
    } else if (typeof v === "string") {
      feedback[k] = v;
    }
  }

  return {
    submission_id: row[0] || "",
    exam_id: row[1] || "",
    student_id: row[2] || "",
    answers: safeJsonParse<Record<string, string>>(row[3], {}),
    ai_scores: safeJsonParse<Record<string, QuestionScoreBreakdown>>(row[4], {}),
    teacher_scores: safeJsonParse<Record<string, QuestionScoreBreakdown>>(row[5], {}),
    negative_deductions: safeJsonParse<Record<string, number>>(row[6], {}),
    final_score: Number(row[7] || 0),
    feedback,
    reevaluation,
    violation_count: Number(row[9] || 0),
    submitted_at: row[10] || "",
  };
}

export function serializeSubmissionRow(s: SubmissionRecord): string[] {
  const feedbackPayload: Record<string, unknown> = { ...(s.feedback || {}) };
  if (s.reevaluation) {
    feedbackPayload.__reeval = s.reevaluation;
  }

  return [
    s.submission_id,
    s.exam_id,
    s.student_id,
    JSON.stringify(s.answers || {}),
    JSON.stringify(s.ai_scores || {}),
    JSON.stringify(s.teacher_scores || {}),
    JSON.stringify(s.negative_deductions || {}),
    String(s.final_score),
    JSON.stringify(feedbackPayload),
    String(s.violation_count),
    s.submitted_at,
  ];
}

function skipHeader<T>(rows: string[][], parser: (row: string[]) => T | null): T[] {
  if (rows.length <= 1) return [];
  return rows
    .slice(1)
    .map(parser)
    .filter((item): item is T => item !== null);
}

// ---------------------- Teachers ----------------------

export async function listTeachers(forceRefresh = false): Promise<TeacherRecord[]> {
  const rows = await getTabRows(SHEET_TABS.TEACHERS, forceRefresh);
  return skipHeader(rows, parseTeacherRow);
}

export async function createTeacher(teacher: TeacherRecord): Promise<void> {
  await appendTabRows(SHEET_TABS.TEACHERS, [serializeTeacherRow(teacher)]);
}

// ---------------------- Students ----------------------

export async function listStudents(forceRefresh = false): Promise<StudentRecord[]> {
  const rows = await getTabRows(SHEET_TABS.STUDENTS, forceRefresh);
  return skipHeader(rows, parseStudentRow);
}

export async function createStudentsBatch(students: StudentRecord[]): Promise<void> {
  if (students.length === 0) return;
  await appendTabRows(
    SHEET_TABS.STUDENTS,
    students.map(serializeStudentRow)
  );
}

export async function updateStudentPasscode(
  studentId: string,
  newPasscode: string
): Promise<StudentRecord | null> {
  const rows = await getTabRows(SHEET_TABS.STUDENTS, true);
  const rowIndex = rows.findIndex(
    (r, idx) => idx > 0 && r[0] === studentId
  );
  if (rowIndex <= 0) return null;

  const sheetRowNumber = rowIndex + 1;
  const cleanPasscode = newPasscode.trim();
  await batchUpdateRanges(
    [
      {
        range: `${SHEET_TABS.STUDENTS}!E${sheetRowNumber}`,
        values: [[cleanPasscode]],
      },
    ],
    [SHEET_TABS.STUDENTS]
  );

  const parsed = parseStudentRow(rows[rowIndex]);
  return parsed ? { ...parsed, passcode: cleanPasscode } : null;
}

// ---------------------- Exams, Sections, Questions ----------------------

export async function listExams(forceRefresh = false): Promise<ExamRecord[]> {
  const rows = await getTabRows(SHEET_TABS.EXAMS, forceRefresh);
  return skipHeader(rows, parseExamRow);
}

export async function updateExamPublishedState(
  examId: string,
  published: boolean
): Promise<ExamRecord | null> {
  const rows = await getTabRows(SHEET_TABS.EXAMS, true);
  const rowIndex = rows.findIndex((r, idx) => idx > 0 && r[0] === examId);
  if (rowIndex <= 0) return null;

  const parsed = parseExamRow(rows[rowIndex]);
  if (!parsed) return null;

  const sheetRowNumber = rowIndex + 1;
  const serializedMode = serializeGradingModeAndPublished(
    parsed.grading_mode,
    published
  );
  await batchUpdateRanges(
    [
      {
        range: `${SHEET_TABS.EXAMS}!H${sheetRowNumber}`,
        values: [[serializedMode]],
      },
    ],
    [SHEET_TABS.EXAMS]
  );

  return { ...parsed, grades_published: published };
}

export async function getExamBundle(
  examId: string,
  forceRefresh = false
): Promise<{
  exam: ExamRecord | null;
  sections: SectionRecord[];
  questions: QuestionRecord[];
}> {
  const data = await batchGetTabs(
    [SHEET_TABS.EXAMS, SHEET_TABS.SECTIONS, SHEET_TABS.QUESTIONS],
    forceRefresh
  );
  const exams = skipHeader(data[SHEET_TABS.EXAMS], parseExamRow);
  const exam = exams.find((e) => e.exam_id === examId) || null;
  const sections = skipHeader(data[SHEET_TABS.SECTIONS], parseSectionRow)
    .filter((s) => s.exam_id === examId)
    .sort((a, b) => a.section_order - b.section_order);
  const questions = skipHeader(data[SHEET_TABS.QUESTIONS], parseQuestionRow)
    .filter((q) => q.exam_id === examId)
    .sort((a, b) => a.question_number - b.question_number);

  return { exam, sections, questions };
}

export async function saveFullExam(params: {
  exam: ExamRecord;
  sections: SectionRecord[];
  questions: QuestionRecord[];
  isNew: boolean;
}): Promise<void> {
  const { exam, sections, questions, isNew } = params;

  if (isNew) {
    await Promise.all([
      appendTabRows(SHEET_TABS.EXAMS, [serializeExamRow(exam)]),
      appendTabRows(SHEET_TABS.SECTIONS, sections.map(serializeSectionRow)),
      appendTabRows(SHEET_TABS.QUESTIONS, questions.map(serializeQuestionRow)),
    ]);
    return;
  }

  // Update existing exam: batch-fetch all 3 tabs, replace matching exam_id rows cleanly
  const data = await batchGetTabs(
    [SHEET_TABS.EXAMS, SHEET_TABS.SECTIONS, SHEET_TABS.QUESTIONS],
    true
  );

  const otherExams = skipHeader(data[SHEET_TABS.EXAMS], parseExamRow).filter(
    (e) => e.exam_id !== exam.exam_id
  );
  const otherSections = skipHeader(
    data[SHEET_TABS.SECTIONS],
    parseSectionRow
  ).filter((s) => s.exam_id !== exam.exam_id);
  const otherQuestions = skipHeader(
    data[SHEET_TABS.QUESTIONS],
    parseQuestionRow
  ).filter((q) => q.exam_id !== exam.exam_id);

  await Promise.all([
    replaceTabRows(
      SHEET_TABS.EXAMS,
      [...otherExams, exam].map(serializeExamRow)
    ),
    replaceTabRows(
      SHEET_TABS.SECTIONS,
      [...otherSections, ...sections].map(serializeSectionRow)
    ),
    replaceTabRows(
      SHEET_TABS.QUESTIONS,
      [...otherQuestions, ...questions].map(serializeQuestionRow)
    ),
  ]);
}

export async function deleteExamCascade(examId: string): Promise<void> {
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

  await Promise.all([
    replaceTabRows(
      SHEET_TABS.EXAMS,
      skipHeader(data[SHEET_TABS.EXAMS], parseExamRow)
        .filter((e) => e.exam_id !== examId)
        .map(serializeExamRow)
    ),
    replaceTabRows(
      SHEET_TABS.SECTIONS,
      skipHeader(data[SHEET_TABS.SECTIONS], parseSectionRow)
        .filter((s) => s.exam_id !== examId)
        .map(serializeSectionRow)
    ),
    replaceTabRows(
      SHEET_TABS.QUESTIONS,
      skipHeader(data[SHEET_TABS.QUESTIONS], parseQuestionRow)
        .filter((q) => q.exam_id !== examId)
        .map(serializeQuestionRow)
    ),
    replaceTabRows(
      SHEET_TABS.EXAM_ASSIGNMENTS,
      skipHeader(data[SHEET_TABS.EXAM_ASSIGNMENTS], parseAssignmentRow)
        .filter((a) => a.exam_id !== examId)
        .map(serializeAssignmentRow)
    ),
    replaceTabRows(
      SHEET_TABS.SUBMISSIONS,
      skipHeader(data[SHEET_TABS.SUBMISSIONS], parseSubmissionRow)
        .filter((s) => s.exam_id !== examId)
        .map(serializeSubmissionRow)
    ),
  ]);
}

// ---------------------- Assignments ----------------------

export async function listAssignments(
  forceRefresh = false
): Promise<ExamAssignmentRecord[]> {
  const rows = await getTabRows(SHEET_TABS.EXAM_ASSIGNMENTS, forceRefresh);
  return skipHeader(rows, parseAssignmentRow);
}

export async function upsertExamAssignments(
  examId: string,
  studentIds: string[]
): Promise<ExamAssignmentRecord[]> {
  const existingRows = await getTabRows(SHEET_TABS.EXAM_ASSIGNMENTS, true);
  const existing = skipHeader(existingRows, parseAssignmentRow);
  const existingMap = new Map(
    existing
      .filter((a) => a.exam_id === examId)
      .map((a) => [a.student_id, a])
  );

  const toAppend: ExamAssignmentRecord[] = [];
  for (const studentId of studentIds) {
    if (!existingMap.has(studentId)) {
      const record: ExamAssignmentRecord = {
        assignment_id: `ASG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        exam_id: examId,
        student_id: studentId,
        status: "Pending",
      };
      toAppend.push(record);
    }
  }

  if (toAppend.length > 0) {
    await appendTabRows(
      SHEET_TABS.EXAM_ASSIGNMENTS,
      toAppend.map(serializeAssignmentRow)
    );
  }

  return toAppend;
}

export async function replaceExamAssignments(
  examId: string,
  studentIds: string[]
): Promise<void> {
  const existingRows = await getTabRows(SHEET_TABS.EXAM_ASSIGNMENTS, true);
  const existing = skipHeader(existingRows, parseAssignmentRow);
  const otherExamAssignments = existing.filter((a) => a.exam_id !== examId);
  const currentMap = new Map(
    existing
      .filter((a) => a.exam_id === examId)
      .map((a) => [a.student_id, a])
  );

  const updatedForExam: ExamAssignmentRecord[] = Array.from(new Set(studentIds)).map(
    (studentId) => {
      const prev = currentMap.get(studentId);
      if (prev) return prev;
      return {
        assignment_id: `ASG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        exam_id: examId,
        student_id: studentId,
        status: "Pending",
      };
    }
  );

  await replaceTabRows(
    SHEET_TABS.EXAM_ASSIGNMENTS,
    [...otherExamAssignments, ...updatedForExam].map(serializeAssignmentRow)
  );
}

export async function updateAssignmentStatus(
  examId: string,
  studentId: string,
  status: AssignmentStatus
): Promise<void> {
  const rows = await getTabRows(SHEET_TABS.EXAM_ASSIGNMENTS, true);
  const rowIndex = rows.findIndex(
    (r, idx) => idx > 0 && r[1] === examId && r[2] === studentId
  );

  if (rowIndex > 0) {
    const sheetRowNumber = rowIndex + 1; // 1-indexed in Sheets
    await batchUpdateRanges(
      [
        {
          range: `${SHEET_TABS.EXAM_ASSIGNMENTS}!D${sheetRowNumber}`,
          values: [[status]],
        },
      ],
      [SHEET_TABS.EXAM_ASSIGNMENTS]
    );
  }
}

// ---------------------- Submissions ----------------------

export async function listSubmissions(
  forceRefresh = false
): Promise<SubmissionRecord[]> {
  const rows = await getTabRows(SHEET_TABS.SUBMISSIONS, forceRefresh);
  return skipHeader(rows, parseSubmissionRow);
}

export async function saveOrUpdateSubmission(
  submission: SubmissionRecord,
  newAssignmentStatus?: AssignmentStatus
): Promise<void> {
  const data = await batchGetTabs(
    [SHEET_TABS.SUBMISSIONS, SHEET_TABS.EXAM_ASSIGNMENTS],
    true
  );

  const subRows = data[SHEET_TABS.SUBMISSIONS];
  const existingSubIdx = subRows.findIndex(
    (r, idx) =>
      idx > 0 &&
      (r[0] === submission.submission_id ||
        (r[1] === submission.exam_id && r[2] === submission.student_id))
  );

  const updates: Array<{ range: string; values: string[][] }> = [];
  const tabsToInvalidate: (typeof SHEET_TABS)[keyof typeof SHEET_TABS][] = [];

  if (existingSubIdx > 0) {
    const sheetRow = existingSubIdx + 1;
    updates.push({
      range: `${SHEET_TABS.SUBMISSIONS}!A${sheetRow}:K${sheetRow}`,
      values: [serializeSubmissionRow(submission)],
    });
    tabsToInvalidate.push(SHEET_TABS.SUBMISSIONS);
  } else {
    await appendTabRows(SHEET_TABS.SUBMISSIONS, [
      serializeSubmissionRow(submission),
    ]);
  }

  if (newAssignmentStatus) {
    const asgRows = data[SHEET_TABS.EXAM_ASSIGNMENTS];
    const asgIdx = asgRows.findIndex(
      (r, idx) =>
        idx > 0 &&
        r[1] === submission.exam_id &&
        r[2] === submission.student_id
    );
    if (asgIdx > 0) {
      const sheetRow = asgIdx + 1;
      updates.push({
        range: `${SHEET_TABS.EXAM_ASSIGNMENTS}!D${sheetRow}`,
        values: [[newAssignmentStatus]],
      });
      tabsToInvalidate.push(SHEET_TABS.EXAM_ASSIGNMENTS);
    }
  }

  if (updates.length > 0) {
    await batchUpdateRanges(updates, tabsToInvalidate);
  }
}
