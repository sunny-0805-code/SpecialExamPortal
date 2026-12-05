"use client";

import { useEffect, useState } from "react";
import { Loader2, Search, Users, X } from "lucide-react";
import type { StudentRecord } from "@/types/portal";

interface AssignExamModalProps {
  examId: string;
  examTitle: string;
  onClose: () => void;
  onAssigned: () => void;
}

export default function AssignExamModal({
  examId,
  examTitle,
  onClose,
  onAssigned,
}: AssignExamModalProps) {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [stuRes, asgRes] = await Promise.all([
          fetch("/api/students", { cache: "no-store" }),
          fetch(`/api/exams/${examId}/assign`, { cache: "no-store" }),
        ]);
        const stuData = await stuRes.json();
        const asgData = await asgRes.json();
        setStudents(stuData.students || []);
        const current = new Set<string>(
          (asgData.assignments || []).map(
            (a: { student_id: string }) => a.student_id
          )
        );
        setSelectedIds(current);
      } catch {
        setError("Failed to load students or current assignments.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [examId]);

  const filtered = students.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.roll_number.toLowerCase().includes(search.toLowerCase()) ||
      s.login_id.toLowerCase().includes(search.toLowerCase())
  );

  function toggleStudent(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function saveAssignment(assignAll: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${examId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          assignAll
            ? { assignAll: true }
            : { studentIds: Array.from(selectedIds) }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update assignments.");
      } else {
        onAssigned();
      }
    } catch {
      setError("Network error while assigning students.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Assign Examination to Students
            </h3>
            <p className="text-xs text-slate-500">{examTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, roll number, or login ID..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(new Set(students.map((s) => s.student_id)))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Select All ({students.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">
                  No registered students found. Register students first in the
                  Students tab.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Assign</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Roll No.</th>
                      <th className="px-3 py-2">Login ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((stu) => (
                      <tr
                        key={stu.student_id}
                        onClick={() => toggleStudent(stu.student_id)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(stu.student_id)}
                            onChange={() => {}}
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {stu.name}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {stu.roll_number}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-600">
                          {stu.login_id}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600">
                {selectedIds.size} of {students.length} students selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving || students.length === 0}
                  onClick={() => void saveAssignment(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Users className="h-4 w-4" />
                  Assign to All Registered Students
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveAssignment(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Selected ({selectedIds.size})
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
