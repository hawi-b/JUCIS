import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockUpdateUser } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockUpdateUser: vi.fn(),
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
  updateUser: mockUpdateUser,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { PATCH } from "./route";

function buildPatchRequest(body: string) {
  return new Request("http://localhost/api/admin/users/usr_2", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

const routeContext = { params: Promise.resolve({ id: "usr_2" }) };

describe("PATCH /api/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const res = await PATCH(
      buildPatchRequest(JSON.stringify({ isActive: false })),
      routeContext,
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("returns 403 for RECEPTIONIST or DOCTOR", async () => {
    mockRequireRole.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const res = await PATCH(
      buildPatchRequest(JSON.stringify({ isActive: false })),
      routeContext,
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockRequireRole).toHaveBeenCalledWith(["ADMIN"]);
  });

  it("returns 400 on invalid body", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockUpdateUser.mockResolvedValue({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Provide at least role or isActive to update.",
      fieldErrors: { _form: "Provide at least role or isActive to update." },
    });

    const res = await PATCH(buildPatchRequest(JSON.stringify({})), routeContext);
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 404 for unknown user", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockUpdateUser.mockResolvedValue({
      ok: false,
      code: "USER_NOT_FOUND",
      error: "Staff user not found.",
    });

    const res = await PATCH(
      buildPatchRequest(JSON.stringify({ isActive: false })),
      routeContext,
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 409 on self-lockout and last-admin lockout", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });

    mockUpdateUser.mockResolvedValueOnce({
      ok: false,
      code: "SELF_LOCKOUT_PREVENTED",
      error: "You cannot disable or demote your own admin account.",
    });
    const selfRes = await PATCH(
      buildPatchRequest(JSON.stringify({ isActive: false })),
      routeContext,
    );
    expect(selfRes.status).toBe(409);

    mockUpdateUser.mockResolvedValueOnce({
      ok: false,
      code: "LAST_ADMIN_LOCKOUT",
      error: "At least one active administrator account must remain.",
    });
    const lastAdminRes = await PATCH(
      buildPatchRequest(JSON.stringify({ role: "DOCTOR" })),
      routeContext,
    );
    expect(lastAdminRes.status).toBe(409);
    expect(lastAdminRes.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 with Cache-Control: no-store on valid ADMIN update", async () => {
    const updated = {
      id: "usr_2",
      name: "Staff Two",
      email: "staff2@ju.edu.et",
      role: "DOCTOR",
      isActive: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    };
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockUpdateUser.mockResolvedValue({ ok: true, user: updated });

    const res = await PATCH(
      buildPatchRequest(JSON.stringify({ role: "DOCTOR" })),
      routeContext,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ user: updated });
  });
});
