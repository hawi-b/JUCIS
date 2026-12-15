import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { createVisit, getTodayQueue } from "@/modules/visits/visit.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function handleAuthError(error: unknown) {
  if (error instanceof UnauthorizedError) {
    return jsonNoStore({ error: error.message }, 401);
  }
  if (error instanceof ForbiddenError) {
    return jsonNoStore({ error: error.message }, 403);
  }
  throw error;
}

export async function GET() {
  try {
    const user = await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"]);
    const queue = await getTodayQueue(user.role);
    return jsonNoStore(queue, 200);
  } catch (error) {
    return handleAuthError(error);
  }
}

export async function POST(request: Request) {
  let userId: string;
  try {
    const user = await requireRole(["RECEPTIONIST"]);
    userId = user.id;
  } catch (error) {
    return handleAuthError(error);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, 400);
  }

  const result = await createVisit(userId, body);
  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR":
        return jsonNoStore(
          { error: result.error, fieldErrors: result.fieldErrors },
          400,
        );
      case "STUDENT_NOT_FOUND":
        return jsonNoStore({ error: result.error }, 404);
      case "DUPLICATE_OPEN_VISIT":
        return jsonNoStore(
          { error: result.error, existingVisitId: result.existingVisitId },
          409,
        );
    }
  }

  return jsonNoStore({ visit: result.visit }, 201);
}
