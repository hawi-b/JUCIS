import { NextResponse } from "next/server";
import { requireRole, toAuthErrorResponse } from "@/lib/auth";
import { listAuditLogs } from "@/modules/admin/admin.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function jsonNoStore(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN"]);
  } catch (error) {
    return toAuthErrorResponse(error);
  }

  const { searchParams } = new URL(request.url);
  const query = {
    action: searchParams.get("action") || undefined,
    resourceType: searchParams.get("resourceType") || undefined,
    userId: searchParams.get("userId") || undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  };

  const result = await listAuditLogs(query);
  if (!result.ok) {
    return jsonNoStore(
      {
        error: result.error,
        code: result.code,
        fieldErrors: result.fieldErrors,
      },
      400,
    );
  }

  return jsonNoStore(result.data, 200);
}
