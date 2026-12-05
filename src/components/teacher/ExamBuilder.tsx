"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  BloomsLevel,
  ExamRecord,
  GradingMode,
  NegativeFloorMode,
  QuestionRecord,
  QuestionType,
  SectionRecord,
} from "@/types/portal";
import { parseScheduledDate } from "@/lib/sheets-schema";
import {
  parseBulkQuestionsCsv,
  SAMPLE_BULK_QUESTIONS_CSV,
} from "@/lib/bulk-questions";

const BLOOMS_LEVELS: BloomsLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

const QUESTION_TYPES: QuestionType[] = [
  "MCQ",
  "Short Answer",
  "Long Answer",
  "Fill in the Blanks",
  "True/False",
];

const NEGATIVE_PRESETS = [0, 0.25, 0.33, 0.5, 1];

export interface DraftQuestion {
  localId: string;
  question_id?: string;
  question_type: QuestionType;
  question_text: string;
  options: string[];
  blooms_level: BloomsLevel;
  marks: number;
  negative_marks: number;
  answer_key: string;
  rubric: string;
}

export interface DraftSection {
  localId: string;
  section_id?: string;
  section_title: string;
  section_instructions: string;
  default_marks_per_question: number;
  default_negative_marks: number;
  questions: DraftQuestion[];
}

interface ExamBuilderProps {
  initialBundle?: {
    exam: ExamRecord;
    sections: SectionRecord[];
    questions: QuestionRecord[];
  } | null;
  onSaved: () => void;
  onCancel: () => void;
}

function makeId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ExamBuilder({
  initialBundle,
  onSaved,
  onCancel,
}: ExamBuilderProps) {
  const parsedSchedule = initialBundle
    ? parseScheduledDate(initialBundle.exam.scheduled_date)
    : { date: todayIso(), startTime: "", endTime: "" };

  const [title, setTitle] = useState(initialBundle?.exam.title || "");
  const [subjectCode, setSubjectCode] = useState(
    initialBundle?.exam.subject_code || ""
  );
  const [date, setDate] = useState(parsedSchedule.date || todayIso());
  const [startTime, setStartTime] = useState(parsedSchedule.startTime || "");
  const [endTime, setEndTime] = useState(parsedSchedule.endTime || "");
  const [durationMinutes, setDurationMinutes] = useState(
    initialBundle?.exam.duration_minutes ?? 60
  );
  const [hasNegativeMarking, setHasNegativeMarking] = useState(
    initialBundle?.exam.has_negative_marking ?? true
  );
  const [negativeFloorMode, setNegativeFloorMode] = useState<NegativeFloorMode>(
    initialBundle?.exam.negative_floor_mode || "floor_zero"
  );
  const [gradingMode] = useState<GradingMode>("manual");

  const [sections, setSections] = useState<DraftSection[]>(() => {
    if (initialBundle && initialBundle.sections.length > 0) {
      return initialBundle.sections.map((s) => ({
        localId: makeId("sec"),
        section_id: s.section_id,
        section_title: s.section_title,
        section_instructions: s.section_instructions,
        default_marks_per_question: s.default_marks_per_question,
        default_negative_marks: s.default_negative_marks,
        questions: initialBundle.questions
          .filter((q) => q.section_id === s.section_id)
          .sort((a, b) => a.question_number - b.question_number)
          .map((q) => ({
            localId: makeId("q"),
            question_id: q.question_id,
            question_type: q.question_type,
            question_text: q.question_text,
            options: q.options.length > 0 ? q.options : ["", "", "", ""],
            blooms_level: q.blooms_level,
            marks: q.marks,
            negative_marks: q.negative_marks,
            answer_key: q.answer_key,
            rubric: q.rubric,
          })),
      }));
    }

    return [
      {
        localId: makeId("sec"),
        section_title: "Section A: Objective Questions",
        section_instructions:
          "Attempt all questions. Each wrong answer carries -0.25 marks.",
        default_marks_per_question: 1,
        default_negative_marks: 0.25,
        questions: [
          {
            localId: makeId("q"),
            question_type: "MCQ",
            question_text: "",
            options: ["", "", "", ""],
            blooms_level: "Remember",
            marks: 1,
            negative_marks: 0.25,
            answer_key: "",
            rubric: "",
          },
        ],
      },
    ];
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bulk Add Questions Modal State
  const [bulkSecIndex, setBulkSecIndex] = useState<number | null>(null);
  const [bulkText, setBulkText] = useState("");
  const [bulkDefaultType, setBulkDefaultType] = useState<QuestionType>("MCQ");
  const [bulkDefaultBlooms, setBulkDefaultBlooms] =
    useState<BloomsLevel>("Understand");

  const bulkPreview = useMemo(() => {
    if (bulkSecIndex === null || !bulkText.trim()) return [];
    const targetSec = sections[bulkSecIndex];
    if (!targetSec) return [];
    return parseBulkQuestionsCsv(bulkText, {
      question_type: bulkDefaultType,
      blooms_level: bulkDefaultBlooms,
      marks: Number(targetSec.default_marks_per_question || 1),
      negative_marks: hasNegativeMarking
        ? Number(targetSec.default_negative_marks || 0)
        : 0,
    });
  }, [
    bulkSecIndex,
    bulkText,
    bulkDefaultType,
    bulkDefaultBlooms,
    sections,
    hasNegativeMarking,
  ]);

  function openBulkAddModal(secIndex: number) {
    setBulkSecIndex(secIndex);
    setBulkText("");
  }

  function handleBulkFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBulkText(String(reader.result || ""));
    reader.readAsText(file);
  }

  function importBulkQuestions() {
    if (bulkSecIndex === null || bulkPreview.length === 0) return;
    setSections((prev) =>
      prev.map((sec, idx) => {
        if (idx !== bulkSecIndex) return sec;
        const appended: DraftQuestion[] = bulkPreview.map((item) => ({
          ...item,
          localId: makeId("q"),
        }));
        // If section has a single untouched blank placeholder question, replace it cleanly
        const hasOnlyEmptyPlaceholder =
          sec.questions.length === 1 &&
          !sec.questions[0].question_text.trim() &&
          !sec.questions[0].question_id;
        return {
          ...sec,
          questions: hasOnlyEmptyPlaceholder
            ? appended
            : [...sec.questions, ...appended],
        };
      })
    );
    setBulkSecIndex(null);
    setBulkText("");
  }

  const summary = useMemo(() => {
    let totalMarks = 0;
    let totalQuestions = 0;
    const sectionTotals = sections.map((sec) => {
      const sum = sec.questions.reduce(
        (acc, q) => acc + Math.max(0, Number(q.marks || 0)),
        0
      );
      totalMarks += sum;
      totalQuestions += sec.questions.length;
      return Math.round(sum * 100) / 100;
    });
    return {
      totalMarks: Math.round(totalMarks * 100) / 100,
      totalQuestions,
      sectionTotals,
    };
  }, [sections]);

  function addSection() {
    const letter = String.fromCharCode(65 + sections.length);
    setSections((prev) => [
      ...prev,
      {
        localId: makeId("sec"),
        section_title: `Section ${letter}: Descriptive`,
        section_instructions: "Answer the following questions clearly.",
        default_marks_per_question: 5,
        default_negative_marks: 0,
        questions: [
          {
            localId: makeId("q"),
            question_type: "Short Answer",
            question_text: "",
            options: ["", "", "", ""],
            blooms_level: "Understand",
            marks: 5,
            negative_marks: 0,
            answer_key: "",
            rubric: "",
          },
        ],
      },
    ]);
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function removeSection(index: number) {
    if (sections.length <= 1) return;
    setSections((prev) => prev.filter((_, i) => i !== index));
  }

  function updateSection(index: number, patch: Partial<DraftSection>) {
    setSections((prev) =>
      prev.map((sec, i) => (i === index ? { ...sec, ...patch } : sec))
    );
  }

  function applySectionDefaultsToAllQuestions(secIndex: number) {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== secIndex) return sec;
        return {
          ...sec,
          questions: sec.questions.map((q) => ({
            ...q,
            marks: sec.default_marks_per_question,
            negative_marks: sec.default_negative_marks,
          })),
        };
      })
    );
  }

  function addQuestion(secIndex: number) {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== secIndex) return sec;
        return {
          ...sec,
          questions: [
            ...sec.questions,
            {
              localId: makeId("q"),
              question_type: "MCQ",
              question_text: "",
              options: ["", "", "", ""],
              blooms_level: "Understand",
              marks: sec.default_marks_per_question,
              negative_marks: sec.default_negative_marks,
              answer_key: "",
              rubric: "",
            },
          ],
        };
      })
    );
  }

  function updateQuestion(
    secIndex: number,
    qIndex: number,
    patch: Partial<DraftQuestion>
  ) {
    setSections((prev) =>
      prev.map((sec, sIdx) => {
        if (sIdx !== secIndex) return sec;
        return {
          ...sec,
          questions: sec.questions.map((q, qi) =>
            qi === qIndex ? { ...q, ...patch } : q
          ),
        };
      })
    );
  }

  function removeQuestion(secIndex: number, qIndex: number) {
    setSections((prev) =>
      prev.map((sec, sIdx) => {
        if (sIdx !== secIndex) return sec;
        if (sec.questions.length <= 1) return sec;
        return {
          ...sec,
          questions: sec.questions.filter((_, qi) => qi !== qIndex),
        };
      })
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim() || !subjectCode.trim() || !date.trim()) {
      setError("Title, Subject Code, and Scheduled Date are required.");
      return;
    }

    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const sec = sections[sIdx];
      if (!sec.section_title.trim()) {
        setError(`Section ${sIdx + 1} needs a title.`);
        return;
      }
      for (let qIdx = 0; qIdx < sec.questions.length; qIdx++) {
        const q = sec.questions[qIdx];
        if (!q.question_text.trim()) {
          setError(
            `Question ${qIdx + 1} in "${sec.section_title}" cannot be blank.`
          );
          return;
        }
        if (q.question_type === "MCQ") {
          const validOpts = q.options.map((o) => o.trim()).filter(Boolean);
          if (validOpts.length < 2) {
            setError(
              `MCQ Question ${qIdx + 1} in "${sec.section_title}" needs at least 2 options.`
            );
            return;
          }
          if (!q.answer_key.trim() || !validOpts.includes(q.answer_key.trim())) {
            setError(
              `Select a valid Answer Key option for MCQ Question ${qIdx + 1} in "${sec.section_title}".`
            );
            return;
          }
        }
        if (
          q.question_type === "True/False" &&
          q.answer_key !== "True" &&
          q.answer_key !== "False"
        ) {
          setError(
            `Select True or False as the Answer Key for Question ${qIdx + 1} in "${sec.section_title}".`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      let runningNumber = 1;
      const payload = {
        title: title.trim(),
        subject_code: subjectCode.trim(),
        date,
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        duration_minutes: Number(durationMinutes),
        has_negative_marking: hasNegativeMarking,
        negative_floor_mode: negativeFloorMode,
        grading_mode: gradingMode,
        sections: sections.map((sec, sIdx) => ({
          section_id: sec.section_id,
          section_order: sIdx + 1,
          section_title: sec.section_title.trim(),
          section_instructions: sec.section_instructions.trim(),
          default_marks_per_question: Number(sec.default_marks_per_question),
          default_negative_marks: hasNegativeMarking
            ? Number(sec.default_negative_marks)
            : 0,
          questions: sec.questions.map((q) => ({
            question_id: q.question_id,
            question_number: runningNumber++,
            question_type: q.question_type,
            question_text: q.question_text.trim(),
            options:
              q.question_type === "MCQ"
                ? q.options.map((o) => o.trim()).filter(Boolean)
                : q.question_type === "True/False"
                  ? ["True", "False"]
                  : [],
            blooms_level: q.blooms_level,
            marks: Number(q.marks),
            negative_marks: hasNegativeMarking ? Number(q.negative_marks) : 0,
            answer_key: q.answer_key.trim(),
            rubric: q.rubric.trim(),
          })),
        })),
      };

      const url = initialBundle
        ? `/api/exams/${initialBundle.exam.exam_id}`
        : "/api/exams";
      const method = initialBundle ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save examination.");
      } else {
        onSaved();
      }
    } catch {
      setError("Network error while saving examination.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {initialBundle
              ? `Edit Examination: ${initialBundle.exam.title}`
              : "Create New Examination & Answer Key"}
          </h2>
          <p className="text-xs text-slate-500">
            Configure sections, Bloom&apos;s Taxonomy levels, positive/negative
            mark divisions, and marking rubrics.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-slate-100 px-4 py-2 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Grand Total
            </p>
            <p className="text-lg font-extrabold text-slate-900">
              {summary.totalMarks} Marks ({summary.totalQuestions} Qs)
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <X className="h-4 w-4" />
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Exam Paper
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Exam Metadata */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-700">
          1. Examination Schedule &amp; Grading Policy
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Examination Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. End-Semester Data Structures Examination"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Subject / Course Code
            </label>
            <input
              type="text"
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              placeholder="e.g. CS-301"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Duration (Minutes)
            </label>
            <input
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Scheduled Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Window Start (Optional)
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Window End (Optional)
            </label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Grading Mode
            </label>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800">
              Manual Teacher Correction
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-slate-100 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={hasNegativeMarking}
              onChange={(e) => setHasNegativeMarking(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Enable Negative Marking for Wrong Answers
          </label>

          {hasNegativeMarking && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-xs font-semibold text-slate-600">
                Final Score Floor:
              </span>
              <select
                value={negativeFloorMode}
                onChange={(e) =>
                  setNegativeFloorMode(e.target.value as NegativeFloorMode)
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
              >
                <option value="floor_zero">Floor Total Score at 0</option>
                <option value="allow_negative">
                  Allow Negative Total Score
                </option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Sections */}
      <div className="space-y-6">
        {sections.map((sec, sIdx) => (
          <div
            key={sec.localId}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                  Section {sIdx + 1}
                </span>
                <span className="text-sm font-bold text-indigo-700">
                  {summary.sectionTotals[sIdx]} Marks ({sec.questions.length} Qs)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => moveSection(sIdx, -1)}
                  disabled={sIdx === 0}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  title="Move Section Up"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => moveSection(sIdx, 1)}
                  disabled={sIdx === sections.length - 1}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  title="Move Section Down"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => removeSection(sIdx)}
                  disabled={sections.length <= 1}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                  title="Remove Section"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Section Title
                </label>
                <input
                  type="text"
                  value={sec.section_title}
                  onChange={(e) =>
                    updateSection(sIdx, { section_title: e.target.value })
                  }
                  placeholder="e.g. Section A: Objective"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Default Positive Marks
                </label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  value={sec.default_marks_per_question}
                  onChange={(e) =>
                    updateSection(sIdx, {
                      default_marks_per_question: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Default Negative Marks
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    disabled={!hasNegativeMarking}
                    value={hasNegativeMarking ? sec.default_negative_marks : 0}
                    onChange={(e) =>
                      updateSection(sIdx, {
                        default_negative_marks: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                  {hasNegativeMarking && (
                    <button
                      type="button"
                      onClick={() => applySectionDefaultsToAllQuestions(sIdx)}
                      className="whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      title="Apply section default positive and negative marks to all questions in this section"
                    >
                      Apply All
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Section Instructions (Shown to students above section)
                </label>
                <input
                  type="text"
                  value={sec.section_instructions}
                  onChange={(e) =>
                    updateSection(sIdx, {
                      section_instructions: e.target.value,
                    })
                  }
                  placeholder="e.g. Attempt all questions. Each wrong answer carries -0.25 marks."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Questions inside Section */}
            <div className="mt-6 space-y-4">
              {sec.questions.map((q, qIdx) => (
                <div
                  key={q.localId}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                      Question {qIdx + 1}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={q.question_type}
                        onChange={(e) => {
                          const nextType = e.target.value as QuestionType;
                          updateQuestion(sIdx, qIdx, {
                            question_type: nextType,
                            answer_key:
                              nextType === "True/False" ? "True" : "",
                          });
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
                      >
                        {QUESTION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>

                      <select
                        value={q.blooms_level}
                        onChange={(e) =>
                          updateQuestion(sIdx, qIdx, {
                            blooms_level: e.target.value as BloomsLevel,
                          })
                        }
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800"
                        title="Bloom's Taxonomy Level"
                      >
                        {BLOOMS_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            Bloom&apos;s: {lvl}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs">
                        <span className="font-semibold text-emerald-800">
                          +Marks:
                        </span>
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          value={q.marks}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, {
                              marks: Number(e.target.value),
                            })
                          }
                          className="w-14 rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-xs font-bold text-slate-900"
                        />
                      </div>

                      {hasNegativeMarking && (
                        <div className="flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs">
                          <span className="font-semibold text-rose-800">
                            -Neg:
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={q.negative_marks}
                            onChange={(e) =>
                              updateQuestion(sIdx, qIdx, {
                                negative_marks: Number(e.target.value),
                              })
                            }
                            className="w-14 rounded border border-rose-300 bg-white px-1.5 py-0.5 text-xs font-bold text-slate-900"
                          />
                          <div className="hidden gap-0.5 md:flex">
                            {NEGATIVE_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  updateQuestion(sIdx, qIdx, {
                                    negative_marks: preset,
                                  })
                                }
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  q.negative_marks === preset
                                    ? "bg-rose-700 text-white"
                                    : "bg-white text-rose-700 hover:bg-rose-100"
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => removeQuestion(sIdx, qIdx)}
                        disabled={sec.questions.length <= 1}
                        className="rounded-lg border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        title="Delete Question"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={q.question_text}
                    onChange={(e) =>
                      updateQuestion(sIdx, qIdx, {
                        question_text: e.target.value,
                      })
                    }
                    placeholder="Enter question text..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    required
                  />

                  {/* Dynamic Options & Answer Key */}
                  {q.question_type === "MCQ" && (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600">
                          MCQ Options (Click radio to set Official Answer Key)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(sIdx, qIdx, {
                              options: [...q.options, ""],
                            })
                          }
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          + Add Option
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt, oIdx) => {
                          const isKey =
                            opt.trim() !== "" &&
                            q.answer_key.trim() === opt.trim();
                          return (
                            <div
                              key={oIdx}
                              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                                isKey
                                  ? "border-emerald-400 bg-emerald-50"
                                  : "border-slate-300 bg-white"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`key-${q.localId}`}
                                checked={isKey}
                                onChange={() =>
                                  updateQuestion(sIdx, qIdx, {
                                    answer_key: opt.trim(),
                                  })
                                }
                                title="Mark as official answer key"
                              />
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = [...q.options];
                                  const prevVal = nextOpts[oIdx];
                                  nextOpts[oIdx] = e.target.value;
                                  const patch: Partial<DraftQuestion> = {
                                    options: nextOpts,
                                  };
                                  if (q.answer_key === prevVal.trim()) {
                                    patch.answer_key = e.target.value.trim();
                                  }
                                  updateQuestion(sIdx, qIdx, patch);
                                }}
                                placeholder={`Option ${String.fromCharCode(
                                  65 + oIdx
                                )}`}
                                className="w-full bg-transparent text-xs outline-none"
                              />
                              {q.options.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextOpts = q.options.filter(
                                      (_, idx) => idx !== oIdx
                                    );
                                    updateQuestion(sIdx, qIdx, {
                                      options: nextOpts,
                                    });
                                  }}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {q.answer_key && (
                        <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Answer Key: {q.answer_key}
                        </p>
                      )}
                    </div>
                  )}

                  {q.question_type === "True/False" && (
                    <div className="mt-3 flex items-center gap-4">
                      <span className="text-xs font-semibold text-slate-600">
                        Official Answer Key:
                      </span>
                      {(["True", "False"] as const).map((val) => (
                        <label
                          key={val}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold"
                        >
                          <input
                            type="radio"
                            name={`tf-${q.localId}`}
                            checked={q.answer_key === val}
                            onChange={() =>
                              updateQuestion(sIdx, qIdx, { answer_key: val })
                            }
                          />
                          {val}
                        </label>
                      ))}
                    </div>
                  )}

                  {q.question_type === "Fill in the Blanks" && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Exact Answer Key (use | for multiple valid answers)
                        </label>
                        <input
                          type="text"
                          value={q.answer_key}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, {
                              answer_key: e.target.value,
                            })
                          }
                          placeholder="e.g. O(n log n)|n log n"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Optional Notes / Rubric
                        </label>
                        <input
                          type="text"
                          value={q.rubric}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, {
                              rubric: e.target.value,
                            })
                          }
                          placeholder="Case-insensitive exact match"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {(q.question_type === "Short Answer" ||
                    q.question_type === "Long Answer") && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Official Model Answer Key
                        </label>
                        <textarea
                          rows={2}
                          value={q.answer_key}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, {
                              answer_key: e.target.value,
                            })
                          }
                          placeholder="Expected model answer..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Marking Rubric &amp; Key Points
                        </label>
                        <textarea
                          rows={2}
                          value={q.rubric}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, {
                              rubric: e.target.value,
                            })
                          }
                          placeholder="e.g. 2 marks for definition, 2 marks for complexity proof, 1 mark for example."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => addQuestion(sIdx)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  Add Question to {sec.section_title || `Section ${sIdx + 1}`}
                </button>
                <button
                  type="button"
                  onClick={() => openBulkAddModal(sIdx)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                >
                  <Upload className="h-4 w-4" />
                  Bulk Add Questions
                </button>
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={addSection}
          className="inline-flex items-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-5 py-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
        >
          <Plus className="h-4 w-4" />
          Add Another Exam Section
        </button>
      </div>

      {/* Bulk Add Questions Modal */}
      {bulkSecIndex !== null && sections[bulkSecIndex] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Bulk Add Questions &mdash;{" "}
                  {sections[bulkSecIndex].section_title}
                </h3>
                <p className="text-xs text-slate-500">
                  Paste CSV rows or upload a .csv file. Single-column lines use
                  the fallback type, Bloom&apos;s level, and section default
                  marks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkSecIndex(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkDefaultType}
                  onChange={(e) =>
                    setBulkDefaultType(e.target.value as QuestionType)
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                >
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      Fallback Type: {t}
                    </option>
                  ))}
                </select>
                <select
                  value={bulkDefaultBlooms}
                  onChange={(e) =>
                    setBulkDefaultBlooms(e.target.value as BloomsLevel)
                  }
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800"
                >
                  {BLOOMS_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Fallback BT: {lvl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkText(SAMPLE_BULK_QUESTIONS_CSV)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Load Sample CSV
                </button>
                <label className="cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100">
                  Upload .csv
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleBulkFilePick}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                "question_type,question_text,options,blooms_level,marks,negative_marks,answer_key,rubric\nMCQ,\"Which data structure uses LIFO?\",\"Queue|Stack|Tree|Graph\",Remember,2,0.5,Stack,"
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />

            {bulkPreview.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                  Preview ({bulkPreview.length} questions ready to import)
                </p>
                <div className="max-h-48 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Question</th>
                        <th className="px-3 py-2">BT</th>
                        <th className="px-3 py-2">Marks</th>
                        <th className="px-3 py-2">Key</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkPreview.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-bold">{idx + 1}</td>
                          <td className="px-3 py-1.5">{item.question_type}</td>
                          <td className="max-w-xs truncate px-3 py-1.5">
                            {item.question_text}
                          </td>
                          <td className="px-3 py-1.5 font-semibold text-indigo-700">
                            {item.blooms_level}
                          </td>
                          <td className="px-3 py-1.5">
                            +{item.marks}
                            {hasNegativeMarking && item.negative_marks > 0
                              ? ` / -${item.negative_marks}`
                              : ""}
                          </td>
                          <td className="max-w-[120px] truncate px-3 py-1.5">
                            {item.answer_key || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkSecIndex(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkPreview.length === 0}
                onClick={importBulkQuestions}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add {bulkPreview.length} Question
                {bulkPreview.length === 1 ? "" : "s"} to Section
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
