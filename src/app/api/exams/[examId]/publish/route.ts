import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  listAssignments,
  listSubmissions,
  updateExamPublishedState,
} from "@/lib/sheets-repo";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(
  req: Request,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    await requireRole("teacher");
    const { examId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      published?: boolean;
    };
    const published = body.published !== false;

    if (published) {
      const [assignments, submissions] = await Promise.all([
        listAssignments(true),
        listSubmissions(true),
      ]);
      const examSubmissions = submissions.filter((s) => s.exam_id === examId);
      if (examSubmissions.length === 0) {
        return NextResponse.json(
          {
            error:
              "Cannot publish grades before at least one student has submitted this examination.",
          },
          { status: 400 }
        );
      }
      const ungraded = examSubmissions.filter((sub) => {
        const asg = assignments.find(
          (a) => a.exam_id === examId && a.student_id === sub.student_id
        );
        return asg?.status !== "Graded";
      });
      if (ungraded.length > 0) {
        return NextResponse.json(
          {
            error: `${ungraded.length} submitted paper(s) are not yet graded. Grade and finalize all submitted scripts before publishing examination grades.`,
          },
          { status: 400 }
        );
      }
    }

    const updated = await updateExamPublishedState(examId, published);
    if (!updated) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      exam: updated,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
