import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockGetPatientHistory } = vi.hoisted(() => ({
  mockGetPatientHistory: vi.fn(),
}));

vi.mock("@/modules/clinical/clinical.service", () => ({
  getPatientHistory: mockGetPatientHistory,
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
  return { UnauthorizedError, ForbiddenError };
});

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET } from "./route";

function callGet(studentId: string) {
  return GET(new Request(`http://localhost/api/doctor/patients/${studentId}/history`), {
    params: Promise.resolve({ studentId }),
  });
}

describe("GET /api/doctor/patients/[studentId]/history (Scenario 4 / Flow D RBAC)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    mockGetPatientHistory.mockRejectedValue(new UnauthorizedError());

    const response = await callGet("stu_1");

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Authentication required",
    });
    expect(mockGetPatientHistory).toHaveBeenCalledWith("stu_1");
  });

  it("returns 403 with Cache-Control: no-store when receptionist calls doctor-only endpoint", async () => {
    mockGetPatientHistory.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const response = await callGet("stu_1");

    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Insufficient role permissions",
    });
  });

  it("returns 403 with Cache-Control: no-store when admin calls doctor-only endpoint", async () => {
    mockGetPatientHistory.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const response = await callGet("stu_1");

    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 clinical history for authorized doctor", async () => {
    mockGetPatientHistory.mockResolvedValue({
      ok: true,
      student: { id: "stu_1", studentId: "RU1234/14" },
      visits: [],
    });

    const response = await callGet("stu_1");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      student: { id: "stu_1", studentId: "RU1234/14" },
      visits: [],
    });
  });
});
