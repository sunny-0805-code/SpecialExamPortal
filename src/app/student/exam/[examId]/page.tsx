"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type {
  ExamRecord,
  QuestionRecord,
  SectionRecord,
  SessionUser,
} from "@/types/portal";

const MAX_VIOLATIONS = 2;

function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
      2,
      "0"
    )}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function StrictExamPaperPage({
  params,
}: {
  params: Promise<{ examId: string }>;
}) {
  const { examId } = use(params);

  const [user, setUser] = useState<SessionUser | null>(null);
  const [exam, setExam] = useState<ExamRecord | null>(null);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);

  const [phase, setPhase] = useState<
    "gate" | "active" | "submitting" | "submitted" | "error"
  >("gate");
  const [error, setError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [violationCount, setViolationCount] = useState<number>(0);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [submissionNote, setSubmissionNote] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const answersRef = useRef<Record<string, string>>({});
  const violationCountRef = useRef<number>(0);
  const lastViolationAtRef = useRef<number>(0);
  const submittingRef = useRef<boolean>(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setUser(d.user || null))
      .catch(() => {});
  }, []);

  const submitExamPaper = useCallback(
    async (reason: string) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setPhase("submitting");

      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
        const res = await fetch(`/api/student/exams/${examId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: answersRef.current,
            violation_count: violationCountRef.current,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to submit examination.");
          setPhase("error");
          submittingRef.current = false;
        } else {
          setSubmissionNote(
            `${reason} Reference ID: ${data.submission_id} (${new Date(
              data.submitted_at
            ).toLocaleString()})`
          );
          setPhase("submitted");
        }
      } catch {
        setError("Network error while submitting examination.");
        setPhase("error");
        submittingRef.current = false;
      }
    },
    [examId]
  );

  async function beginExamination() {
    setError(null);
    try {
      // Request fullscreen on user gesture before loading active paper
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
        setIsFullscreen(Boolean(document.fullscreenElement));
      }

      const res = await fetch(`/api/student/exams/${examId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: getLocalTodayIso() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Cannot start this examination.");
        setPhase("error");
        return;
      }

      setExam(data.exam);
      setSections(data.sections || []);
      setQuestions(data.questions || []);
      setSecondsLeft(Math.max(60, Number(data.exam.duration_minutes || 60) * 60));
      setPhase("active");
    } catch {
      setError("Failed to start examination.");
      setPhase("error");
    }
  }

  // Countdown Timer & Auto-Submit at 00:00
  useEffect(() => {
    if (phase !== "active") return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void submitExamPaper(
            "Time expired (00:00). Examination automatically locked and submitted."
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, submitExamPaper]);

  // Anti-Cheating Lockdown: Tab switch, window blur, fullscreen exit, contextmenu & shortcuts
  useEffect(() => {
    if (phase !== "active") return;

    const recordViolation = (reason: string) => {
      if (submittingRef.current) return;
      const now = Date.now();
      // Debounce simultaneous blur + visibilitychange + fullscreenchange events
      if (now - lastViolationAtRef.current < 1200) return;
      lastViolationAtRef.current = now;

      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;
      setViolationCount(nextCount);

      if (nextCount >= MAX_VIOLATIONS) {
        setWarningBanner(
          `PROCTORING VIOLATION ${nextCount}/${MAX_VIOLATIONS}: ${reason}. Auto-submitting examination immediately.`
        );
        void submitExamPaper(
          `Auto-submitted due to ${nextCount} lockdown/tab-switch violations (${reason}).`
        );
      } else {
        setWarningBanner(
          `WARNING (${nextCount}/${MAX_VIOLATIONS}): ${reason}. One more violation will automatically submit your examination.`
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordViolation("Tab switch or browser minimized");
      }
    };

    const onWindowBlur = () => {
      recordViolation("Window focus lost");
    };

    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        recordViolation("Exited fullscreen examination mode");
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (
        (e.ctrlKey || e.metaKey) &&
        ["c", "v", "x", "a", "f", "g", "p", "u", "s"].includes(key)
      ) {
        e.preventDefault();
        return;
      }
      if (key === "f3" || key === "f12" || key === "printscreen") {
        e.preventDefault();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("cut", onClipboard);
    document.addEventListener("paste", onClipboard);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("cut", onClipboard);
      document.removeEventListener("paste", onClipboard);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [phase, submitExamPaper]);

  // Classic White Paper Styling across ALL phases of the exam route
  return (
    <div
      className="official-exam-paper min-h-screen"
      style={{
        backgroundColor: "#FFFFFF",
        color: "#000000",
        fontFamily: '"Times New Roman", Times, Georgia, serif',
      }}
    >
      {phase === "gate" && (
        <div
          className="mx-auto max-w-3xl px-8 py-12"
          style={{ backgroundColor: "#FFFFFF", color: "#000000" }}
        >
          <div
            className="p-8"
            style={{
              border: "2px solid #000000",
              backgroundColor: "#FFFFFF",
              color: "#000000",
            }}
          >
            <h1 className="text-center text-2xl font-bold uppercase tracking-wider">
              SPECIAL EXAMINATION PORTAL
            </h1>
            <p className="mt-1 text-center text-sm">
              Official Proctored Examination Rules &amp; Declaration
            </p>
            <hr className="my-5" style={{ borderColor: "#000000" }} />

            <p className="mb-3 text-base font-bold">
              Candidate: {user?.name || "Student"}{" "}
              {user?.roll_number ? `(Roll No: ${user.roll_number})` : ""}
            </p>

            <ol className="list-decimal space-y-2 pl-6 text-sm leading-relaxed">
              <li>
                Clicking <strong>Begin Examination</strong> enters Fullscreen
                Lockdown Mode and starts the strict countdown timer.
              </li>
              <li>
                Do <strong>not</strong> switch browser tabs, minimize the
                window, exit fullscreen, or click outside the examination sheet.
                After <strong>{MAX_VIOLATIONS} violations</strong>, your
                examination will be automatically submitted.
              </li>
              <li>
                Text selection, right-click context menus, copy/paste, and
                browser search shortcuts are strictly disabled.
              </li>
              <li>
                For MCQ and True/False questions under negative marking, use{" "}
                <strong>Clear Selection</strong> if you wish to leave a question
                unanswered for 0 marks without penalty.
              </li>
            </ol>

            <div className="mt-8 flex items-center justify-between">
              <Link
                href="/student"
                className="px-4 py-2 text-sm font-bold underline"
                style={{ color: "#000000" }}
              >
                &larr; Return to Student Dashboard
              </Link>
              <button
                type="button"
                onClick={() => void beginExamination()}
                className="cursor-pointer px-6 py-2.5 text-sm font-bold uppercase"
                style={{
                  backgroundColor: "#000000",
                  color: "#FFFFFF",
                  border: "1px solid #000000",
                }}
              >
                Begin Examination
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className="mx-auto max-w-2xl px-8 py-16">
          <div
            className="p-8"
            style={{ border: "2px solid #000000", backgroundColor: "#FFFFFF" }}
          >
            <h1 className="text-center text-xl font-bold uppercase">
              SPECIAL EXAMINATION PORTAL
            </h1>
            <p className="mt-4 text-center text-base">{error}</p>
            <div className="mt-6 text-center">
              <Link
                href="/student"
                className="inline-block px-5 py-2 text-sm font-bold"
                style={{
                  border: "1px solid #000000",
                  backgroundColor: "#FFFFFF",
                  color: "#000000",
                }}
              >
                Return to Student Dashboard
              </Link>
            </div>
          </div>
        </div>
      )}

      {phase === "submitting" && (
        <div className="mx-auto max-w-2xl px-8 py-20 text-center">
          <div
            className="p-8"
            style={{ border: "2px solid #000000", backgroundColor: "#FFFFFF" }}
          >
            <h1 className="text-xl font-bold uppercase">
              SPECIAL EXAMINATION PORTAL
            </h1>
            <p className="mt-4 text-base">
              Recording and locking your official examination script... Please
              do not close this window.
            </p>
          </div>
        </div>
      )}

      {phase === "submitted" && (
        <div className="mx-auto max-w-2xl px-8 py-16">
          <div
            className="p-8"
            style={{ border: "2px solid #000000", backgroundColor: "#FFFFFF" }}
          >
            <h1 className="text-center text-2xl font-bold uppercase">
              SPECIAL EXAMINATION PORTAL
            </h1>
            <p className="mt-2 text-center text-sm uppercase">
              Official Submission Receipt
            </p>
            <hr className="my-5" style={{ borderColor: "#000000" }} />
            <p className="text-base leading-relaxed">
              Your examination script has been formally submitted and recorded.
            </p>
            <p className="mt-2 text-sm">{submissionNote}</p>
            <p className="mt-2 text-sm">
              Recorded Proctoring Violations: <strong>{violationCount}</strong>
            </p>
            <div className="mt-8 text-center">
              <Link
                href="/student"
                className="inline-block px-6 py-2.5 text-sm font-bold uppercase"
                style={{
                  backgroundColor: "#000000",
                  color: "#FFFFFF",
                  border: "1px solid #000000",
                }}
              >
                Return to Student Dashboard
              </Link>
            </div>
          </div>
        </div>
      )}

      {phase === "active" && exam && (
        <div
          className="mx-auto max-w-4xl px-6 py-6"
          style={{ backgroundColor: "#FFFFFF", color: "#000000" }}
        >
          {/* Sticky Official University Header & Timer */}
          <div
            className="sticky top-0 z-30 mb-6 pb-4 pt-2"
            style={{
              backgroundColor: "#FFFFFF",
              borderBottom: "2px solid #000000",
            }}
          >
            <div className="text-center">
              <h1 className="text-2xl font-bold uppercase tracking-wider">
                SPECIAL EXAMINATION PORTAL
              </h1>
              <h2 className="mt-1 text-lg font-bold">
                {exam.subject_code}: {exam.title}
              </h2>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <span>
                  <strong>Candidate:</strong> {user?.name || "Student"}
                </span>
                {user?.roll_number && (
                  <span className="ml-4">
                    <strong>Roll No.:</strong> {user.roll_number}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <span>
                  <strong>Max Marks:</strong> {exam.total_marks}
                </span>
                <span>
                  <strong>Violations:</strong> {violationCount}/{MAX_VIOLATIONS}
                </span>
                <span
                  className="px-3 py-1 text-base font-bold"
                  style={{ border: "2px solid #000000" }}
                >
                  TIME REMAINING: {formatCountdown(secondsLeft)}
                </span>
              </div>
            </div>

            {!isFullscreen && (
              <div
                className="mt-3 flex items-center justify-between px-3 py-2 text-xs"
                style={{ border: "1px solid #000000", backgroundColor: "#FFFFFF" }}
              >
                <span>
                  Fullscreen mode is required during the examination.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    document.documentElement
                      .requestFullscreen?.()
                      .catch(() => {});
                  }}
                  className="cursor-pointer px-3 py-1 font-bold underline"
                >
                  Re-enter Fullscreen
                </button>
              </div>
            )}

            {warningBanner && (
              <div
                className="mt-3 px-4 py-2 text-sm font-bold"
                style={{
                  border: "2px solid #000000",
                  backgroundColor: "#FFFFFF",
                  color: "#000000",
                }}
              >
                {warningBanner}
              </div>
            )}
          </div>

          {/* Question Paper Body */}
          <div className="space-y-10">
            {sections.map((section) => {
              const secQuestions = questions
                .filter((q) => q.section_id === section.section_id)
                .sort((a, b) => a.question_number - b.question_number);

              return (
                <section key={section.section_id} className="space-y-6">
                  <div
                    className="pb-2"
                    style={{ borderBottom: "1px solid #000000" }}
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="text-lg font-bold uppercase">
                        {section.section_title}
                      </h3>
                      <span className="text-sm font-bold">
                        [Section Total: {section.section_total_marks} Marks]
                      </span>
                    </div>
                    {section.section_instructions && (
                      <p className="official-exam-question-text mt-1 text-sm italic">
                        Instructions: {section.section_instructions}
                      </p>
                    )}
                  </div>

                  <div className="space-y-6">
                    {secQuestions.map((q) => {
                      const currentAnswer = answers[q.question_id] || "";
                      const markLabel =
                        exam.has_negative_marking && q.negative_marks > 0
                          ? `[+${q.marks} / -${q.negative_marks} Marks]`
                          : `[+${q.marks} Marks]`;

                      return (
                        <div
                          key={q.question_id}
                          className="pb-5"
                          style={{ borderBottom: "1px dotted #000000" }}
                        >
                          <div className="flex items-start justify-between gap-6">
                            <p className="official-exam-question-text text-base leading-relaxed">
                              <strong>Q{q.question_number}.</strong>{" "}
                              {q.question_text}
                            </p>
                            <span className="official-exam-question-text shrink-0 whitespace-nowrap text-sm font-bold">
                              {markLabel}
                            </span>
                          </div>

                          {/* Inline Answering Area Directly Underneath Question */}
                          <div className="mt-3 pl-6">
                            {(q.question_type === "MCQ" ||
                              q.question_type === "True/False") && (
                              <div className="space-y-2">
                                {(q.question_type === "True/False"
                                  ? ["True", "False"]
                                  : q.options
                                ).map((opt, idx) => (
                                  <label
                                    key={`${q.question_id}-${idx}`}
                                    className="official-exam-question-text flex cursor-pointer items-center gap-2.5 text-sm"
                                  >
                                    <input
                                      type="radio"
                                      name={`q-${q.question_id}`}
                                      value={opt}
                                      checked={currentAnswer === opt}
                                      onChange={() =>
                                        setAnswers((prev) => ({
                                          ...prev,
                                          [q.question_id]: opt,
                                        }))
                                      }
                                      style={{ accentColor: "#000000" }}
                                    />
                                    <span>
                                      {q.question_type === "MCQ"
                                        ? `(${String.fromCharCode(97 + idx)}) `
                                        : ""}
                                      {opt}
                                    </span>
                                  </label>
                                ))}

                                <div className="pt-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAnswers((prev) => {
                                        const next = { ...prev };
                                        delete next[q.question_id];
                                        return next;
                                      })
                                    }
                                    className="cursor-pointer px-2.5 py-0.5 text-xs underline"
                                    style={{
                                      backgroundColor: "#FFFFFF",
                                      color: "#000000",
                                      border: "1px solid #000000",
                                    }}
                                  >
                                    Clear Selection
                                  </button>
                                </div>
                              </div>
                            )}

                            {q.question_type === "Fill in the Blanks" && (
                              <input
                                type="text"
                                value={currentAnswer}
                                onChange={(e) =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [q.question_id]: e.target.value,
                                  }))
                                }
                                placeholder="Write your answer here..."
                                className="w-full max-w-md px-3 py-1.5 text-sm outline-none"
                                style={{
                                  border: "1px solid #000000",
                                  backgroundColor: "#FFFFFF",
                                  color: "#000000",
                                }}
                              />
                            )}

                            {(q.question_type === "Short Answer" ||
                              q.question_type === "Long Answer") && (
                              <textarea
                                rows={q.question_type === "Long Answer" ? 8 : 4}
                                value={currentAnswer}
                                onChange={(e) =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [q.question_id]: e.target.value,
                                  }))
                                }
                                placeholder="Write your answer in the space provided..."
                                className="w-full p-3 text-sm leading-relaxed outline-none"
                                style={{
                                  border: "1px solid #000000",
                                  backgroundColor: "#FFFFFF",
                                  color: "#000000",
                                }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Bloom's Taxonomy Summary Table at End of Question Paper */}
          {questions.length > 0 && (
            <div className="official-exam-question-text mt-10">
              <h3 className="mb-3 text-base font-bold uppercase">
                Bloom&apos;s Taxonomy Mapping
              </h3>
              <table
                className="w-full border-collapse text-left text-sm"
                style={{
                  border: "1px solid #000000",
                  backgroundColor: "#FFFFFF",
                  color: "#000000",
                }}
              >
                <thead>
                  <tr style={{ borderBottom: "1px solid #000000" }}>
                    <th
                      className="px-3 py-2 font-bold"
                      style={{ borderRight: "1px solid #000000" }}
                    >
                      Question
                    </th>
                    <th className="px-3 py-2 font-bold">
                      Bloom&apos;s Taxonomy (BT)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...questions]
                    .sort((a, b) => a.question_number - b.question_number)
                    .map((q) => (
                      <tr
                        key={`bt-${q.question_id}`}
                        style={{ borderTop: "1px solid #000000" }}
                      >
                        <td
                          className="px-3 py-1.5 font-bold"
                          style={{ borderRight: "1px solid #000000" }}
                        >
                          Q{q.question_number}
                        </td>
                        <td className="px-3 py-1.5">{q.blooms_level}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Official Footer & Manual Submit */}
          <div
            className="mt-10 flex flex-wrap items-center justify-between gap-4 pt-6"
            style={{ borderTop: "2px solid #000000" }}
          >
            <p className="text-sm">
              Answered{" "}
              <strong>
                {
                  Object.values(answers).filter((v) => v && v.trim().length > 0)
                    .length
                }
              </strong>{" "}
              of <strong>{questions.length}</strong> questions.
            </p>
            <button
              type="button"
              onClick={() => {
                if (
                  confirm(
                    "Submit your examination script now? You cannot edit answers after submission."
                  )
                ) {
                  void submitExamPaper(
                    "Submitted manually by candidate prior to timer expiry."
                  );
                }
              }}
              className="cursor-pointer px-6 py-2.5 text-sm font-bold uppercase"
              style={{
                backgroundColor: "#000000",
                color: "#FFFFFF",
                border: "1px solid #000000",
              }}
            >
              Submit Official Examination
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
