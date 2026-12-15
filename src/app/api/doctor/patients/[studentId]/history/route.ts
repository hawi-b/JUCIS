import { NextResponse } from "next/server";
import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { getPatientHistory } from "@/modules/clinical/clinical.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ studentId: string }> },
) {
  const { studentId } = await context.params;

  try {
    const result = await getPatientHistory(studentId);

    if (!result.ok) {
      switch (result.code) {
        case "VALIDATION_ERROR":
          return jsonNoStore({ error: result.error }, 400);
        case "NOT_FOUND":
          return jsonNoStore({ error: result.error }, 404);
      }
    }

    return jsonNoStore(
      {
        student: result.student,
        visits: result.visits,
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
