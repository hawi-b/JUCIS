import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { transitionVisitStatus } from "@/modules/visits/visit.service";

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let userId: string;
  try {
    const user = await requireRole(["DOCTOR"]);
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

  const { id } = await context.params;
  const result = await transitionVisitStatus(userId, id, body);

  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR":
        return jsonNoStore(
          { error: result.error, fieldErrors: result.fieldErrors },
          400,
        );
      case "NOT_FOUND":
        return jsonNoStore({ error: result.error }, 404);
      case "FORBIDDEN":
        return jsonNoStore({ error: result.error }, 403);
      case "ILLEGAL_TRANSITION":
      case "CONFLICT":
        return jsonNoStore({ error: result.error }, 409);
    }
  }

  return jsonNoStore({ visit: result.visit }, 200);
}
