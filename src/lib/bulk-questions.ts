import type { DraftQuestion } from "@/components/teacher/ExamBuilder";
import type { BloomsLevel, QuestionType } from "@/types/portal";

const VALID_BLOOMS: Record<string, BloomsLevel> = {
  remember: "Remember",
  understand: "Understand",
  apply: "Apply",
  analyze: "Analyze",
  analyse: "Analyze",
  evaluate: "Evaluate",
  create: "Create",
};

const VALID_TYPES: Record<string, QuestionType> = {
  mcq: "MCQ",
  "multiple choice": "MCQ",
  "short answer": "Short Answer",
  short: "Short Answer",
  "long answer": "Long Answer",
  long: "Long Answer",
  essay: "Long Answer",
  descriptive: "Long Answer",
  "fill in the blanks": "Fill in the Blanks",
  "fill in the blank": "Fill in the Blanks",
  fill: "Fill in the Blanks",
  blanks: "Fill in the Blanks",
  "true/false": "True/False",
  "true false": "True/False",
  tf: "True/False",
};

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

export interface BulkQuestionDefaults {
  question_type: QuestionType;
  blooms_level: BloomsLevel;
  marks: number;
  negative_marks: number;
}

export const SAMPLE_BULK_QUESTIONS_CSV = [
  "question_type,question_text,options,blooms_level,marks,negative_marks,answer_key,rubric",
  'MCQ,"What is the worst-case time complexity of binary search?","O(1)|O(log n)|O(n)|O(n log n)",Remember,2,0.5,"O(log n)",',
  'True/False,"A stack follows the FIFO principle.",,Understand,1,0.25,False,',
  'Fill in the Blanks,"Quick sort has an average-case complexity of ___.",,Apply,2,0.5,"O(n log n)|n log n",',
  'Short Answer,"Differentiate between BFS and DFS traversal.",,Analyze,5,0,"BFS uses a queue level-by-level; DFS uses a stack/recursion depth-first.","2.5 marks for BFS, 2.5 marks for DFS"',
].join("\n");

export function parseBulkQuestionsCsv(
  rawText: string,
  defaults: BulkQuestionDefaults
): Omit<DraftQuestion, "localId">[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader =
    firstCols.some((c) => c.includes("question_text") || c === "question") ||
    firstCols.some((c) => c.includes("blooms") || c === "bt");

  let typeIdx = 0;
  let textIdx = 1;
  let optsIdx = 2;
  let bloomsIdx = 3;
  let marksIdx = 4;
  let negIdx = 5;
  let keyIdx = 6;
  let rubricIdx = 7;
  let startRow = 0;

  if (looksLikeHeader) {
    startRow = 1;
    const find = (pred: (h: string) => boolean, fallback: number) => {
      const idx = firstCols.findIndex(pred);
      return idx >= 0 ? idx : fallback;
    };
    typeIdx = find((h) => h.includes("type"), -1);
    textIdx = find((h) => h.includes("question_text") || h === "question" || h === "text", 0);
    optsIdx = find((h) => h.includes("option"), -1);
    bloomsIdx = find((h) => h.includes("bloom") || h === "bt", -1);
    marksIdx = find((h) => h === "marks" || h.includes("positive"), -1);
    negIdx = find((h) => h.includes("negative") || h === "neg", -1);
    keyIdx = find((h) => h.includes("answer") || h.includes("key"), -1);
    rubricIdx = find((h) => h.includes("rubric"), -1);
  }

  const parsed: Omit<DraftQuestion, "localId">[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0) continue;

    // Single-column plain-line mode (just question text)
    if (!looksLikeHeader && cols.length === 1) {
      const text = cols[0].trim();
      if (!text) continue;
      parsed.push({
        question_type: defaults.question_type,
        question_text: text,
        options:
          defaults.question_type === "MCQ"
            ? ["Option A", "Option B", "Option C", "Option D"]
            : [],
        blooms_level: defaults.blooms_level,
        marks: defaults.marks,
        negative_marks: defaults.negative_marks,
        answer_key: defaults.question_type === "True/False" ? "True" : "",
        rubric: "",
      });
      continue;
    }

    const rawType = typeIdx >= 0 ? (cols[typeIdx] || "").trim().toLowerCase() : "";
    const questionType = VALID_TYPES[rawType] || defaults.question_type;

    const questionText = (
      textIdx >= 0 ? cols[textIdx] || "" : cols[0] || ""
    ).trim();
    if (!questionText) continue;

    const rawOpts = optsIdx >= 0 ? (cols[optsIdx] || "").trim() : "";
    const options =
      questionType === "MCQ"
        ? rawOpts
            .split(/[|;]/)
            .map((o) => o.trim())
            .filter(Boolean)
        : [];

    const rawBlooms =
      bloomsIdx >= 0 ? (cols[bloomsIdx] || "").trim().toLowerCase() : "";
    const bloomsLevel = VALID_BLOOMS[rawBlooms] || defaults.blooms_level;

    const rawMarks = marksIdx >= 0 ? cols[marksIdx] : "";
    const marks =
      rawMarks !== undefined && rawMarks !== "" && !Number.isNaN(Number(rawMarks))
        ? Math.max(0, Number(rawMarks))
        : defaults.marks;

    const rawNeg = negIdx >= 0 ? cols[negIdx] : "";
    const negativeMarks =
      rawNeg !== undefined && rawNeg !== "" && !Number.isNaN(Number(rawNeg))
        ? Math.max(0, Number(rawNeg))
        : defaults.negative_marks;

    const answerKey = keyIdx >= 0 ? (cols[keyIdx] || "").trim() : "";
    const rubric = rubricIdx >= 0 ? (cols[rubricIdx] || "").trim() : "";

    parsed.push({
      question_type: questionType,
      question_text: questionText,
      options:
        questionType === "MCQ"
          ? options.length >= 2
            ? options
            : ["Option A", "Option B", "Option C", "Option D"]
          : [],
      blooms_level: bloomsLevel,
      marks,
      negative_marks: negativeMarks,
      answer_key:
        questionType === "True/False" && answerKey !== "True" && answerKey !== "False"
          ? "True"
          : answerKey,
      rubric,
    });
  }

  return parsed;
}
