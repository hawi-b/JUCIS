import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockRequireAuth } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/auth", () => {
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
    requireAuth: mockRequireAuth,
    toAuthErrorResponse: (error: unknown) => {
      if (error instanceof UnauthorizedError) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 401,
          headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
        });
      }
      if (error instanceof ForbiddenError) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 403,
          headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
        });
      }
      throw error;
    },
  };
});

vi.mock("@/modules/students/student.service", () => ({
  searchStudentByIdentifier: vi.fn().mockResolvedValue({ ok: true, found: false, student: null }),
}));

import { UnauthorizedError, ForbiddenError } from "@/lib/auth";
import { POST as searchPost } from "@/app/api/students/search/route";
import { GET as meGet } from "@/app/api/auth/me/route";

describe("route role/auth checks (smoke)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const g = globalThis as typeof globalThis & { __jucisRateLimitStore__?: Map<string, unknown> };
    g.__jucisRateLimitStore__ = new Map();
  });

  it("search route returns 401 for unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());
    const res = await searchPost(new Request("http://localhost/api/students/search", {
      method: "POST",
      body: JSON.stringify({ query: "RU1" }),
      headers: { "x-forwarded-for": "203.0.113.55" },
    }));
    expect(res.status).toBe(401);
  });

  it("search route returns 403 for forbidden role", async () => {
    mockRequireRole.mockRejectedValue(new ForbiddenError("Insufficient role permissions"));
    const res = await searchPost(new Request("http://localhost/api/students/search", {
      method: "POST",
      body: JSON.stringify({ query: "RU1" }),
      headers: { "x-forwarded-for": "203.0.113.56" },
    }));
    expect(res.status).toBe(403);
  });

  it("me route returns 401 when unauthenticated", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());
    const res = await meGet();
    expect(res.status).toBe(401);
  });

  it("me route returns 200 for active user", async () => {
    mockRequireAuth.mockResolvedValue({
      id: "u1", name: "N", email: "n@x.com", role: "DOCTOR", isActive: true,
    });
    const res = await meGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.role).toBe("DOCTOR");
  });
});
