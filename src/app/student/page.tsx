"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Award,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Loader2,
  LogOut,
  PlayCircle,
} from "lucide-react";
import type {
  ExamAssignmentRecord,
  ExamRecord,
  ParsedExamSchedule,
  SessionUser,
} from "@/types/portal";

interface TodayExamItem {
  assignment: ExamAssignmentRecord;
  exam: ExamRecord;
  schedule: ParsedExamSchedule;
  submitted_at: string | null;
  violation_count: number | null;
}

interface PublishedResultItem {
  exam: ExamRecord;
  assignment: ExamAssignmentRecord;
  final_score: number;
  violation_count: number;
  submitted_at: string;
  disqualified?: boolean;
  reeval_round?: 0 | 1 | 2;
}

function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function StudentDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [today, setToday] = useState(getLocalTodayIso());
  const [exams, setExams] = useState<TodayExamItem[]>([]);
  const [publishedResults, setPublishedResults] = useState<
    PublishedResultItem[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      const localDate = getLocalTodayIso();
      setToday(localDate);
      try {
        const [meRes, exRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch(`/api/student/exams?date=${encodeURIComponent(localDate)}`, {
            cache: "no-store",
          }),
        ]);
        const meData = await meRes.json();
        setUser(meData.user || null);

        const exData = await exRes.json();
        if (!exRes.ok) {
          setError(exData.error || "Failed to load today's examinations.");
        } else {
          setExams(exData.exams || []);
          setPublishedResults(exData.publishedResults || []);
        }
      } catch {
        setError("Network error while loading Student Portal.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/student/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <BookOpenCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-wide text-slate-900">
                SPECIAL EXAMINATION PORTAL
              </h1>
              <p className="text-xs text-slate-500">
                Student Portal &bull;{" "}
                {user
                  ? `${user.name} (Roll: ${user.roll_number || user.identifier})`
                  : "Examinee Session"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-6 py-8">
        <div>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Today&apos;s Scheduled Examinations
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                <CalendarDays className="h-4 w-4 text-slate-500" />
                Current Date: <strong>{today}</strong>
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading...
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <p className="text-base font-bold text-slate-900">
                No Examinations Scheduled for Today ({today})
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Only examinations assigned to your Login ID for today&apos;s date
                appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {exams.map(({ assignment, exam, schedule, submitted_at }) => {
                const isDone =
                  assignment.status === "Submitted" ||
                  assignment.status === "Graded" ||
                  Boolean(submitted_at);

                return (
                  <div
                    key={assignment.assignment_id}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                            {exam.subject_code}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              isDone
                                ? "bg-emerald-100 text-emerald-800"
                                : assignment.status === "In-Progress"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isDone
                              ? exam.grades_published
                                ? "Submitted (Grades Published)"
                                : "Submitted (Results Pending)"
                              : assignment.status}
                          </span>
                        </div>

                        <h3 className="mt-3 text-xl font-bold text-slate-900">
                          {exam.title}
                        </h3>

                        <div className="mt-3 flex flex-wrap items-center gap-5 text-sm text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-4 w-4 text-slate-500" />
                            Duration:{" "}
                            <strong>{exam.duration_minutes} minutes</strong>
                          </span>
                          <span>
                            Total Marks: <strong>{exam.total_marks}</strong>
                          </span>
                          {schedule.startTime && (
                            <span>
                              Window:{" "}
                              <strong>
                                {schedule.startTime}
                                {schedule.endTime ? ` - ${schedule.endTime}` : ""}
                              </strong>
                            </span>
                          )}
                        </div>

                        {exam.has_negative_marking ? (
                          <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                            <AlertCircle className="h-4 w-4 text-amber-700" />
                            Negative Marking Notice: Wrong answers carry
                            negative deductions. Leave unanswered (or use Clear
                            Selection) for 0 marks.
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500">
                            No negative marking for this examination.
                          </p>
                        )}
                      </div>

                      <div className="flex items-center">
                        {isDone ? (
                          exam.grades_published ? (
                            <Link
                              href={`/student/results/${exam.exam_id}`}
                              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                            >
                              <FileBarChart2 className="h-4 w-4" />
                              View Published Grade
                            </Link>
                          ) : (
                            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4" />
                              Submitted
                            </div>
                          )
                        ) : (
                          <Link
                            href={`/student/exam/${exam.exam_id}`}
                            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
                          >
                            <PlayCircle className="h-4 w-4" />
                            {assignment.status === "In-Progress"
                              ? "Resume Exam"
                              : "Start Exam"}
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Published Examination Results */}
        <div>
          <div className="mb-4 flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">
              Published Examination Results
            </h2>
          </div>

          {loading ? null : publishedResults.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No published examination grades available yet. Results appear here
              once your teacher publishes the grades for an examination.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {publishedResults.map((res) => (
                <div
                  key={res.exam.exam_id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                        {res.exam.subject_code}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          res.disqualified
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {res.disqualified
                          ? "Paper Disqualified"
                          : res.reeval_round
                            ? `Grades Published (Re-eval R${res.reeval_round})`
                            : "Grades Published"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-lg font-bold text-slate-900">
                      {res.exam.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Exam Date: {res.exam.scheduled_date}
                    </p>
                    <div
                      className={`mt-4 rounded-xl border px-4 py-3 ${
                        res.disqualified
                          ? "border-rose-200 bg-rose-50"
                          : "border-emerald-200 bg-emerald-50"
                      }`}
                    >
                      <p
                        className={`text-[11px] font-semibold uppercase ${
                          res.disqualified ? "text-rose-700" : "text-emerald-700"
                        }`}
                      >
                        {res.disqualified ? "Status" : "Final Score"}
                      </p>
                      <p
                        className={`text-2xl font-extrabold ${
                          res.disqualified
                            ? "text-rose-900"
                            : "text-emerald-950"
                        }`}
                      >
                        {res.disqualified
                          ? "CANCELLED / DISQUALIFIED"
                          : `${res.final_score} / ${res.exam.total_marks}`}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3">
                    <Link
                      href={`/student/results/${res.exam.exam_id}`}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      <FileBarChart2 className="h-4 w-4" />
                      View Question-by-Question Scorecard
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
