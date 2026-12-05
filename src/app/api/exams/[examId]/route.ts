import { NextResponse } from "next/server";
import { getSessionUser, requireRole } from "@/lib/auth";
import {
  deleteExamCascade,
  getExamBundle,
  saveFullExam,
} from "@/lib/sheets-repo";
import {
  normalizeExamBundle,
  type SaveExamPayload,
} from "@/lib/exam-normalizer";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  _req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { examId } = await context.params;
    const bundle = await getExamBundle(examId, true);
    if (!bundle.exam) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }

    if (session.role === "student") {
      // Never expose answer keys or rubrics to students
      return NextResponse.json({
        exam: bundle.exam,
        sections: bundle.sections,
        questions: bundle.questions.map((q) => ({
          ...q,
          answer_key: "",
          rubric: "",
        })),
      });
    }

    return NextResponse.json(bundle);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const teacher = await requireRole("teacher");
    const { examId } = await context.params;
    const existing = await getExamBundle(examId, true);
    if (!existing.exam) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }

    const body = (await req.json()) as SaveExamPayload;
    const bundle = normalizeExamBundle(
      examId,
      existing.exam.created_by || teacher.identifier,
      body,
      existing.exam.grades_published
    );
    await saveFullExam({ ...bundle, isNew: false });

    return NextResponse.json(bundle);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    await requireRole("teacher");
    const { examId } = await context.params;
    await deleteExamCascade(examId);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
