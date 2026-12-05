import type {
  ExamRecord,
  QuestionRecord,
  QuestionScoreBreakdown,
} from "@/types/portal";

export function roundScore(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function isObjectiveType(type: QuestionRecord["question_type"]): boolean {
  return type === "MCQ" || type === "True/False" || type === "Fill in the Blanks";
}

export function isExamPurelyObjective(questions: QuestionRecord[]): boolean {
  return (
    questions.length > 0 && questions.every((q) => isObjectiveType(q.question_type))
  );
}

/**
 * Validates that re-evaluation never decreases any question's net marks or total score.
 */
export function validateNoDecreaseReevaluation(
  questions: QuestionRecord[],
  baselineScores: Record<string, QuestionScoreBreakdown>,
  proposedScores: Record<string, QuestionScoreBreakdown>
): { ok: true } | { ok: false; error: string } {
  for (const q of questions) {
    const baseNet = roundScore(
      Number(baselineScores[q.question_id]?.net_score ?? 0)
    );
    const prop = proposedScores[q.question_id];
    const propNet = prop
      ? roundScore(
          Number(prop.positive_marks || 0) -
            Number(prop.negative_deduction || 0)
        )
      : baseNet;

    if (propNet < baseNet) {
      return {
        ok: false,
        error: `Marks cannot be decreased during re-evaluation (Q${q.question_number}: baseline ${baseNet}, proposed ${propNet}).`,
      };
    }
  }
  return { ok: true };
}

function normalizeAnswerText(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Evaluates a single objective question deterministically against the teacher's answer key:
 * - Unanswered / blank => 0 marks (no negative deduction)
 * - Exact match => +marks
 * - Mismatch => -negative_marks (if exam.has_negative_marking)
 */
export function gradeObjectiveQuestion(
  question: QuestionRecord,
  rawAnswer: string | undefined,
  hasNegativeMarking: boolean
): QuestionScoreBreakdown {
  const answer = (rawAnswer || "").trim();
  const maxMarks = Number(question.marks || 0);
  const negMarks = hasNegativeMarking
    ? Math.max(0, Number(question.negative_marks || 0))
    : 0;

  if (!answer) {
    return {
      positive_marks: 0,
      negative_deduction: 0,
      net_score: 0,
      max_marks: maxMarks,
      status: "skipped",
      feedback: "Unanswered (0 marks, no negative penalty).",
      source: "auto",
    };
  }

  // Fill in the Blanks can support multiple valid answers separated by `|`
  const acceptedKeys =
    question.question_type === "Fill in the Blanks"
      ? question.answer_key.split("|").map(normalizeAnswerText).filter(Boolean)
      : [normalizeAnswerText(question.answer_key)];

  const normalizedStudent = normalizeAnswerText(answer);
  const isCorrect = acceptedKeys.includes(normalizedStudent);

  if (isCorrect) {
    return {
      positive_marks: roundScore(maxMarks),
      negative_deduction: 0,
      net_score: roundScore(maxMarks),
      max_marks: maxMarks,
      status: "correct",
      feedback: "Correct answer.",
      source: "auto",
    };
  }

  return {
    positive_marks: 0,
    negative_deduction: roundScore(negMarks),
    net_score: roundScore(-negMarks),
    max_marks: maxMarks,
    status: "incorrect",
    feedback:
      negMarks > 0
        ? `Incorrect. Expected "${question.answer_key}". Negative deduction applied: -${negMarks}.`
        : `Incorrect. Expected "${question.answer_key}".`,
    source: "auto",
  };
}

export function computeFinalExamScore(
  exam: ExamRecord,
  questions: QuestionRecord[],
  activeScores: Record<string, QuestionScoreBreakdown>
): {
  rawTotal: number;
  finalScore: number;
  totalPositive: number;
  totalNegativeDeductions: number;
  negativeDeductionsMap: Record<string, number>;
} {
  let totalPositive = 0;
  let totalNegativeDeductions = 0;
  const negativeDeductionsMap: Record<string, number> = {};

  for (const q of questions) {
    const score = activeScores[q.question_id];
    if (!score) continue;
    totalPositive += Number(score.positive_marks || 0);
    const ded = Number(score.negative_deduction || 0);
    totalNegativeDeductions += ded;
    negativeDeductionsMap[q.question_id] = roundScore(ded);
  }

  const rawTotal = roundScore(totalPositive - totalNegativeDeductions);
  const finalScore =
    exam.negative_floor_mode === "floor_zero" ? Math.max(0, rawTotal) : rawTotal;

  return {
    rawTotal,
    finalScore: roundScore(finalScore),
    totalPositive: roundScore(totalPositive),
    totalNegativeDeductions: roundScore(totalNegativeDeductions),
    negativeDeductionsMap,
  };
}

/**
 * Generates initial score map for manual teacher grading.
 */
export function buildInitialScoreMap(
  exam: ExamRecord,
  questions: QuestionRecord[],
  answers: Record<string, string>
): Record<string, QuestionScoreBreakdown> {
  const scores: Record<string, QuestionScoreBreakdown> = {};
  for (const q of questions) {
    const rawAns = answers[q.question_id] || "";
    if (isObjectiveType(q.question_type)) {
      scores[q.question_id] = gradeObjectiveQuestion(
        q,
        rawAns,
        exam.has_negative_marking
      );
    } else if (!rawAns.trim()) {
      scores[q.question_id] = {
        positive_marks: 0,
        negative_deduction: 0,
        net_score: 0,
        max_marks: Number(q.marks || 0),
        status: "skipped",
        feedback: "Unanswered (0 marks, no negative penalty).",
        source: "auto",
      };
    } else {
      scores[q.question_id] = {
        positive_marks: 0,
        negative_deduction: 0,
        net_score: 0,
        max_marks: Number(q.marks || 0),
        status: "pending_review",
        feedback: "Awaiting manual teacher correction.",
        source: "teacher",
      };
    }
  }
  return scores;
}
