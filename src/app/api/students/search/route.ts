import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { searchStudentByIdentifier } from "@/modules/students/student.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  try {
    await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"]);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return jsonNoStore({ error: error.message }, 401);
    }
    if (error instanceof ForbiddenError) {
      return jsonNoStore({ error: error.message }, 403);
    }
    throw error;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, 400);
  }

  const result = await searchStudentByIdentifier(body);
  if (!result.ok) {
    return jsonNoStore(
      { error: result.error, fieldErrors: result.fieldErrors },
      400,
    );
  }

  return jsonNoStore(
    {
      found: result.found,
      student: result.student,
    },
    200,
  );
}
