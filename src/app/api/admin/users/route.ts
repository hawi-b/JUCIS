import { NextResponse } from "next/server";
import { requireRole, toAuthErrorResponse } from "@/lib/auth";
import { createUser, listUsers } from "@/modules/admin/admin.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET() {
  try {
    await requireRole(["ADMIN"]);
  } catch (error) {
    return toAuthErrorResponse(error);
  }

  const users = await listUsers();
  return jsonNoStore({ users }, 200);
}

export async function POST(request: Request) {
  let actorId: string;
  try {
    const actor = await requireRole(["ADMIN"]);
    actorId = actor.id;
  } catch (error) {
    return toAuthErrorResponse(error);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, 400);
  }

  const result = await createUser(actorId, body);
  if (!result.ok) {
    if (result.code === "DUPLICATE_EMAIL") {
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

  return jsonNoStore({ user: result.user }, 201);
}
