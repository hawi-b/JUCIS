import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole, mockPrismaTransaction, mockRecordAuditLog } =
  vi.hoisted(() => ({
    mockRequireRole: vi.fn(),
    mockPrismaTransaction: vi.fn(),
    mockRecordAuditLog: vi.fn(),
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

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: mockPrismaTransaction,
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditAction: {
    VISIT_CREATED: "VISIT_CREATED",
    VISIT_STARTED: "VISIT_STARTED",
    VISIT_COMPLETED: "VISIT_COMPLETED",
    VISIT_REMOVED: "VISIT_REMOVED",
  },
  recordAuditLog: mockRecordAuditLog,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { POST } from "@/app/api/visits/route";
import { SAFE_VISIT_QUEUE_SELECT } from "./visit.service";

const SAMPLE_QUEUE_VISIT = {
  id: "visit_flow_1",
  studentId: "stu_flow_1",
  doctorId: null,
  reason: "Fever and sore throat",
  status: "WAITING" as const,
  createdAt: new Date("2026-12-15T09:00:00.000Z"),
  completedAt: null,
  student: {
    id: "stu_flow_1",
    studentId: "RU1234/14",
    patientNumber: "JU-000123",
    firstName: "Abebe",
    lastName: "Bikila",
    sex: "MALE" as const,
    faculty: "Institute of Technology",
    department: "Software Engineering",
    academicYear: 3,
  },
  doctor: null,
};

function makeJsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("reception visit creation flow (unit)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());

    const response = await POST(
      makeJsonRequest({ studentId: "stu_flow_1", reason: "Fever" }),
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.error).toBeDefined();
    expect(mockPrismaTransaction).not.toHaveBeenCalled();
  });

  it.each(["DOCTOR", "ADMIN"] as const)(
    "returns 403 when authenticated as %s",
    async (role) => {
      mockRequireRole.mockRejectedValueOnce(
        new ForbiddenError(`Role ${role} is not allowed`),
      );

      const response = await POST(
        makeJsonRequest({ studentId: "stu_flow_1", reason: "Fever" }),
      );
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(mockRequireRole).toHaveBeenCalledWith(["RECEPTIONIST"]);
      expect(body.error).toBeDefined();
      expect(mockPrismaTransaction).not.toHaveBeenCalled();
    },
  );

  it.each(["", " ", "A", "x".repeat(501)])(
    "returns 400 with fieldErrors.reason for invalid reason (%j)",
    async (invalidReason) => {
      mockRequireRole.mockResolvedValueOnce({
        id: "rec_1",
        role: "RECEPTIONIST",
      });

      const response = await POST(
        makeJsonRequest({ studentId: "stu_flow_1", reason: invalidReason }),
      );
      const body = await response.json();

      expect(response.status).toBe(400);
      expect(body.fieldErrors?.reason).toBeTruthy();
      expect(mockPrismaTransaction).not.toHaveBeenCalled();
    },
  );

  it("returns 409 with existingVisitId when student already has an open visit today", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });

    const mockTx = {
      student: {
        findUnique: vi.fn().mockResolvedValueOnce({ id: "stu_flow_1" }),
      },
      $executeRaw: vi.fn().mockResolvedValueOnce(1),
      visit: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({ id: "visit_open_1", status: "WAITING" }),
        create: vi.fn(),
      },
    };
    mockPrismaTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

    const response = await POST(
      makeJsonRequest({
        studentId: "stu_flow_1",
        reason: "Fever and sore throat",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.existingVisitId).toBe("visit_open_1");
    expect(mockTx.visit.create).not.toHaveBeenCalled();
    expect(mockRecordAuditLog).not.toHaveBeenCalled();
  });

  it("returns 201 with WAITING visit when RECEPTIONIST submits valid studentId and reason", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });

    const mockTx = {
      student: {
        findUnique: vi.fn().mockResolvedValueOnce({ id: "stu_flow_1" }),
      },
      $executeRaw: vi.fn().mockResolvedValueOnce(1),
      visit: {
        findFirst: vi.fn().mockResolvedValueOnce(null),
        create: vi.fn().mockResolvedValueOnce(SAMPLE_QUEUE_VISIT),
      },
    };
    mockPrismaTransaction.mockImplementationOnce(async (cb) => cb(mockTx));

    const response = await POST(
      makeJsonRequest({
        studentId: "stu_flow_1",
        reason: "  Fever and sore throat  ",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.visit).toMatchObject({
      id: "visit_flow_1",
      studentId: "stu_flow_1",
      status: "WAITING",
      reason: "Fever and sore throat",
    });
    expect(mockTx.visit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          studentId: "stu_flow_1",
          reason: "Fever and sore throat",
          status: "WAITING",
        },
        select: SAFE_VISIT_QUEUE_SELECT,
      }),
    );
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        userId: "rec_1",
        action: "VISIT_CREATED",
        resourceType: "Visit",
        resourceId: "visit_flow_1",
      }),
    );
  });

  it("excludes clinical fields (medicalRecord, prescriptions) from SAFE_VISIT_QUEUE_SELECT", () => {
    const keys = Object.keys(SAFE_VISIT_QUEUE_SELECT);
    expect(keys).not.toContain("medicalRecord");
    expect(keys).not.toContain("prescriptions");
  });
});
