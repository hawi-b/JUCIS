import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { removeWaitingVisit } from "@/modules/visits/visit.service";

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

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let userId: string;
  try {
    const user = await requireRole(["RECEPTIONIST"]);
    userId = user.id;
  } catch (error) {
    return handleAuthError(error);
  }

  const { id } = await context.params;
  const result = await removeWaitingVisit(userId, id);

  if (!result.ok) {
    switch (result.code) {
      case "VALIDATION_ERROR":
        return jsonNoStore(
          { error: result.error, fieldErrors: result.fieldErrors },
          400,
        );
      case "NOT_FOUND":
        return jsonNoStore({ error: result.error }, 404);
      case "CONFLICT":
        return jsonNoStore({ error: result.error }, 409);
    }
  }

  return jsonNoStore({ deletedId: result.deletedId }, 200);
}
