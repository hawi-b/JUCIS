import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockListAuditLogs } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockListAuditLogs: vi.fn(),
}));

vi.mock("@/lib/auth", async () => {
  const { NextResponse } = await import("next/server");
  class UnauthorizedError extends Error {
    readonly status = 401;
    constructor(message = "Authentication required") {
      super(message);
      this.name = "UnauthorizedError";
    }
  }
  class ForbiddenError extends Error {
    readonly status = 403;
    constructor(message = "Forbidden") {
      super(message);
      this.name = "ForbiddenError";
    }
  }
  return {
    UnauthorizedError,
    ForbiddenError,
    requireRole: mockRequireRole,
    toAuthErrorResponse: (error: unknown) => {
      if (error instanceof UnauthorizedError) {
        return NextResponse.json(
          { error: error.message },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (error instanceof ForbiddenError) {
        return NextResponse.json(
          { error: error.message },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
      throw error;
    },
  };
});

vi.mock("@/modules/admin/admin.service", () => ({
  listAuditLogs: mockListAuditLogs,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET } from "./route";

describe("GET /api/admin/audit-logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const res = await GET(
      new Request("http://localhost/api/admin/audit-logs?page=1"),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockListAuditLogs).not.toHaveBeenCalled();
  });

  it("returns 403 for RECEPTIONIST or DOCTOR", async () => {
    mockRequireRole.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const res = await GET(
      new Request("http://localhost/api/admin/audit-logs?page=1"),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockRequireRole).toHaveBeenCalledWith(["ADMIN"]);
  });

  it("returns 400 on invalid pagination params", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockListAuditLogs.mockResolvedValue({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid audit log filter parameters.",
      fieldErrors: { page: "Too small" },
    });

    const res = await GET(
      new Request("http://localhost/api/admin/audit-logs?page=0"),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 with filtered & paginated metadata for ADMIN", async () => {
    const data = {
      items: [
        {
          id: "aud_1",
          userId: "admin_1",
          action: "USER_CREATED",
          resourceType: "User",
          resourceId: "usr_2",
          createdAt: "2026-01-01T12:00:00.000Z",
          user: {
            id: "admin_1",
            name: "Admin One",
            email: "admin@ju.edu.et",
            role: "ADMIN",
          },
        },
      ],
      total: 1,
      page: 2,
      pageSize: 10,
      totalPages: 1,
    };

    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockListAuditLogs.mockResolvedValue({ ok: true, data });

    const res = await GET(
      new Request(
        "http://localhost/api/admin/audit-logs?action=USER_CREATED&resourceType=User&page=2&pageSize=10",
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockListAuditLogs).toHaveBeenCalledWith({
      action: "USER_CREATED",
      resourceType: "User",
      userId: undefined,
      page: "2",
      pageSize: "10",
    });
    expect(await res.json()).toEqual(data);
  });
});
