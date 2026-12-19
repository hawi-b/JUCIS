import { NextResponse } from "next/server";
import { ForbiddenError, requireRole, UnauthorizedError } from "@/lib/auth";
import { checkRateLimit, getClientIp, rateLimitHeaders, rateLimitedResponse } from "@/lib/rate-limit";
import { searchStudentByIdentifier } from "@/modules/students/student.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE_HEADERS, ...(extraHeaders ?? {}) },
  });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit({
    key: `search:${ip}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.ok) {
    return rateLimitedResponse(rl);
  }

  let user;
  try {
    user = await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"]);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return jsonNoStore({ error: error.message }, 401, rateLimitHeaders(rl));
    }
    if (error instanceof ForbiddenError) {
      return jsonNoStore({ error: error.message }, 403, rateLimitHeaders(rl));
    }
    throw error;
  }

  // Per-user limit as a second layer (defense-in-depth)
  const userRl = checkRateLimit({
    key: `search:user:${user.id}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!userRl.ok) {
    return rateLimitedResponse(userRl);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid JSON request body." }, 400, rateLimitHeaders(rl));
  }

  const result = await searchStudentByIdentifier(body);
  if (!result.ok) {
    return jsonNoStore(
      { error: result.error, fieldErrors: result.fieldErrors },
      400,
      rateLimitHeaders(rl),
    );
  }

  return jsonNoStore(
    {
      found: result.found,
      student: result.student,
    },
    200,
    rateLimitHeaders(rl),
  );
}
