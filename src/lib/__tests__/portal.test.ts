import { describe, expect, it } from "vitest";
import {
  ALL_TAB_NAMES,
  formatScheduledDate,
  parseGradingModeAndPublished,
  parseNegativeMarking,
  parseScheduledDate,
  serializeGradingModeAndPublished,
  serializeNegativeMarking,
  SHEET_HEADERS,
} from "@/lib/sheets-schema";
import {
  parseAssignmentRow,
  parseExamRow,
  parseQuestionRow,
  parseSectionRow,
  parseStudentRow,
  parseSubmissionRow,
  parseTeacherRow,
  serializeAssignmentRow,
  serializeExamRow,
  serializeQuestionRow,
  serializeSectionRow,
  serializeStudentRow,
  serializeSubmissionRow,
  serializeTeacherRow,
} from "@/lib/sheets-repo";
import {
  generateSecurePasscode,
  generateUniqueLoginId,
  parseStudentsCsv,
  studentsToCsv,
} from "@/lib/credentials";
import {
  buildInitialScoreMap,
  computeFinalExamScore,
  gradeObjectiveQuestion,
  isExamPurelyObjective,
  validateNoDecreaseReevaluation,
} from "@/lib/grading-engine";
import { normalizeExamBundle } from "@/lib/exam-normalizer";
import {
  parseBulkQuestionsCsv,
  SAMPLE_BULK_QUESTIONS_CSV,
} from "@/lib/bulk-questions";
import {
  hashPassword,
  signSessionToken,
  verifyPasscodeConstantTime,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import type { ExamRecord, QuestionRecord } from "@/types/portal";

describe("Google Sheets Schema & Row Round-Trips", () => {
  it("defines exact headers for all 7 required tabs", () => {
    expect(ALL_TAB_NAMES).toEqual([
      "Teachers",
      "Students",
      "Exams",
      "Sections",
      "Questions",
      "ExamAssignments",
      "Submissions",
    ]);
    expect(SHEET_HEADERS.Teachers).toEqual([
      "teacher_id",
      "name",
      "email",
      "password_hash",
      "created_by",
      "created_at",
    ]);
    expect(SHEET_HEADERS.Students).toEqual([
      "student_id",
      "name",
      "roll_number",
      "login_id",
      "passcode",
      "created_at",
    ]);
    expect(SHEET_HEADERS.Exams).toEqual([
      "exam_id",
      "title",
      "subject_code",
      "scheduled_date",
      "duration_minutes",
      "total_marks",
      "has_negative_marking",
      "grading_mode",
      "created_by",
    ]);
    expect(SHEET_HEADERS.Sections).toEqual([
      "section_id",
      "exam_id",
      "section_order",
      "section_title",
      "section_instructions",
      "default_marks_per_question",
      "default_negative_marks",
      "section_total_marks",
    ]);
    expect(SHEET_HEADERS.Questions).toEqual([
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
    ]);
    expect(SHEET_HEADERS.ExamAssignments).toEqual([
      "assignment_id",
      "exam_id",
      "student_id",
      "status",
    ]);
    expect(SHEET_HEADERS.Submissions).toEqual([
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
    ]);
  });

  it("round-trips schedule and negative marking encoding cleanly", () => {
    const formatted = formatScheduledDate("2026-12-05", "09:30", "11:30");
    expect(formatted).toBe("2026-12-05 (09:30-11:30)");
    expect(parseScheduledDate(formatted)).toEqual({
      date: "2026-12-05",
      startTime: "09:30",
      endTime: "11:30",
    });

    expect(parseNegativeMarking(serializeNegativeMarking(true, "floor_zero"))).toEqual({
      enabled: true,
      floorMode: "floor_zero",
    });
    expect(parseNegativeMarking(serializeNegativeMarking(true, "allow_negative"))).toEqual({
      enabled: true,
      floorMode: "allow_negative",
    });
  });

  it("round-trips all 7 entity row serializers and parsers", () => {
    const t = {
      teacher_id: "TCH-1",
      name: "Dr. Rao",
      email: "rao@uni.edu",
      password_hash: "hash",
      created_by: "SYSTEM",
      created_at: "2026-12-05T00:00:00Z",
    };
    expect(parseTeacherRow(serializeTeacherRow(t))).toEqual(t);

    const s = {
      student_id: "STD-1",
      name: "Asha",
      roll_number: "CS01",
      login_id: "STU-CS01",
      passcode: "AB12CD34",
      created_at: "2026-12-05T00:00:00Z",
    };
    expect(parseStudentRow(serializeStudentRow(s))).toEqual(s);

    const e: ExamRecord = {
      exam_id: "EXM-1",
      title: "Algorithms",
      subject_code: "CS301",
      scheduled_date: "2026-12-05 (09:00-11:00)",
      duration_minutes: 120,
      total_marks: 50,
      has_negative_marking: true,
      negative_floor_mode: "allow_negative",
      grading_mode: "manual",
      grades_published: true,
      created_by: "rao@uni.edu",
    };
    expect(parseExamRow(serializeExamRow(e))).toEqual(e);
    expect(
      parseGradingModeAndPublished(
        serializeGradingModeAndPublished("manual", false)
      )
    ).toEqual({ grading_mode: "manual", grades_published: false });
    expect(
      parseGradingModeAndPublished(
        serializeGradingModeAndPublished("manual", true)
      )
    ).toEqual({ grading_mode: "manual", grades_published: true });

    const sec = {
      section_id: "SEC-1",
      exam_id: "EXM-1",
      section_order: 1,
      section_title: "Section A",
      section_instructions: "Attempt all",
      default_marks_per_question: 2,
      default_negative_marks: 0.5,
      section_total_marks: 20,
    };
    expect(parseSectionRow(serializeSectionRow(sec))).toEqual(sec);

    const q: QuestionRecord = {
      question_id: "QST-1",
      exam_id: "EXM-1",
      section_id: "SEC-1",
      question_number: 1,
      question_type: "MCQ",
      question_text: "2+2?",
      options: ["3", "4", "5"],
      blooms_level: "Remember",
      marks: 2,
      negative_marks: 0.5,
      answer_key: "4",
      rubric: "",
    };
    expect(parseQuestionRow(serializeQuestionRow(q))).toEqual(q);

    const asg = {
      assignment_id: "ASG-1",
      exam_id: "EXM-1",
      student_id: "STD-1",
      status: "Pending" as const,
    };
    expect(parseAssignmentRow(serializeAssignmentRow(asg))).toEqual(asg);

    const sub = {
      submission_id: "SUB-1",
      exam_id: "EXM-1",
      student_id: "STD-1",
      answers: { "QST-1": "4" },
      ai_scores: {},
      teacher_scores: {},
      negative_deductions: { "QST-1": 0 },
      final_score: 2,
      feedback: { "QST-1": "Correct" },
      violation_count: 1,
      submitted_at: "2026-12-05T10:00:00Z",
    };
    expect(parseSubmissionRow(serializeSubmissionRow(sub))).toEqual(sub);
  });
});

describe("Student Credential Generator & CSV Utilities", () => {
  it("generates unique login IDs and secure passcodes", () => {
    const existing = new Set<string>(["STU-CS101"]);
    const id1 = generateUniqueLoginId("CS101", "Aarav", existing);
    expect(id1).not.toBe("STU-CS101");
    expect(id1.startsWith("STU-CS101-")).toBe(true);

    const pass = generateSecurePasscode(8);
    expect(pass).toHaveLength(8);
    expect(/^[A-Z2-9]+$/.test(pass)).toBe(true);
  });

  it("parses headered and quoted CSVs and exports RFC-4180 CSV", () => {
    const csv = `name,roll_number\n"Nair, Priya",CS201\nRohan,CS202`;
    expect(parseStudentsCsv(csv)).toEqual([
      { name: "Nair, Priya", roll_number: "CS201" },
      { name: "Rohan", roll_number: "CS202" },
    ]);

    const exported = studentsToCsv([
      {
        student_id: "STD-1",
        name: "Nair, Priya",
        roll_number: "CS201",
        login_id: "STU-CS201",
        passcode: "ABCD2345",
        created_at: "2026-12-05",
      },
    ]);
    expect(exported).toContain('"Nair, Priya"');
    expect(exported).toContain("STU-CS201");
  });
});

describe("Grading & Negative Marking Engine", () => {
  const examFloorZero: ExamRecord = {
    exam_id: "EXM-1",
    title: "Test",
    subject_code: "T1",
    scheduled_date: "2026-12-05",
    duration_minutes: 30,
    total_marks: 5,
    has_negative_marking: true,
    negative_floor_mode: "floor_zero",
    grading_mode: "manual",
    grades_published: false,
    created_by: "teacher@uni.edu",
  };

  const questions: QuestionRecord[] = [
    {
      question_id: "Q1",
      exam_id: "EXM-1",
      section_id: "S1",
      question_number: 1,
      question_type: "MCQ",
      question_text: "Capital of France?",
      options: ["London", "Paris", "Berlin"],
      blooms_level: "Remember",
      marks: 2,
      negative_marks: 0.5,
      answer_key: "Paris",
      rubric: "",
    },
    {
      question_id: "Q2",
      exam_id: "EXM-1",
      section_id: "S1",
      question_number: 2,
      question_type: "True/False",
      question_text: "Earth is flat.",
      options: ["True", "False"],
      blooms_level: "Remember",
      marks: 1,
      negative_marks: 0.25,
      answer_key: "False",
      rubric: "",
    },
    {
      question_id: "Q3",
      exam_id: "EXM-1",
      section_id: "S1",
      question_number: 3,
      question_type: "Fill in the Blanks",
      question_text: "Merge sort worst case complexity is ___.",
      options: [],
      blooms_level: "Understand",
      marks: 2,
      negative_marks: 1,
      answer_key: "O(n log n)|n log n",
      rubric: "",
    },
  ];

  it("awards positive marks for right, 0 for skipped, and negative for wrong", () => {
    const r1 = gradeObjectiveQuestion(questions[0], "Paris", true);
    expect(r1.net_score).toBe(2);
    expect(r1.status).toBe("correct");

    const r2Skipped = gradeObjectiveQuestion(questions[1], "", true);
    expect(r2Skipped.net_score).toBe(0);
    expect(r2Skipped.negative_deduction).toBe(0);
    expect(r2Skipped.status).toBe("skipped");

    const r3Wrong = gradeObjectiveQuestion(questions[2], "O(n^2)", true);
    expect(r3Wrong.net_score).toBe(-1);
    expect(r3Wrong.negative_deduction).toBe(1);
    expect(r3Wrong.status).toBe("incorrect");

    const r3AltKey = gradeObjectiveQuestion(questions[2], " n  log  n ", true);
    expect(r3AltKey.net_score).toBe(2);
  });

  it("respects floor_zero vs allow_negative in final total computation", () => {
    const scores = buildInitialScoreMap(examFloorZero, questions, {
      Q1: "London", // -0.5
      Q2: "True", // -0.25
      Q3: "O(n)", // -1
    });

    const floored = computeFinalExamScore(examFloorZero, questions, scores);
    expect(floored.rawTotal).toBe(-1.75);
    expect(floored.finalScore).toBe(0);
    expect(floored.totalNegativeDeductions).toBe(1.75);

    const allowNegExam: ExamRecord = {
      ...examFloorZero,
      negative_floor_mode: "allow_negative",
    };
    const unfloored = computeFinalExamScore(allowNegExam, questions, scores);
    expect(unfloored.finalScore).toBe(-1.75);
  });

  it("calculates section totals and grand total automatically in normalizeExamBundle", () => {
    const bundle = normalizeExamBundle("EXM-TEST", "t@uni.edu", {
      title: "Midterm",
      subject_code: "cs202",
      date: "2026-12-05",
      duration_minutes: 60,
      has_negative_marking: true,
      grading_mode: "manual",
      sections: [
        {
          section_order: 1,
          section_title: "Sec A",
          section_instructions: "All",
          default_marks_per_question: 2,
          default_negative_marks: 0.5,
          questions: [
            {
              question_number: 1,
              question_type: "MCQ",
              question_text: "Q1",
              options: ["A", "B"],
              blooms_level: "Apply",
              marks: 2,
              negative_marks: 0.5,
              answer_key: "A",
              rubric: "",
            },
            {
              question_number: 2,
              question_type: "Short Answer",
              question_text: "Q2",
              blooms_level: "Analyze",
              marks: 5,
              negative_marks: 0,
              answer_key: "Key",
              rubric: "Rubric",
            },
          ],
        },
      ],
    });

    expect(bundle.exam.subject_code).toBe("CS202");
    expect(bundle.sections[0].section_total_marks).toBe(7);
    expect(bundle.exam.total_marks).toBe(7);
  });
});

describe("Auth & Session Security", () => {
  it("hashes and verifies teacher passwords, student passcodes, and JWTs", async () => {
    const hash = await hashPassword("FacultyPass123!");
    expect(await verifyPassword("FacultyPass123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPass", hash)).toBe(false);

    expect(verifyPasscodeConstantTime("AB12CD34", "AB12CD34")).toBe(true);
    expect(verifyPasscodeConstantTime("AB12CD35", "AB12CD34")).toBe(false);

    const token = await signSessionToken({
      id: "TCH-1",
      role: "teacher",
      name: "Dr. Rao",
      identifier: "rao@uni.edu",
    });
    const decoded = await verifySessionToken(token);
    expect(decoded).toMatchObject({
      id: "TCH-1",
      role: "teacher",
      name: "Dr. Rao",
      identifier: "rao@uni.edu",
    });
  });
});

describe("Bulk Question Importer", () => {
  it("parses headered CSV with options, Bloom's level, marks, and rubrics", () => {
    const parsed = parseBulkQuestionsCsv(SAMPLE_BULK_QUESTIONS_CSV, {
      question_type: "MCQ",
      blooms_level: "Remember",
      marks: 1,
      negative_marks: 0,
    });
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      question_type: "MCQ",
      options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
      blooms_level: "Remember",
      marks: 2,
      negative_marks: 0.5,
      answer_key: "O(log n)",
    });
    expect(parsed[3]).toMatchObject({
      question_type: "Short Answer",
      blooms_level: "Analyze",
      marks: 5,
      rubric: "2.5 marks for BFS, 2.5 marks for DFS",
    });
  });

  it("parses plain single-line questions using fallback section defaults", () => {
    const parsed = parseBulkQuestionsCsv(
      "Define recursion.\nExplain dynamic programming.",
      {
        question_type: "Short Answer",
        blooms_level: "Understand",
        marks: 4,
        negative_marks: 0,
      }
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      question_type: "Short Answer",
      question_text: "Define recursion.",
      blooms_level: "Understand",
      marks: 4,
    });
  });
});

describe("Objective Classification & Re-evaluation Rules", () => {
  const mcq: QuestionRecord = {
    question_id: "Q1",
    exam_id: "EXM-1",
    section_id: "S1",
    question_number: 1,
    question_type: "MCQ",
    question_text: "Q1",
    options: ["A", "B"],
    blooms_level: "Remember",
    marks: 2,
    negative_marks: 0.5,
    answer_key: "A",
    rubric: "",
  };
  const tf: QuestionRecord = {
    ...mcq,
    question_id: "Q2",
    question_number: 2,
    question_type: "True/False",
    options: ["True", "False"],
    answer_key: "True",
  };
  const essay: QuestionRecord = {
    ...mcq,
    question_id: "Q3",
    question_number: 3,
    question_type: "Long Answer",
    options: [],
    marks: 10,
    negative_marks: 0,
    answer_key: "Model",
  };

  it("identifies purely objective vs mixed/descriptive exams", () => {
    expect(isExamPurelyObjective([mcq, tf])).toBe(true);
    expect(isExamPurelyObjective([mcq, tf, essay])).toBe(false);
    expect(isExamPurelyObjective([])).toBe(false);
  });

  it("enforces strictly non-decreasing marks during re-evaluation", () => {
    const baseline = {
      Q3: {
        positive_marks: 6,
        negative_deduction: 0,
        net_score: 6,
        max_marks: 10,
        status: "partial" as const,
        feedback: "Initial",
        source: "teacher" as const,
      },
    };

    const validIncrease = {
      Q3: { ...baseline.Q3, positive_marks: 8, net_score: 8 },
    };
    expect(validateNoDecreaseReevaluation([essay], baseline, validIncrease)).toEqual({
      ok: true,
    });

    const invalidDecrease = {
      Q3: { ...baseline.Q3, positive_marks: 5, net_score: 5 },
    };
    const res = validateNoDecreaseReevaluation([essay], baseline, invalidDecrease);
    expect(res.ok).toBe(false);
  });

  it("round-trips reevaluation and disqualification state inside Submissions rows", () => {
    const sub = {
      submission_id: "SUB-R1",
      exam_id: "EXM-1",
      student_id: "STD-1",
      answers: { Q3: "Answer" },
      ai_scores: {},
      teacher_scores: {},
      negative_deductions: {},
      final_score: 0,
      feedback: { Q3: "Reviewed" },
      reevaluation: {
        current_round: 1 as const,
        disqualified: true,
        disqualification_reason: "Pleading for unjustified marks",
      },
      violation_count: 0,
      submitted_at: "2026-12-05T10:00:00Z",
    };

    const parsed = parseSubmissionRow(serializeSubmissionRow(sub));
    expect(parsed?.feedback).toEqual({ Q3: "Reviewed" });
    expect(parsed?.reevaluation).toEqual(sub.reevaluation);
  });
});
