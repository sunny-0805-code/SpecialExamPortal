"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ClipboardCheck,
  Edit3,
  GraduationCap,
  Loader2,
  LogOut,
  Plus,
  ShieldPlus,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import ExamBuilder from "@/components/teacher/ExamBuilder";
import AssignExamModal from "@/components/teacher/AssignExamModal";
import StudentManager from "@/components/teacher/StudentManager";
import GradingConsole from "@/components/teacher/GradingConsole";
import TeacherManager from "@/components/teacher/TeacherManager";
import type {
  ExamRecord,
  QuestionRecord,
  SectionRecord,
  SessionUser,
} from "@/types/portal";

interface EnrichedExam extends ExamRecord {
  section_count: number;
  question_count: number;
  assigned_count: number;
  submission_count: number;
}

type TeacherTab = "exams" | "students" | "grading" | "teachers";

export default function TeacherDashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [activeTab, setActiveTab] = useState<TeacherTab>("exams");
  const [exams, setExams] = useState<EnrichedExam[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [builderMode, setBuilderMode] = useState<"closed" | "new" | "edit">(
    "closed"
  );
  const [editingBundle, setEditingBundle] = useState<{
    exam: ExamRecord;
    sections: SectionRecord[];
    questions: QuestionRecord[];
  } | null>(null);

  const [assignModalExam, setAssignModalExam] = useState<EnrichedExam | null>(
    null
  );
  const [gradingExamFilter, setGradingExamFilter] = useState<string | null>(
    null
  );

  async function loadUserAndExams() {
    setLoadingExams(true);
    setError(null);
    try {
      const [meRes, exRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/exams", { cache: "no-store" }),
      ]);
      const meData = await meRes.json();
      setUser(meData.user || null);

      const exData = await exRes.json();
      if (!exRes.ok) {
        setError(exData.error || "Failed to load examinations.");
      } else {
        setExams(exData.exams || []);
      }
    } catch {
      setError("Network error while loading Teacher Portal.");
    } finally {
      setLoadingExams(false);
    }
  }

  useEffect(() => {
    void loadUserAndExams();
  }, []);

  async function handleEditExam(examId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load exam details.");
        return;
      }
      setEditingBundle(data);
      setBuilderMode("edit");
    } catch {
      setError("Network error while loading exam bundle.");
    }
  }

  async function handleDeleteExam(exam: EnrichedExam) {
    if (
      !confirm(
        `Delete "${exam.title}" (${exam.subject_code}) and all its sections, questions, assignments, and submissions?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/exams/${exam.exam_id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to delete exam.");
      } else {
        setBanner(`Deleted examination "${exam.title}".`);
        await loadUserAndExams();
      }
    } catch {
      setError("Network error while deleting exam.");
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/teacher/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white"
            >
              <GraduationCap className="h-6 w-6" />
            </Link>
            <div>
              <h1 className="text-base font-extrabold tracking-wide text-slate-900">
                SPECIAL EXAMINATION PORTAL
              </h1>
              <p className="text-xs text-slate-500">
                Teacher Portal &bull;{" "}
                {user ? `${user.name} (${user.identifier})` : "Faculty Session"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-6">
          {(
            [
              { id: "exams", label: "Examinations & Builder", icon: BookOpen },
              { id: "students", label: "Students & Credentials", icon: Users },
              {
                id: "grading",
                label: "Grading & Evaluation",
                icon: ClipboardCheck,
              },
              { id: "teachers", label: "Teacher Accounts", icon: ShieldPlus },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setBuilderMode("closed");
                }}
                className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition ${
                  active
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {banner && (
          <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {activeTab === "exams" && (
          <>
            {builderMode !== "closed" ? (
              <ExamBuilder
                initialBundle={builderMode === "edit" ? editingBundle : null}
                onCancel={() => {
                  setBuilderMode("closed");
                  setEditingBundle(null);
                }}
                onSaved={() => {
                  setBuilderMode("closed");
                  setEditingBundle(null);
                  setBanner("Examination saved successfully.");
                  void loadUserAndExams();
                }}
              />
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Scheduled Examinations
                    </h2>
                    <p className="text-xs text-slate-500">
                      Create sectioned question papers, configure negative
                      marking, assign students, and monitor submissions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBundle(null);
                      setBuilderMode("new");
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" />
                    Create New Exam
                  </button>
                </div>

                {loadingExams ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading...
                  </div>
                ) : exams.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                    <p className="text-base font-bold text-slate-900">
                      No examinations created yet
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Click &ldquo;Create New Exam&rdquo; to design your first
                      sectioned question paper with answer keys and rubrics.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {exams.map((exam) => (
                      <div
                        key={exam.exam_id}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                              {exam.subject_code}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  exam.grades_published
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-50 text-amber-800"
                                }`}
                              >
                                {exam.grades_published
                                  ? "Grades Published"
                                  : "Results Hidden"}
                              </span>
                              {exam.has_negative_marking && (
                                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                  Negative Marking
                                </span>
                              )}
                            </div>
                          </div>

                          <h3 className="mt-3 text-lg font-bold text-slate-900">
                            {exam.title}
                          </h3>

                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                            <div>
                              <span className="font-semibold">Schedule:</span>{" "}
                              {exam.scheduled_date}
                            </div>
                            <div>
                              <span className="font-semibold">Duration:</span>{" "}
                              {exam.duration_minutes} mins
                            </div>
                            <div>
                              <span className="font-semibold">Paper:</span>{" "}
                              {exam.section_count} Sections &bull;{" "}
                              {exam.question_count} Qs
                            </div>
                            <div>
                              <span className="font-semibold">Total Marks:</span>{" "}
                              {exam.total_marks}
                            </div>
                            <div>
                              <span className="font-semibold">Assigned:</span>{" "}
                              {exam.assigned_count} students
                            </div>
                            <div>
                              <span className="font-semibold">Submissions:</span>{" "}
                              {exam.submission_count}
                            </div>
                          </div>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                          <button
                            type="button"
                            onClick={() => void handleEditExam(exam.exam_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit Paper
                          </button>
                          <button
                            type="button"
                            onClick={() => setAssignModalExam(exam)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Assign Students
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setGradingExamFilter(exam.exam_id);
                              setActiveTab("grading");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            Grade ({exam.submission_count})
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteExam(exam)}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                            title="Delete Exam"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === "students" && <StudentManager />}
        {activeTab === "grading" && (
          <GradingConsole initialExamId={gradingExamFilter} />
        )}
        {activeTab === "teachers" && <TeacherManager />}
      </main>

      {assignModalExam && (
        <AssignExamModal
          examId={assignModalExam.exam_id}
          examTitle={`${assignModalExam.subject_code} — ${assignModalExam.title}`}
          onClose={() => setAssignModalExam(null)}
          onAssigned={() => {
            setAssignModalExam(null);
            setBanner("Student exam assignments saved successfully.");
            void loadUserAndExams();
          }}
        />
      )}
    </div>
  );
}
