import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockListUsers, mockCreateUser } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockListUsers: vi.fn(),
  mockCreateUser: vi.fn(),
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
  listUsers: mockListUsers,
  createUser: mockCreateUser,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET, POST } from "./route";

function buildPostRequest(body: string) {
  return new Request("http://localhost/api/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

describe("GET & POST /api/admin/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const getRes = await GET();
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");

    const postRes = await POST(
      buildPostRequest(
        JSON.stringify({
          name: "New Doc",
          email: "doc@ju.edu.et",
          role: "DOCTOR",
        }),
      ),
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("Cache-Control")).toBe("no-store");
    expect(mockListUsers).not.toHaveBeenCalled();
    expect(mockCreateUser).not.toHaveBeenCalled();
  });

  it("returns 403 for RECEPTIONIST and DOCTOR", async () => {
    mockRequireRole.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const getRes = await GET();
    expect(getRes.status).toBe(403);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");

    const postRes = await POST(
      buildPostRequest(
        JSON.stringify({
          name: "New Doc",
          email: "doc@ju.edu.et",
          role: "DOCTOR",
        }),
      ),
    );
    expect(postRes.status).toBe(403);
    expect(postRes.headers.get("Cache-Control")).toBe("no-store");
    expect(mockRequireRole).toHaveBeenCalledWith(["ADMIN"]);
  });

  it("returns 400 on invalid JSON or validation error", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });

    const badJsonRes = await POST(buildPostRequest("{bad-json"));
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get("Cache-Control")).toBe("no-store");

    mockCreateUser.mockResolvedValue({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please correct the highlighted fields and try again.",
      fieldErrors: { email: "Valid email address is required" },
    });

    const invalidRes = await POST(
      buildPostRequest(JSON.stringify({ name: "A", email: "bad", role: "DOCTOR" })),
    );
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 409 on duplicate email", async () => {
    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockCreateUser.mockResolvedValue({
      ok: false,
      code: "DUPLICATE_EMAIL",
      error: "A staff account with this email already exists.",
    });

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          name: "Existing Staff",
          email: "existing@ju.edu.et",
          role: "RECEPTIONIST",
        }),
      ),
    );
    expect(response.status).toBe(409);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 on GET and 201 on POST for ADMIN with Cache-Control: no-store", async () => {
    const staffUser = {
      id: "usr_1",
      name: "Dr. Hana",
      email: "hana@ju.edu.et",
      role: "DOCTOR",
      isActive: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    mockRequireRole.mockResolvedValue({
      id: "admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockListUsers.mockResolvedValue([staffUser]);
    mockCreateUser.mockResolvedValue({ ok: true, user: staffUser });

    const getRes = await GET();
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");
    expect(await getRes.json()).toEqual({ users: [staffUser] });

    const postRes = await POST(
      buildPostRequest(
        JSON.stringify({
          name: "Dr. Hana",
          email: "hana@ju.edu.et",
          role: "DOCTOR",
        }),
      ),
    );
    expect(postRes.status).toBe(201);
    expect(postRes.headers.get("Cache-Control")).toBe("no-store");
    expect(await postRes.json()).toEqual({ user: staffUser });
  });
});
