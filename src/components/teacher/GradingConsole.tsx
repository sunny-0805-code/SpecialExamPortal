"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Megaphone,
  RotateCcw,
  Save,
  Zap,
} from "lucide-react";
import {
  isExamPurelyObjective,
  isObjectiveType,
  roundScore,
} from "@/lib/grading-engine";
import type {
  ExamRecord,
  QuestionRecord,
  QuestionScoreBreakdown,
  SectionRecord,
  SubmissionRecord,
} from "@/types/portal";

interface EnrichedSubmission extends SubmissionRecord {
  student_name: string;
  student_roll_number: string;
  student_login_id: string;
  exam_title: string;
  subject_code: string;
  total_marks: number;
  grades_published: boolean;
  assignment_status: string;
}

interface GradingConsoleProps {
  initialExamId?: string | null;
}

export default function GradingConsole({ initialExamId }: GradingConsoleProps) {
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(
    initialExamId || ""
  );
  const [submissions, setSubmissions] = useState<EnrichedSubmission[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeSubmission, setActiveSubmission] =
    useState<EnrichedSubmission | null>(null);
  const [examBundle, setExamBundle] = useState<{
    exam: ExamRecord;
    sections: SectionRecord[];
    questions: QuestionRecord[];
  } | null>(null);
  const [draftScores, setDraftScores] = useState<
    Record<string, QuestionScoreBreakdown>
  >({});
  const [showObjectiveCrossCheck, setShowObjectiveCrossCheck] = useState(false);
  const [reevalTeacherNote, setReevalTeacherNote] = useState("");
  const [disqualifyReason, setDisqualifyReason] = useState(
    "Unjustified mark increase appeal (pleading/begging)."
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [publishingExam, setPublishingExam] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedExam = useMemo(
    () => exams.find((e) => e.exam_id === selectedExamId) || null,
    [exams, selectedExamId]
  );

  async function handlePublishExamination(published: boolean) {
    if (!selectedExam) return;
    setPublishingExam(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/exams/${selectedExam.exam_id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update grade publication state.");
      } else {
        setMessage(
          published
            ? `All grades for "${selectedExam.title}" have been published. Students can now view their scorecards.`
            : `Grades for "${selectedExam.title}" have been unpublished and hidden from students.`
        );
        await loadList(selectedExamId || undefined);
      }
    } catch {
      setError("Network error while publishing examination grades.");
    } finally {
      setPublishingExam(false);
    }
  }

  async function loadList(examFilter?: string) {
    setLoading(true);
    setError(null);
    try {
      const [exRes, subRes] = await Promise.all([
        fetch("/api/exams", { cache: "no-store" }),
        fetch(
          examFilter
            ? `/api/submissions?examId=${encodeURIComponent(examFilter)}`
            : "/api/submissions",
          { cache: "no-store" }
        ),
      ]);
      const exData = await exRes.json();
      const subData = await subRes.json();
      setExams(exData.exams || []);
      setSubmissions(subData.submissions || []);
    } catch {
      setError("Failed to load submissions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadList(selectedExamId || undefined);
  }, [selectedExamId]);

  async function openEvaluation(sub: EnrichedSubmission) {
    setError(null);
    setMessage(null);
    setBusyAction("open");
    try {
      const res = await fetch(`/api/exams/${sub.exam_id}`, {
        cache: "no-store",
      });
      const bundle = await res.json();
      if (!res.ok) {
        setError(bundle.error || "Failed to load exam paper.");
        return;
      }

      const initialDraft: Record<string, QuestionScoreBreakdown> = {};
      for (const q of bundle.questions as QuestionRecord[]) {
        const existingTeacher = sub.teacher_scores?.[q.question_id];
        const existingAi = sub.ai_scores?.[q.question_id];
        const chosen = existingTeacher || existingAi;
        if (chosen) {
          initialDraft[q.question_id] = { ...chosen };
        } else {
          const answered = Boolean((sub.answers?.[q.question_id] || "").trim());
          initialDraft[q.question_id] = {
            positive_marks: 0,
            negative_deduction: 0,
            net_score: 0,
            max_marks: q.marks,
            status: answered ? "pending_review" : "skipped",
            feedback: answered ? "" : "Unanswered (0 marks).",
            source: "teacher",
          };
        }
      }

      setExamBundle(bundle);
      setActiveSubmission(sub);
      setDraftScores(initialDraft);
      // Purely objective exams show objective questions directly; mixed exams collapse them until teacher chooses to cross-check
      setShowObjectiveCrossCheck(isExamPurelyObjective(bundle.questions));
      setReevalTeacherNote("");
    } catch {
      setError("Failed to open submission.");
    } finally {
      setBusyAction(null);
    }
  }

  const pendingReevalRound = useMemo(() => {
    const r = activeSubmission?.reevaluation;
    if (!r || r.disqualified) return null;
    if (r.current_round === 2 && r.round2?.status === "pending") return r.round2;
    if (r.current_round === 1 && r.round1?.status === "pending") return r.round1;
    return null;
  }, [activeSubmission]);

  const objectiveSummary = useMemo(() => {
    if (!examBundle) return { count: 0, positive: 0, negative: 0, net: 0 };
    let count = 0;
    let positive = 0;
    let negative = 0;
    for (const q of examBundle.questions) {
      if (!isObjectiveType(q.question_type)) continue;
      count++;
      const s = draftScores[q.question_id];
      if (!s) continue;
      positive += Number(s.positive_marks || 0);
      negative += Number(s.negative_deduction || 0);
    }
    return {
      count,
      positive: roundScore(positive),
      negative: roundScore(negative),
      net: roundScore(positive - negative),
    };
  }, [examBundle, draftScores]);

  const liveTotals = useMemo(() => {
    if (!examBundle) return { positive: 0, negative: 0, raw: 0, final: 0 };
    let positive = 0;
    let negative = 0;
    for (const q of examBundle.questions) {
      const s = draftScores[q.question_id];
      if (!s) continue;
      positive += Number(s.positive_marks || 0);
      negative += Number(s.negative_deduction || 0);
    }
    const raw = roundScore(positive - negative);
    const final =
      examBundle.exam.negative_floor_mode === "floor_zero"
        ? Math.max(0, raw)
        : raw;
    return {
      positive: roundScore(positive),
      negative: roundScore(negative),
      raw,
      final: roundScore(final),
    };
  }, [draftScores, examBundle]);

  function updateDraftQuestion(
    qId: string,
    patch: Partial<QuestionScoreBreakdown>
  ) {
    setDraftScores((prev) => {
      const current = prev[qId];
      if (!current) return prev;
      const merged = { ...current, ...patch, source: "teacher" as const };
      merged.net_score = roundScore(
        Number(merged.positive_marks || 0) -
          Number(merged.negative_deduction || 0)
      );
      return { ...prev, [qId]: merged };
    });
  }

  async function runServerGradingAction(
    action: "auto_objective" | "save_teacher_grades"
  ) {
    if (!activeSubmission || !examBundle) return;
    setBusyAction(action);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/submissions/${activeSubmission.submission_id}/grade`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            action === "save_teacher_grades"
              ? { action, teacher_scores: draftScores, finalize: true }
              : { action, finalize: false }
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Grading operation failed.");
      } else {
        const updatedSub = data.submission as SubmissionRecord;
        const nextDraft: Record<string, QuestionScoreBreakdown> = {};
        for (const q of examBundle.questions) {
          const chosen =
            updatedSub.teacher_scores?.[q.question_id] ||
            draftScores[q.question_id];
          if (chosen) nextDraft[q.question_id] = { ...chosen };
        }
        setDraftScores(nextDraft);
        setActiveSubmission((prev) =>
          prev
            ? {
                ...prev,
                ...updatedSub,
                assignment_status:
                  action === "save_teacher_grades"
                    ? "Graded"
                    : prev.assignment_status,
              }
            : null
        );
        setMessage(
          action === "auto_objective"
            ? "Objective answer keys re-evaluated. Review all marks and click Save & Finalize Grades."
            : "Finalized manual teacher grades and feedback saved successfully."
        );
        await loadList(selectedExamId || undefined);
      }
    } catch {
      setError("Network error while saving grades.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReevaluationAction(
    action: "complete_round" | "disqualify"
  ) {
    if (!activeSubmission || !examBundle) return;
    if (
      action === "disqualify" &&
      !confirm(
        "Disqualify and cancel this candidate's examination paper? Their score will be set to 0 and cannot be undone."
      )
    ) {
      return;
    }

    setBusyAction(action);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/submissions/${activeSubmission.submission_id}/reevaluate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            action === "disqualify"
              ? {
                  action: "disqualify",
                  disqualification_reason: disqualifyReason,
                }
              : {
                  action: "complete_round",
                  teacher_scores: draftScores,
                  teacher_note: reevalTeacherNote,
                }
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to process re-evaluation.");
      } else {
        const updatedSub = data.submission as SubmissionRecord;
        const nextDraft: Record<string, QuestionScoreBreakdown> = {};
        for (const q of examBundle.questions) {
          const chosen =
            updatedSub.teacher_scores?.[q.question_id] ||
            draftScores[q.question_id];
          if (chosen) nextDraft[q.question_id] = { ...chosen };
        }
        setDraftScores(nextDraft);
        setActiveSubmission((prev) =>
          prev ? { ...prev, ...updatedSub } : null
        );
        setMessage(
          action === "disqualify"
            ? "Candidate paper has been disqualified/cancelled."
            : `Re-evaluation Round ${pendingReevalRound?.round} finalized successfully.`
        );
        await loadList(selectedExamId || undefined);
      }
    } catch {
      setError("Network error while processing re-evaluation.");
    } finally {
      setBusyAction(null);
    }
  }

  if (activeSubmission && examBundle) {
    const isDisqualified = Boolean(
      activeSubmission.reevaluation?.disqualified
    );
    const targetSet = pendingReevalRound
      ? new Set(pendingReevalRound.target_question_ids)
      : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <button
              type="button"
              onClick={() => {
                setActiveSubmission(null);
                setExamBundle(null);
              }}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Submissions List
            </button>
            <h3 className="text-lg font-bold text-slate-900">
              {activeSubmission.student_name} (
              {activeSubmission.student_roll_number}) — {examBundle.exam.title}
            </h3>
            <p className="text-xs text-slate-500">
              Violations Logged:{" "}
              <strong
                className={
                  activeSubmission.violation_count > 0
                    ? "text-rose-600"
                    : "text-slate-700"
                }
              >
                {activeSubmission.violation_count}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {objectiveSummary.count > 0 && (
              <button
                type="button"
                onClick={() => setShowObjectiveCrossCheck((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5 text-indigo-600" />
                {showObjectiveCrossCheck
                  ? "Hide Objective Questions"
                  : `Cross-Check Objective (${objectiveSummary.count})`}
              </button>
            )}

            {!pendingReevalRound && !isDisqualified && (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void runServerGradingAction("auto_objective")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busyAction === "auto_objective" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  Re-check Objective Keys
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void runServerGradingAction("save_teacher_grades")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyAction === "save_teacher_grades" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save &amp; Finalize Grades
                </button>
              </>
            )}
          </div>
        </div>

        {/* Disqualified Notice */}
        {isDisqualified && (
          <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-5 text-rose-950">
            <div className="flex items-center gap-2 text-base font-extrabold">
              <Ban className="h-5 w-5 text-rose-700" />
              CANDIDATE PAPER DISQUALIFIED / CANCELLED
            </div>
            <p className="mt-1 text-sm">
              Reason:{" "}
              <strong>
                {activeSubmission.reevaluation?.disqualification_reason}
              </strong>
            </p>
          </div>
        )}

        {/* Active Re-evaluation Round Banner */}
        {pendingReevalRound && (
          <div className="space-y-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-4 w-4 text-amber-800" />
                  <h4 className="text-base font-bold text-amber-950">
                    Re-evaluation Request — Round {pendingReevalRound.round} (
                    {pendingReevalRound.round === 1
                      ? "Decreased-Mark Areas Only"
                      : "Whole Paper Re-evaluation"}
                    )
                  </h4>
                </div>
                <p className="mt-1 text-xs text-amber-900">
                  Baseline Score:{" "}
                  <strong>{pendingReevalRound.baseline_final_score}</strong> |
                  Rule: Teacher may increase marks at her discretion,{" "}
                  <strong>but cannot decrease any mark</strong> during
                  re-evaluation.
                </p>
                <div className="mt-3 rounded-xl border border-amber-200 bg-white p-3">
                  <p className="text-[11px] font-bold uppercase text-slate-500">
                    Student&apos;s Stated Reason for Mark Increase
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">
                    {pendingReevalRound.reason}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 border-t border-amber-200 pt-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-white p-4">
                <label className="block text-xs font-bold text-slate-700">
                  Teacher Re-evaluation Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={reevalTeacherNote}
                  onChange={(e) => setReevalTeacherNote(e.target.value)}
                  placeholder="e.g. Verified steps; +1 mark awarded on Q4."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleReevaluationAction("complete_round")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyAction === "complete_round" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Finalize Round {pendingReevalRound.round} Re-evaluation
                </button>
              </div>

              <div className="space-y-2 rounded-xl border border-rose-200 bg-white p-4">
                <label className="block text-xs font-bold text-rose-800">
                  Unjustified Appeal (Pleading / Begging) Action
                </label>
                <input
                  type="text"
                  value={disqualifyReason}
                  onChange={(e) => setDisqualifyReason(e.target.value)}
                  placeholder="Reason for disqualification/cancellation..."
                  className="w-full rounded-lg border border-rose-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleReevaluationAction("disqualify")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {busyAction === "disqualify" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Ban className="h-3.5 w-3.5" />
                  )}
                  Disqualify / Cancel Candidate Paper
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Objective Auto-Evaluated Summary (when collapsed) */}
        {objectiveSummary.count > 0 && !showObjectiveCrossCheck && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <span>
              <strong>
                {objectiveSummary.count} Objective / True-False Question(s)
              </strong>{" "}
              were automatically evaluated (+{objectiveSummary.positive} / -
              {objectiveSummary.negative} &rarr; Net {objectiveSummary.net}{" "}
              marks).
            </span>
            <button
              type="button"
              onClick={() => setShowObjectiveCrossCheck(true)}
              className="font-bold underline"
            >
              Cross-Check Objective Questions
            </button>
          </div>
        )}

        {/* Breakdown Summary Bar */}
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-semibold uppercase text-emerald-700">
              Total Positive Marks
            </p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-900">
              +{liveTotals.positive}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <p className="text-xs font-semibold uppercase text-rose-700">
              Negative Deductions
            </p>
            <p className="mt-1 text-2xl font-extrabold text-rose-900">
              -{liveTotals.negative}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Raw Net Score
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {liveTotals.raw}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <p className="text-xs font-semibold uppercase text-indigo-700">
              Final Score (
              {examBundle.exam.negative_floor_mode === "floor_zero"
                ? "Floor at 0"
                : "Negative Allowed"}
              )
            </p>
            <p className="mt-1 text-2xl font-extrabold text-indigo-950">
              {isDisqualified ? 0 : liveTotals.final} /{" "}
              {examBundle.exam.total_marks}
            </p>
          </div>
        </div>

        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Section-by-Section Questions */}
        {examBundle.sections.map((sec) => {
          const secQuestions = examBundle.questions
            .filter((q) => q.section_id === sec.section_id)
            .filter((q) => {
              // In Round 1, always show target questions; otherwise collapse objective unless teacher clicked Cross-Check
              if (targetSet?.has(q.question_id)) return true;
              if (isObjectiveType(q.question_type) && !showObjectiveCrossCheck)
                return false;
              return true;
            })
            .sort((a, b) => a.question_number - b.question_number);

          if (secQuestions.length === 0) return null;

          return (
            <div
              key={sec.section_id}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <div className="border-b border-slate-100 pb-3">
                <h4 className="text-base font-bold text-slate-900">
                  {sec.section_title}
                </h4>
                <p className="text-xs text-slate-500">
                  {sec.section_instructions}
                </p>
              </div>

              {secQuestions.map((q) => {
                const studentAns =
                  activeSubmission.answers?.[q.question_id] || "";
                const draft = draftScores[q.question_id];
                if (!draft) return null;

                const isObjective = isObjectiveType(q.question_type);
                const lockedByRound1 =
                  pendingReevalRound?.round === 1 &&
                  !pendingReevalRound.target_question_ids.includes(
                    q.question_id
                  );
                const locked = isDisqualified || lockedByRound1;
                const baselineNet = pendingReevalRound
                  ? roundScore(
                      Number(
                        pendingReevalRound.baseline_scores[q.question_id]
                          ?.net_score ?? 0
                      )
                    )
                  : null;
                const violatedNoDecrease =
                  baselineNet !== null && draft.net_score < baselineNet;

                return (
                  <div
                    key={q.question_id}
                    className={`rounded-xl border p-4 ${
                      pendingReevalRound &&
                      pendingReevalRound.target_question_ids.includes(
                        q.question_id
                      )
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200 bg-slate-50/70"
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                          Q{q.question_number}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          {q.question_type}
                        </span>
                        <span className="rounded bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                          {q.blooms_level}
                        </span>
                        {isObjective && (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Auto-Evaluated
                          </span>
                        )}
                        {lockedByRound1 && (
                          <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            Locked (Not in Round 1 Scope)
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-700">
                        Allocation: +{q.marks}
                        {examBundle.exam.has_negative_marking &&
                        q.negative_marks > 0
                          ? ` / -${q.negative_marks}`
                          : ""}
                      </div>
                    </div>

                    <p className="mb-3 text-sm font-medium text-slate-900">
                      {q.question_text}
                    </p>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <p className="mb-1 text-[11px] font-bold uppercase text-slate-500">
                          Student&apos;s Answer
                        </p>
                        {studentAns.trim() ? (
                          <p className="whitespace-pre-wrap text-sm text-slate-900">
                            {studentAns}
                          </p>
                        ) : (
                          <p className="text-xs italic text-slate-400">
                            (Unanswered / Skipped — 0 marks, no negative
                            penalty)
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <p className="mb-1 text-[11px] font-bold uppercase text-slate-500">
                          Official Answer Key &amp; Rubric
                        </p>
                        <p className="text-xs font-semibold text-emerald-800">
                          Key: {q.answer_key || "—"}
                        </p>
                        {q.rubric && (
                          <p className="mt-1 text-xs text-slate-600">
                            Rubric: {q.rubric}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Teacher Score Override Controls */}
                    <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-emerald-700">
                          Positive Marks (Max {q.marks})
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          max={q.marks}
                          disabled={locked}
                          value={draft.positive_marks}
                          onChange={(e) =>
                            updateDraftQuestion(q.question_id, {
                              positive_marks: Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold disabled:bg-slate-100"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-rose-700">
                          Negative Deduction
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          disabled={locked}
                          value={draft.negative_deduction}
                          onChange={(e) =>
                            updateDraftQuestion(q.question_id, {
                              negative_deduction: Number(e.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold disabled:bg-slate-100"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Status
                        </label>
                        <select
                          disabled={locked}
                          value={draft.status}
                          onChange={(e) =>
                            updateDraftQuestion(q.question_id, {
                              status: e.target
                                .value as QuestionScoreBreakdown["status"],
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-100"
                        >
                          <option value="correct">Correct</option>
                          <option value="partial">Partial</option>
                          <option value="incorrect">Incorrect</option>
                          <option value="skipped">Skipped</option>
                          <option value="pending_review">Pending Review</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Net Question Score
                          {baselineNet !== null ? ` (Min ${baselineNet})` : ""}
                        </label>
                        <div
                          className={`rounded-lg border px-3 py-1.5 text-sm font-extrabold ${
                            violatedNoDecrease
                              ? "border-rose-400 bg-rose-50 text-rose-800"
                              : "border-slate-200 bg-white text-slate-900"
                          }`}
                        >
                          {draft.net_score}
                        </div>
                      </div>

                      {violatedNoDecrease && (
                        <div className="text-xs font-bold text-rose-700 sm:col-span-4">
                          Marks cannot be decreased below baseline ({baselineNet})
                          during re-evaluation.
                        </div>
                      )}

                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Examiner Feedback / Remarks
                        </label>
                        <input
                          type="text"
                          disabled={locked}
                          value={draft.feedback}
                          onChange={(e) =>
                            updateDraftQuestion(q.question_id, {
                              feedback: e.target.value,
                            })
                          }
                          placeholder="Enter remarks for this response..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Exam Submissions &amp; Grading Console
          </h3>
          <p className="text-xs text-slate-500">
            Objective and True/False questions are auto-evaluated automatically.
            Review descriptive scripts, cross-check objective keys if needed,
            and process re-evaluation requests.
          </p>
        </div>
        <select
          value={selectedExamId}
          onChange={(e) => setSelectedExamId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
        >
          <option value="">All Examinations</option>
          {exams.map((ex) => (
            <option key={ex.exam_id} value={ex.exam_id}>
              {ex.subject_code} — {ex.title}
            </option>
          ))}
        </select>
      </div>

      {selectedExam && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Examination Grade Publication ({selectedExam.subject_code})
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  selectedExam.grades_published
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {selectedExam.grades_published
                  ? "Published to Students"
                  : "Not Published Yet"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Grades are published for the entire examination at once (never per
              individual student). Graded scripts:{" "}
              <strong>
                {
                  submissions.filter((s) => s.assignment_status === "Graded")
                    .length
                }{" "}
                / {submissions.length}
              </strong>
              .
            </p>
          </div>

          {selectedExam.grades_published ? (
            <button
              type="button"
              disabled={publishingExam}
              onClick={() => void handlePublishExamination(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {publishingExam ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              Unpublish Exam Grades
            </button>
          ) : (
            <button
              type="button"
              disabled={publishingExam || submissions.length === 0}
              onClick={() => void handlePublishExamination(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {publishingExam ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Megaphone className="h-3.5 w-3.5" />
              )}
              Publish All Grades for Examination
            </button>
          )}
        </div>
      )}

      {!selectedExam && exams.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-900">
          Select a specific examination from the dropdown above to publish all
          grades for that examination at once.
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : submissions.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No submissions found for the selected filter yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Examination</th>
                  <th className="px-4 py-3">Violations</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Re-evaluation</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((sub) => {
                  const re = sub.reevaluation;
                  const hasPendingReeval =
                    !re?.disqualified &&
                    ((re?.current_round === 1 &&
                      re?.round1?.status === "pending") ||
                      (re?.current_round === 2 &&
                        re?.round2?.status === "pending"));

                  return (
                    <tr key={sub.submission_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {sub.student_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          Roll: {sub.student_roll_number}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {sub.exam_title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {sub.subject_code}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {sub.violation_count > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            {sub.violation_count}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {sub.final_score} / {sub.total_marks}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            sub.assignment_status === "Graded"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {sub.assignment_status === "Graded" && (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {sub.assignment_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {re?.disqualified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800">
                            <Ban className="h-3 w-3" />
                            Disqualified
                          </span>
                        ) : hasPendingReeval ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900">
                            <RotateCcw className="h-3 w-3" />
                            Round {re?.current_round} Pending
                          </span>
                        ) : re?.current_round ? (
                          <span className="text-slate-600">
                            Round {re.current_round} Done
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openEvaluation(sub)}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          {hasPendingReeval
                            ? "Review Re-eval"
                            : "Grade / Inspect"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
