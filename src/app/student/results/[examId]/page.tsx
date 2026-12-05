"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  RotateCcw,
} from "lucide-react";
import type {
  ExamRecord,
  QuestionRecord,
  QuestionScoreBreakdown,
  ReevaluationState,
  SectionRecord,
} from "@/types/portal";

interface ResultPayload {
  exam: ExamRecord;
  sections: SectionRecord[];
  questions: QuestionRecord[];
  is_purely_objective: boolean;
  submission: {
    submission_id: string;
    answers: Record<string, string>;
    scores: Record<string, QuestionScoreBreakdown>;
    final_score: number;
    feedback: Record<string, string>;
    reevaluation?: ReevaluationState;
    violation_count: number;
    submitted_at: string;
  };
  totals: {
    rawTotal: number;
    finalScore: number;
    totalPositive: number;
    totalNegativeDeductions: number;
  };
}

export default function StudentResultScorecardPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = use(params);
  const [data, setData] = useState<ResultPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedR1Ids, setSelectedR1Ids] = useState<Set<string>>(new Set());
  const [r1Reason, setR1Reason] = useState("");
  const [r2Reason, setR2Reason] = useState("");
  const [submittingReeval, setSubmittingReeval] = useState(false);
  const [reevalMessage, setReevalMessage] = useState<string | null>(null);
  const [reevalError, setReevalError] = useState<string | null>(null);

  const loadScorecard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/student/results/${examId}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to load examination scorecard.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading scorecard.");
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadScorecard();
  }, [loadScorecard]);

  const decreasedMarkQuestions = useMemo(() => {
    if (!data) return [];
    return data.questions
      .filter((q) => {
        const net = data.submission.scores?.[q.question_id]?.net_score ?? 0;
        return net < q.marks;
      })
      .sort((a, b) => a.question_number - b.question_number);
  }, [data]);

  function toggleR1Question(qId: string) {
    setSelectedR1Ids((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  }

  async function submitReevalAction(
    action: "apply_round_1" | "accept_round_1" | "apply_round_2"
  ) {
    setSubmittingReeval(true);
    setReevalError(null);
    setReevalMessage(null);
    try {
      const res = await fetch(`/api/student/results/${examId}/reevaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "apply_round_1"
            ? {
                action,
                target_question_ids: Array.from(selectedR1Ids),
                reason: r1Reason,
              }
            : action === "apply_round_2"
              ? { action, reason: r2Reason }
              : { action }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setReevalError(json.error || "Re-evaluation request failed.");
      } else {
        setReevalMessage(
          action === "apply_round_1"
            ? "Round 1 re-evaluation request submitted for the selected decreased-mark questions."
            : action === "apply_round_2"
              ? "Round 2 whole-paper re-evaluation request submitted."
              : "Round 1 re-evaluation outcome accepted."
        );
        await loadScorecard();
      }
    } catch {
      setReevalError("Network error while submitting re-evaluation request.");
    } finally {
      setSubmittingReeval(false);
    }
  }

  const reeval = data?.submission.reevaluation;
  const isDisqualified = Boolean(reeval?.disqualified);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <BookOpenCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-wide text-slate-900">
                SPECIAL EXAMINATION PORTAL
              </h1>
              <p className="text-xs text-slate-500">
                Official Published Examination Scorecard
              </p>
            </div>
          </div>
          <Link
            href="/student"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Student Dashboard
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {loading ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-medium text-rose-800">
            {error || "Result not available."}
          </div>
        ) : (
          <div className="space-y-6">
            {isDisqualified && (
              <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-6 text-rose-950">
                <div className="flex items-center gap-2 text-lg font-extrabold">
                  <Ban className="h-5 w-5 text-rose-700" />
                  EXAMINATION PAPER DISQUALIFIED / CANCELLED
                </div>
                <p className="mt-2 text-sm">
                  Reason: <strong>{reeval?.disqualification_reason}</strong>
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                    {data.exam.subject_code}
                  </span>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900">
                    {data.exam.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Submitted:{" "}
                    {new Date(data.submission.submitted_at).toLocaleString()} |
                    Violations Logged: {data.submission.violation_count}
                  </p>
                </div>

                <div
                  className={`rounded-2xl border px-6 py-4 text-right ${
                    isDisqualified
                      ? "border-rose-200 bg-rose-50"
                      : "border-emerald-200 bg-emerald-50"
                  }`}
                >
                  <p
                    className={`text-xs font-semibold uppercase ${
                      isDisqualified ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    Final Score
                  </p>
                  <p
                    className={`text-3xl font-black ${
                      isDisqualified ? "text-rose-900" : "text-emerald-950"
                    }`}
                  >
                    {isDisqualified
                      ? `0 / ${data.exam.total_marks} (Cancelled)`
                      : `${data.totals.finalScore} / ${data.exam.total_marks}`}
                  </p>
                </div>
              </div>

              {!isDisqualified && (
                <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Total Positive Marks
                    </p>
                    <p className="text-lg font-bold text-emerald-700">
                      +{data.totals.totalPositive}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Negative Deductions
                    </p>
                    <p className="text-lg font-bold text-rose-700">
                      -{data.totals.totalNegativeDeductions}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Raw Net Score
                    </p>
                    <p className="text-lg font-bold text-slate-900">
                      {data.totals.rawTotal}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Re-evaluation Portal Section */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-5 w-5 text-indigo-600" />
                  <h3 className="text-base font-bold text-slate-900">
                    Paper Re-evaluation (2-Round Process)
                  </h3>
                </div>
              </div>

              {reevalMessage && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                  {reevalMessage}
                </div>
              )}
              {reevalError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                  {reevalError}
                </div>
              )}

              {data.is_purely_objective ? (
                <p className="mt-4 text-sm text-slate-600">
                  Re-evaluation is not enabled for purely objective
                  examinations.
                </p>
              ) : isDisqualified ? (
                <p className="mt-4 text-sm font-semibold text-rose-700">
                  Re-evaluation is unavailable because this paper has been
                  disqualified/cancelled.
                </p>
              ) : (
                <div className="mt-4 space-y-5">
                  {/* Round 1 Apply Form (only when current_round === 0) */}
                  {(!reeval || reeval.current_round === 0) && (
                    <div className="space-y-4">
                      {decreasedMarkQuestions.length === 0 ? (
                        <p className="text-sm text-emerald-700">
                          You received full marks on every question. No
                          decreased-mark areas require re-evaluation.
                        </p>
                      ) : (
                        <>
                          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                            <p className="flex items-center gap-1.5 font-bold">
                              <AlertTriangle className="h-4 w-4 text-amber-700" />
                              Round 1 Policy &amp; Academic Integrity Notice
                            </p>
                            <p className="mt-1">
                              Round 1 evaluates{" "}
                              <strong>decreased-mark areas only</strong>. State
                              strictly academic/rubric-based reasons for why a
                              mark increase is warranted. Appeals containing
                              pleading, begging, or requests for unjustified mark
                              increases may result in{" "}
                              <strong>
                                disqualification/cancellation of your entire
                                paper
                              </strong>
                              .
                            </p>
                          </div>

                          <div>
                            <p className="mb-2 text-xs font-bold uppercase text-slate-600">
                              Select Decreased-Mark Question(s) for Round 1
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {decreasedMarkQuestions.map((q) => {
                                const sc =
                                  data.submission.scores?.[q.question_id];
                                return (
                                  <label
                                    key={q.question_id}
                                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100"
                                  >
                                    <span className="flex items-center gap-2 font-semibold text-slate-800">
                                      <input
                                        type="checkbox"
                                        checked={selectedR1Ids.has(
                                          q.question_id
                                        )}
                                        onChange={() =>
                                          toggleR1Question(q.question_id)
                                        }
                                      />
                                      Q{q.question_number} ({q.question_type})
                                    </span>
                                    <span className="font-bold text-slate-700">
                                      {sc?.net_score ?? 0} / {q.marks}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                              Academic Reason for Mark Increase (No pleading /
                              unjustified appeals)
                            </label>
                            <textarea
                              rows={3}
                              value={r1Reason}
                              onChange={(e) => setR1Reason(e.target.value)}
                              placeholder="Specify which key points/steps in your answer match the rubric..."
                              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={submittingReeval}
                            onClick={() =>
                              void submitReevalAction("apply_round_1")
                            }
                            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            {submittingReeval && (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            )}
                            Apply for Round 1 Re-evaluation
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Round 1 Summary */}
                  {reeval?.round1 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Round 1 (Decreased-Mark Areas)
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                            reeval.round1.status === "completed"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {reeval.round1.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Your Stated Reason: {reeval.round1.reason}
                      </p>
                      {reeval.round1.status === "completed" && (
                        <div className="mt-2 space-y-1 text-xs">
                          <p>
                            Score Change:{" "}
                            <strong>
                              {reeval.round1.baseline_final_score}
                            </strong>{" "}
                            &rarr;{" "}
                            <strong>
                              {reeval.round1.updated_final_score}
                            </strong>
                          </p>
                          {reeval.round1.teacher_note && (
                            <p className="text-slate-700">
                              Teacher Remarks: {reeval.round1.teacher_note}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Round 2 Opt-in Gate: only after Round 1 completed & not accepted */}
                      {reeval.round1.status === "completed" &&
                        !reeval.round1_accepted &&
                        !reeval.round2 && (
                          <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
                            <p className="text-xs font-bold text-slate-800">
                              Are you satisfied with the Round 1 outcome? Only
                              if unsatisfactory may you opt in for Round 2
                              (whole paper re-evaluation).
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={submittingReeval}
                                onClick={() =>
                                  void submitReevalAction("accept_round_1")
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Satisfied — Accept Round 1 Result
                              </button>
                            </div>

                            <div className="rounded-xl border border-amber-200 bg-white p-3">
                              <label className="mb-1 block text-xs font-bold text-slate-700">
                                Not Satisfactory? Enter Academic Reason for
                                Round 2 (Whole Paper Re-evaluation)
                              </label>
                              <textarea
                                rows={2}
                                value={r2Reason}
                                onChange={(e) => setR2Reason(e.target.value)}
                                placeholder="Provide academic justification for whole-paper review (no pleading/unjustified appeals)..."
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={submittingReeval}
                                onClick={() =>
                                  void submitReevalAction("apply_round_2")
                                }
                                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                              >
                                {submittingReeval && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                )}
                                Opt In for Round 2 (Whole Paper)
                              </button>
                            </div>
                          </div>
                        )}

                      {reeval.round1_accepted && (
                        <p className="mt-2 text-xs font-semibold text-emerald-700">
                          Round 1 outcome accepted.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Round 2 Summary */}
                  {reeval?.round2 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Round 2 (Whole Paper Re-evaluation)
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                            reeval.round2.status === "completed"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {reeval.round2.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Your Stated Reason: {reeval.round2.reason}
                      </p>
                      {reeval.round2.status === "completed" && (
                        <div className="mt-2 space-y-1 text-xs">
                          <p>
                            Score Change:{" "}
                            <strong>
                              {reeval.round2.baseline_final_score}
                            </strong>{" "}
                            &rarr;{" "}
                            <strong>
                              {reeval.round2.updated_final_score}
                            </strong>
                          </p>
                          {reeval.round2.teacher_note && (
                            <p className="text-slate-700">
                              Teacher Remarks: {reeval.round2.teacher_note}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {data.sections.map((sec) => {
              const secQuestions = data.questions
                .filter((q) => q.section_id === sec.section_id)
                .sort((a, b) => a.question_number - b.question_number);

              return (
                <div
                  key={sec.section_id}
                  className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-base font-bold text-slate-900">
                      {sec.section_title}
                    </h3>
                    {sec.section_instructions && (
                      <p className="text-xs text-slate-500">
                        {sec.section_instructions}
                      </p>
                    )}
                  </div>

                  {secQuestions.map((q) => {
                    const ans = data.submission.answers?.[q.question_id] || "";
                    const score = data.submission.scores?.[q.question_id];
                    const feedback =
                      score?.feedback ||
                      data.submission.feedback?.[q.question_id] ||
                      "";

                    return (
                      <div
                        key={q.question_id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                              Q{q.question_number}
                            </span>
                            <span className="text-xs font-semibold text-slate-600">
                              {q.question_type}
                            </span>
                            {score && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                  score.status === "correct"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : score.status === "incorrect"
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {score.status}
                              </span>
                            )}
                          </div>

                          <div className="text-xs font-bold text-slate-900">
                            {score ? (
                              <span>
                                +{score.positive_marks} / -
                                {score.negative_deduction} &rarr; Net{" "}
                                {score.net_score} / {q.marks}
                              </span>
                            ) : (
                              <span>Max {q.marks} Marks</span>
                            )}
                          </div>
                        </div>

                        <p className="mb-3 text-sm font-medium text-slate-900">
                          {q.question_text}
                        </p>

                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="rounded-lg border border-slate-200 bg-white p-3">
                            <p className="mb-1 text-[11px] font-bold uppercase text-slate-500">
                              Your Answer
                            </p>
                            {ans.trim() ? (
                              <p className="whitespace-pre-wrap text-sm text-slate-900">
                                {ans}
                              </p>
                            ) : (
                              <p className="text-xs italic text-slate-400">
                                (Unanswered / Skipped — 0 marks)
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-white p-3">
                            <p className="mb-1 text-[11px] font-bold uppercase text-slate-500">
                              Official Answer Key &amp; Examiner Remarks
                            </p>
                            <p className="text-xs font-semibold text-emerald-800">
                              Key: {q.answer_key || "—"}
                            </p>
                            {feedback && (
                              <p className="mt-1.5 text-xs text-slate-700">
                                Remarks: {feedback}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
