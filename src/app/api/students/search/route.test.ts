import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockSearchStudentByIdentifier } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockSearchStudentByIdentifier: vi.fn(),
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
  };
});

vi.mock("@/modules/students/student.service", () => ({
  searchStudentByIdentifier: mockSearchStudentByIdentifier,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { POST } from "./route";

function buildPostRequest(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/students/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

describe("POST /api/students/search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const g = globalThis as typeof globalThis & { __jucisRateLimitStore__?: Map<string, unknown> };
    g.__jucisRateLimitStore__ = new Map();
  });

  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const response = await POST(buildPostRequest(JSON.stringify({ query: "RU1234/14" })));
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mockSearchStudentByIdentifier).not.toHaveBeenCalled();
  });

  it("returns 403 with Cache-Control: no-store when user is inactive or unprovisioned", async () => {
    mockRequireRole.mockRejectedValue(new ForbiddenError());

    const response = await POST(buildPostRequest(JSON.stringify({ query: "RU1234/14" })));
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mockSearchStudentByIdentifier).not.toHaveBeenCalled();
  });

  it("returns 400 on invalid JSON body", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_rec_1",
      role: "RECEPTIONIST",
      isActive: true,
    });

    const response = await POST(buildPostRequest("{invalid-json"));
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 400 on validation error from searchStudentByIdentifier", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_rec_1",
      role: "RECEPTIONIST",
      isActive: true,
    });
    mockSearchStudentByIdentifier.mockResolvedValue({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Enter at least 2 characters to search",
      fieldErrors: { query: "Enter at least 2 characters to search" },
    });

    const response = await POST(buildPostRequest(JSON.stringify({ query: "A" })));
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 with Cache-Control: no-store for RECEPTIONIST, DOCTOR, and ADMIN", async () => {
    const safeStudent = {
      id: "stu_1",
      studentId: "RU1234/14",
      patientNumber: "JU-000001",
      firstName: "Abebe",
      lastName: "Bikila",
      sex: "MALE",
      dateOfBirth: "2003-05-14T00:00:00.000Z",
      faculty: "Institute of Technology",
      department: "Software Engineering",
      academicYear: 3,
      phone: null,
      email: null,
    };

    for (const role of ["RECEPTIONIST", "DOCTOR", "ADMIN"] as const) {
      mockRequireRole.mockResolvedValue({
        id: `user_${role.toLowerCase()}`,
        role,
        isActive: true,
      });
      mockSearchStudentByIdentifier.mockResolvedValue({
        ok: true,
        found: true,
        student: safeStudent,
      });

      const response = await POST(
        buildPostRequest(JSON.stringify({ query: "RU1234/14" })),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");

      const payload = (await response.json()) as Record<string, unknown>;
      expect(payload).toEqual({ found: true, student: safeStudent });
    }
  });
});

  it("returns 429 when rate limit is exceeded", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_rec_1",
      role: "RECEPTIONIST",
      isActive: true,
    });
    mockSearchStudentByIdentifier.mockResolvedValue({
      ok: true,
      found: false,
      student: null,
    });

    let lastStatus = 200;
    for (let i = 0; i < 35; i++) {
      const response = await POST(
        buildPostRequest(JSON.stringify({ query: "RU1234/14" }), {
          "x-forwarded-for": "203.0.113.10",
        }),
      );
      lastStatus = response.status;
      if (lastStatus === 429) {
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(response.headers.get("Retry-After")).toBeTruthy();
        const payload = (await response.json()) as { error: string };
        expect(payload.error).toMatch(/Too many requests/i);
        return;
      }
    }
    expect(lastStatus).toBe(429);
  });
