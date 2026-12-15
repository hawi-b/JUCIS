import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { getPatientHistory } from "@/modules/clinical/clinical.service";
import { getStudentProfileById } from "@/modules/students/student.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  try {
    const user = await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"]);

    if (user.role === "DOCTOR") {
      const result = await getPatientHistory(id);
      if (!result.ok) {
        return jsonNoStore(
          { error: result.error },
          result.code === "NOT_FOUND" ? 404 : 400,
        );
      }

      return jsonNoStore(
        {
          student: result.student,
          visits: result.visits,
        },
        200,
      );
    }

    const result = await getStudentProfileById(id);
    if (!result.ok) {
      return jsonNoStore(
        { error: result.error },
        result.code === "NOT_FOUND" ? 404 : 400,
      );
    }

    return jsonNoStore(
      {
        student: result.student,
      },
      200,
    );
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return jsonNoStore({ error: error.message }, 401);
    }
    if (error instanceof ForbiddenError) {
      return jsonNoStore({ error: error.message }, 403);
    }
    throw error;
  }
}
