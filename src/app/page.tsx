import Link from "next/link";
import {
  BookOpenCheck,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-wide text-slate-900">
                SPECIAL EXAMINATION PORTAL
              </h1>
              <p className="text-xs text-slate-500">
                Role-Based Online Assessment &amp; Examination Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/teacher/login"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Teacher Login
            </Link>
            <Link
              href="/student/login"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Student Login
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12">
        <section className="mb-12 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-xs">
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            Official Examination Platform
          </div>
          <h2 className="text-4xl font-black tracking-tight text-slate-900 sm:text-5xl">
            SPECIAL EXAMINATION PORTAL
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600">
            A secure, dual-portal online examination platform for academic
            institutions. Build sectioned question papers with Bloom&apos;s
            Taxonomy and negative marking, deliver lockdown white-paper exams,
            and evaluate scripts with manual teacher correction.
          </p>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 shadow-sm transition hover:shadow-md">
            <div>
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <UserCheck className="h-6 w-6" />
              </div>
              <h3 className="text-2xl font-bold text-slate-900">
                Teacher Portal
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Create structured multi-section exams, set positive and negative
                mark schemes, tag Bloom&apos;s Taxonomy levels, register
                students individually or via CSV with auto-generated
                credentials, schedule exams, and evaluate submissions.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-slate-700">
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  Sectioned Builder, Answer Keys &amp; Descriptive Rubrics
                </li>
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  Manual Teacher Correction with Positive/Negative Breakdown
                </li>
                <li className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  Student Credential Generator with CSV &amp; PDF Export
                </li>
              </ul>
            </div>
            <div className="mt-8">
              <Link
                href="/teacher/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                Enter Teacher Portal
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-8 shadow-sm transition hover:shadow-md">
            <div>
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-900">
                <BookOpenCheck className="h-6 w-6" />
              </div>
              <h3 className="text-2xl font-bold text-slate-900">
                Student Portal
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sign in using your generated Student Login ID and Passcode to
                view today&apos;s scheduled examinations and complete papers in
                a distraction-free, proctored university examination format.
              </p>
              <ul className="mt-5 space-y-2 text-sm text-slate-700">
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-800" />
                  Classic White-Paper Times New Roman Question Paper UI
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-800" />
                  Strict Countdown Timer &amp; Clear Selection for Negative Marks
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-800" />
                  Fullscreen, Tab-Switch &amp; Copy/Right-Click Lockdown
                </li>
              </ul>
            </div>
            <div className="mt-8">
              <Link
                href="/student/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Enter Student Portal
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
