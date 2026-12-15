import { NextResponse } from "next/server";
import { requireRole, toAuthErrorResponse } from "@/lib/auth";
import { updateUser } from "@/modules/admin/admin.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let actorId: string;
  try {
    const actor = await requireRole(["ADMIN"]);
    actorId = actor.id;
  } catch (error) {
    return toAuthErrorResponse(error);
  }

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, 400);
  }

  const result = await updateUser(actorId, id, body);
  if (!result.ok) {
    if (result.code === "USER_NOT_FOUND") {
      return jsonNoStore({ error: result.error, code: result.code }, 404);
    }
    if (
      result.code === "SELF_LOCKOUT_PREVENTED" ||
      result.code === "LAST_ADMIN_LOCKOUT"
    ) {
      return jsonNoStore({ error: result.error, code: result.code }, 409);
    }
    return jsonNoStore(
      {
        error: result.error,
        code: result.code,
        fieldErrors: result.fieldErrors,
      },
      400,
    );
  }

  return jsonNoStore({ user: result.user }, 200);
}
