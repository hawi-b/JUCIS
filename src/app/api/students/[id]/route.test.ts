import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  mockRequireRole,
  mockGetStudentProfileById,
  mockGetPatientHistory,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockGetStudentProfileById: vi.fn(),
  mockGetPatientHistory: vi.fn(),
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
  getStudentProfileById: mockGetStudentProfileById,
}));

vi.mock("@/modules/clinical/clinical.service", () => ({
  getPatientHistory: mockGetPatientHistory,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET } from "./route";

const SAFE_STUDENT = {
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

function callGet(id: string) {
  return GET(new Request(`http://localhost/api/students/${id}`), {
    params: Promise.resolve({ id }),
  });
}

describe("GET /api/students/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const response = await callGet("stu_1");
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 403 with Cache-Control: no-store when user is inactive or unprovisioned", async () => {
    mockRequireRole.mockRejectedValue(new ForbiddenError());

    const response = await callGet("stu_1");
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns demographics only (zero clinical fields) for RECEPTIONIST and ADMIN", async () => {
    for (const role of ["RECEPTIONIST", "ADMIN"] as const) {
      vi.clearAllMocks();
      mockRequireRole.mockResolvedValue({
        id: `user_${role.toLowerCase()}`,
        role,
        isActive: true,
      });
      mockGetStudentProfileById.mockResolvedValue({
        ok: true,
        student: SAFE_STUDENT,
      });

      const response = await callGet("stu_1");
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");

      const payload = (await response.json()) as Record<string, unknown>;
      expect(payload).toEqual({ student: SAFE_STUDENT });
      expect(payload).not.toHaveProperty("visits");
      expect(payload).not.toHaveProperty("medicalRecord");
      expect(payload).not.toHaveProperty("prescriptions");
      expect(payload).not.toHaveProperty("diagnosis");
      expect(payload).not.toHaveProperty("notes");
      expect(mockGetPatientHistory).not.toHaveBeenCalled();
    }
  });

  it("delegates to getPatientHistory for DOCTOR and returns student + visits", async () => {
    const visits = [
      {
        id: "vis_1",
        reason: "Fever",
        status: "COMPLETED",
        createdAt: "2026-01-01T10:00:00.000Z",
        completedAt: "2026-01-01T10:30:00.000Z",
        doctor: { id: "doc_1", name: "Dr. Dawit" },
        medicalRecord: {
          id: "mr_1",
          diagnosis: "Viral URI",
          notes: "Rest and fluids",
        },
        prescriptions: [],
      },
    ];

    mockRequireRole.mockResolvedValue({
      id: "user_doc_1",
      role: "DOCTOR",
      isActive: true,
    });
    mockGetPatientHistory.mockResolvedValue({
      ok: true,
      student: SAFE_STUDENT,
      visits,
    });

    const response = await callGet("stu_1");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    const payload = (await response.json()) as Record<string, unknown>;
    expect(payload).toEqual({ student: SAFE_STUDENT, visits });
    expect(mockGetPatientHistory).toHaveBeenCalledWith("stu_1");
    expect(mockGetStudentProfileById).not.toHaveBeenCalled();
  });
});
