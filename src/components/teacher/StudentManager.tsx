"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Download,
  FileText,
  KeyRound,
  Loader2,
  RefreshCw,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { StudentRecord } from "@/types/portal";

export default function StudentManager() {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [csvText, setCsvText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [passcodeDraft, setPasscodeDraft] = useState("");
  const [savingPasscodeId, setSavingPasscodeId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadStudents() {
    setLoading(true);
    try {
      const res = await fetch("/api/students", { cache: "no-store" });
      const data = await res.json();
      setStudents(data.students || []);
    } catch {
      setError("Failed to load student directory.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStudents();
  }, []);

  async function handleSingleRegister(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, roll_number: rollNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to register student.");
      } else if (data.created?.length > 0) {
        const s = data.created[0] as StudentRecord;
        setMessage(
          `Registered ${s.name} (${s.roll_number}). Login ID: ${s.login_id} | Passcode: ${s.passcode}`
        );
        setName("");
        setRollNumber("");
        await loadStudents();
      } else if (data.skipped?.length > 0) {
        setError(data.skipped[0].reason);
      }
    } catch {
      setError("Network error while registering student.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCsvUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!csvText.trim()) return;
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bulk registration failed.");
      } else {
        const createdCount = data.created?.length || 0;
        const skippedCount = data.skipped?.length || 0;
        setMessage(
          `Bulk registration complete: ${createdCount} created, ${skippedCount} skipped.`
        );
        setCsvText("");
        await loadStudents();
      }
    } catch {
      setError("Network error during CSV import.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleCsvFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ""));
    };
    reader.readAsText(file);
  }

  function startEditPasscode(stu: StudentRecord) {
    setEditingStudentId(stu.student_id);
    setPasscodeDraft(stu.passcode);
    setMessage(null);
    setError(null);
  }

  async function saveStudentPasscode(
    studentId: string,
    regenerate = false
  ) {
    setSavingPasscodeId(studentId);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          regenerate ? { regenerate: true } : { passcode: passcodeDraft }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update student passcode.");
      } else {
        const updated = data.student as StudentRecord;
        setStudents((prev) =>
          prev.map((s) => (s.student_id === studentId ? updated : s))
        );
        setEditingStudentId(null);
        setPasscodeDraft("");
        setMessage(
          `Updated passcode for ${updated.name} (${updated.login_id}) to ${updated.passcode}.`
        );
      }
    } catch {
      setError("Network error while updating passcode.");
    } finally {
      setSavingPasscodeId(null);
    }
  }

  function exportPdf() {
    const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
    doc.setFont("times", "bold");
    doc.setFontSize(16);
    doc.text("SPECIAL EXAMINATION PORTAL", 40, 44);
    doc.setFont("times", "normal");
    doc.setFontSize(11);
    doc.text("Official Student Login Credentials Distribution Sheet", 40, 62);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 78);

    autoTable(doc, {
      startY: 94,
      head: [["#", "Student Name", "Roll Number", "Login ID", "Passcode"]],
      body: students.map((s, idx) => [
        String(idx + 1),
        s.name,
        s.roll_number,
        s.login_id,
        s.passcode,
      ]),
      styles: { font: "times", fontSize: 10 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save("special-examination-portal-student-credentials.pdf");
  }

  return (
    <div className="space-y-6">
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Individual Registration */}
        <form
          onSubmit={handleSingleRegister}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <UserPlus className="h-5 w-5 text-indigo-600" />
            Register Individual Student
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Automatically generates a unique Student Login ID and secure
            Passcode for portal sign-in.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Roll Number
              </label>
              <input
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. CS202601"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Generate Student Credentials
          </button>
        </form>

        {/* Bulk CSV Upload */}
        <form
          onSubmit={handleCsvUpload}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Upload className="h-5 w-5 text-indigo-600" />
              Bulk Registration (CSV Upload)
            </h3>
            <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              Choose .csv File
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFilePick}
                className="hidden"
              />
            </label>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            CSV columns: <code>name,roll_number</code> (one student per line).
          </p>

          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"name,roll_number\nPriya Nair,CS202602\nRohan Verma,CS202603"}
            className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
          />

          <button
            type="submit"
            disabled={submitting || !csvText.trim()}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Bulk Register &amp; Generate Passcodes
          </button>
        </form>
      </div>

      {/* Directory & Export */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Registered Students &amp; Generated Credentials ({students.length})
            </h3>
            <p className="text-xs text-slate-500">
              Export credentials to CSV or PDF for distribution to examinees.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/students?format=csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={exportPdf}
              disabled={students.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" />
              Export PDF
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : students.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No students registered yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Roll Number</th>
                  <th className="px-4 py-3">Login ID</th>
                  <th className="px-4 py-3">Passcode</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Manage Password</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => {
                  const isEditing = editingStudentId === s.student_id;
                  const isSaving = savingPasscodeId === s.student_id;
                  return (
                    <tr key={s.student_id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {s.name}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {s.roll_number}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                        {s.login_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                        {isEditing ? (
                          <input
                            type="text"
                            value={passcodeDraft}
                            onChange={(e) => setPasscodeDraft(e.target.value)}
                            minLength={4}
                            placeholder="New passcode (min 4 chars)"
                            className="w-40 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 font-mono text-xs font-bold outline-none focus:border-indigo-600"
                          />
                        ) : (
                          s.passcode
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {s.created_at
                          ? new Date(s.created_at).toLocaleDateString()
                          : "-"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                void saveStudentPasscode(s.student_id, false)
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {isSaving ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                              Save
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                void saveStudentPasscode(s.student_id, true)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                              title="Auto-generate random secure passcode"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Random
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => setEditingStudentId(null)}
                              className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditPasscode(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <KeyRound className="h-3 w-3" />
                            Edit Passcode
                          </button>
                        )}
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
