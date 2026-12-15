import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  mockRequireRole,
  mockCreateVisit,
  mockGetTodayQueue,
  mockTransitionVisitStatus,
  mockRemoveWaitingVisit,
  mockPrismaTransaction,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockCreateVisit: vi.fn(),
  mockGetTodayQueue: vi.fn(),
  mockTransitionVisitStatus: vi.fn(),
  mockRemoveWaitingVisit: vi.fn(),
  mockPrismaTransaction: vi.fn(),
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
  recordAuditLog: vi.fn(),
}));

vi.mock("@/modules/visits/visit.service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/visits/visit.service")>();
  return {
    ...actual,
    createVisit: mockCreateVisit,
    getTodayQueue: mockGetTodayQueue,
    transitionVisitStatus: mockTransitionVisitStatus,
    removeWaitingVisit: mockRemoveWaitingVisit,
  };
});

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET, POST } from "@/app/api/visits/route";
import { PATCH } from "@/app/api/visits/[id]/status/route";
import { DELETE } from "@/app/api/visits/[id]/route";
import {
  createVisitSchema,
  updateVisitStatusSchema,
  visitIdSchema,
} from "./visit.schema";
import {
  getTransitionErrorMessage,
  isAllowedVisitTransition,
} from "./visit.transitions";
import { SAFE_VISIT_QUEUE_SELECT } from "./visit.service";

const SAMPLE_VISIT = {
  id: "visit_1",
  studentId: "stu_1",
  doctorId: null,
  reason: "Headache and fever",
  status: "WAITING" as const,
  createdAt: new Date("2026-12-15T08:00:00.000Z"),
  completedAt: null,
  student: {
    id: "stu_1",
    studentId: "RU1234/14",
    patientNumber: "JU-000001",
    firstName: "Abebe",
    lastName: "Bikila",
    sex: "MALE" as const,
    faculty: "Institute of Technology",
    department: "Software Engineering",
    academicYear: 3,
  },
  doctor: null,
};

describe("visit state machine (visit.transitions)", () => {
  it("allows WAITING -> WITH_DOCTOR and WITH_DOCTOR -> COMPLETED", () => {
    expect(isAllowedVisitTransition("WAITING", "WITH_DOCTOR")).toBe(true);
    expect(isAllowedVisitTransition("WITH_DOCTOR", "COMPLETED")).toBe(true);
  });

  it("rejects backward, skip, completed, and same-status transitions", () => {
    expect(isAllowedVisitTransition("WAITING", "COMPLETED")).toBe(false);
    expect(isAllowedVisitTransition("WITH_DOCTOR", "WAITING")).toBe(false);
    expect(isAllowedVisitTransition("COMPLETED", "WAITING")).toBe(false);
    expect(isAllowedVisitTransition("COMPLETED", "WITH_DOCTOR")).toBe(false);
    expect(isAllowedVisitTransition("WAITING", "WAITING")).toBe(false);
    expect(isAllowedVisitTransition("WITH_DOCTOR", "WITH_DOCTOR")).toBe(false);
    expect(isAllowedVisitTransition("COMPLETED", "COMPLETED")).toBe(false);
  });

  it("returns clear conflict messages for illegal transitions", () => {
    expect(getTransitionErrorMessage("COMPLETED", "WAITING")).toContain(
      "immutable",
    );
    expect(getTransitionErrorMessage("WAITING", "WAITING")).toContain(
      "already",
    );
    expect(getTransitionErrorMessage("WAITING", "COMPLETED")).toContain(
      "not allowed",
    );
  });
});

describe("visit Zod schemas (visit.schema)", () => {
  it("accepts valid createVisit payload and trims whitespace", () => {
    const parsed = createVisitSchema.safeParse({
      studentId: "  stu_123  ",
      reason: "  Persistent cough for 3 days  ",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.studentId).toBe("stu_123");
    expect(parsed.data.reason).toBe("Persistent cough for 3 days");
  });

  it("rejects empty/whitespace reason, overly long reason, empty studentId, and invalid status", () => {
    expect(
      createVisitSchema.safeParse({ studentId: "   ", reason: "Fever" }).success,
    ).toBe(false);
    expect(
      createVisitSchema.safeParse({ studentId: "stu_1", reason: "   " })
        .success,
    ).toBe(false);
    expect(
      createVisitSchema.safeParse({ studentId: "stu_1", reason: "A" }).success,
    ).toBe(false);
    expect(
      createVisitSchema.safeParse({
        studentId: "stu_1",
        reason: "x".repeat(501),
      }).success,
    ).toBe(false);

    expect(
      updateVisitStatusSchema.safeParse({ status: "WITH_DOCTOR" }).success,
    ).toBe(true);
    expect(
      updateVisitStatusSchema.safeParse({ status: "CANCELLED" }).success,
    ).toBe(false);
    expect(visitIdSchema.safeParse("   ").success).toBe(false);
  });
});

describe("SAFE_VISIT_QUEUE_SELECT", () => {
  it("never selects medicalRecord or prescriptions", () => {
    const keys = Object.keys(SAFE_VISIT_QUEUE_SELECT);
    expect(keys).not.toContain("medicalRecord");
    expect(keys).not.toContain("prescriptions");
  });
});

describe("POST /api/visits RBAC & status codes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({ studentId: "stu_1", reason: "Fever" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 403 for DOCTOR and ADMIN roles", async () => {
    mockRequireRole.mockRejectedValueOnce(
      new ForbiddenError("Insufficient role permissions"),
    );
    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({ studentId: "stu_1", reason: "Fever" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockRequireRole).toHaveBeenCalledWith(["RECEPTIONIST"]);
  });

  it("returns 400 on invalid body", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });
    mockCreateVisit.mockResolvedValueOnce({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please correct the visit details and try again.",
      fieldErrors: { reason: "Reason for visit is required" },
    });

    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({ studentId: "stu_1", reason: "" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 404 when student is missing", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });
    mockCreateVisit.mockResolvedValueOnce({
      ok: false,
      code: "STUDENT_NOT_FOUND",
      error: "Student record was not found.",
    });

    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({ studentId: "missing", reason: "Fever" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it("returns 409 on duplicate open visit", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });
    mockCreateVisit.mockResolvedValueOnce({
      ok: false,
      code: "DUPLICATE_OPEN_VISIT",
      error: "Student already has an open visit in today's queue.",
      existingVisitId: "visit_existing",
    });

    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({ studentId: "stu_1", reason: "Fever" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
  });

  it("returns 201 for RECEPTIONIST when visit is created", async () => {
    mockRequireRole.mockResolvedValueOnce({
      id: "rec_1",
      role: "RECEPTIONIST",
    });
    mockCreateVisit.mockResolvedValueOnce({
      ok: true,
      visit: SAMPLE_VISIT,
    });

    const req = new Request("http://localhost/api/visits", {
      method: "POST",
      body: JSON.stringify({
        studentId: "stu_1",
        reason: "Headache and fever",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.visit.id).toBe("visit_1");
    expect(json.visit).not.toHaveProperty("medicalRecord");
    expect(json.visit).not.toHaveProperty("prescriptions");
  });
});

describe("GET /api/visits RBAC & data visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns queue items without clinical fields for RECEPTIONIST and DOCTOR", async () => {
    for (const role of ["RECEPTIONIST", "DOCTOR"] as const) {
      mockRequireRole.mockResolvedValueOnce({ id: `${role}_1`, role });
      mockGetTodayQueue.mockResolvedValueOnce({
        counts: { waiting: 1, withDoctor: 0, completed: 0, total: 1 },
        items: [SAMPLE_VISIT],
      });

      const res = await GET();
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const json = await res.json();
      expect(json.items).toHaveLength(1);
      expect(json.items[0]).not.toHaveProperty("medicalRecord");
      expect(json.items[0]).not.toHaveProperty("prescriptions");
    }
  });

  it("returns counts only (no items) for ADMIN", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "admin_1", role: "ADMIN" });
    mockGetTodayQueue.mockResolvedValueOnce({
      counts: { waiting: 2, withDoctor: 1, completed: 3, total: 6 },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.counts).toEqual({
      waiting: 2,
      withDoctor: 1,
      completed: 3,
      total: 6,
    });
    expect(json).not.toHaveProperty("items");
  });
});

describe("PATCH /api/visits/[id]/status RBAC & transitions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
    const req = new Request("http://localhost/api/visits/visit_1/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "WITH_DOCTOR" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(401);
  });

  it("returns 403 for RECEPTIONIST and ADMIN", async () => {
    mockRequireRole.mockRejectedValueOnce(
      new ForbiddenError("Insufficient role permissions"),
    );
    const req = new Request("http://localhost/api/visits/visit_1/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "WITH_DOCTOR" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(403);
    expect(mockRequireRole).toHaveBeenCalledWith(["DOCTOR"]);
  });

  it("returns 403 when non-assigned doctor attempts COMPLETED", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "doc_2", role: "DOCTOR" });
    mockTransitionVisitStatus.mockResolvedValueOnce({
      ok: false,
      code: "FORBIDDEN",
      error: "Only the assigned doctor can complete this visit.",
    });

    const req = new Request("http://localhost/api/visits/visit_1/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "COMPLETED" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(403);
  });

  it("returns 404 when visit does not exist", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "doc_1", role: "DOCTOR" });
    mockTransitionVisitStatus.mockResolvedValueOnce({
      ok: false,
      code: "NOT_FOUND",
      error: "Visit was not found.",
    });

    const req = new Request("http://localhost/api/visits/missing/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "WITH_DOCTOR" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "missing" }) });
    expect(res.status).toBe(404);
  });

  it("returns 409 on illegal transition or concurrent claim conflict", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "doc_1", role: "DOCTOR" });
    mockTransitionVisitStatus.mockResolvedValueOnce({
      ok: false,
      code: "ILLEGAL_TRANSITION",
      error: "Transition from WAITING to COMPLETED is not allowed.",
    });

    const req = new Request("http://localhost/api/visits/visit_1/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "COMPLETED" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(409);
  });

  it("returns 200 when DOCTOR executes a valid transition", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "doc_1", role: "DOCTOR" });
    mockTransitionVisitStatus.mockResolvedValueOnce({
      ok: true,
      visit: {
        ...SAMPLE_VISIT,
        status: "WITH_DOCTOR",
        doctorId: "doc_1",
        doctor: { id: "doc_1", name: "Dr. Lemma" },
      },
    });

    const req = new Request("http://localhost/api/visits/visit_1/status", {
      method: "PATCH",
      body: JSON.stringify({ status: "WITH_DOCTOR" }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.visit.status).toBe("WITH_DOCTOR");
    expect(json.visit.doctorId).toBe("doc_1");
  });
});

describe("DELETE /api/visits/[id] RBAC & removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireRole.mockRejectedValueOnce(new UnauthorizedError());
    const req = new Request("http://localhost/api/visits/visit_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 403 when authenticated as DOCTOR or ADMIN", async () => {
    mockRequireRole.mockRejectedValueOnce(
      new ForbiddenError("Insufficient role permissions"),
    );
    const req = new Request("http://localhost/api/visits/visit_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(403);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockRequireRole).toHaveBeenCalledWith(["RECEPTIONIST"]);
  });

  it("returns 400 for blank or invalid visit ID", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "rec_1", role: "RECEPTIONIST" });
    mockRemoveWaitingVisit.mockResolvedValueOnce({
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit identifier.",
      fieldErrors: { visitId: "Visit ID is required" },
    });

    const req = new Request("http://localhost/api/visits/%20", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "   " }) });
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json.fieldErrors?.visitId).toBe("Visit ID is required");
  });

  it("returns 404 when visit does not exist", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "rec_1", role: "RECEPTIONIST" });
    mockRemoveWaitingVisit.mockResolvedValueOnce({
      ok: false,
      code: "NOT_FOUND",
      error: "Visit was not found.",
    });

    const req = new Request("http://localhost/api/visits/missing", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "missing" }) });
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 409 when visit status is WITH_DOCTOR or COMPLETED", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "rec_1", role: "RECEPTIONIST" });
    mockRemoveWaitingVisit.mockResolvedValueOnce({
      ok: false,
      code: "CONFLICT",
      error: "Only WAITING visits can be removed from the queue.",
    });

    const req = new Request("http://localhost/api/visits/visit_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(409);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 200 with { deletedId } and Cache-Control: no-store when RECEPTIONIST removes a WAITING visit", async () => {
    mockRequireRole.mockResolvedValueOnce({ id: "rec_1", role: "RECEPTIONIST" });
    mockRemoveWaitingVisit.mockResolvedValueOnce({
      ok: true,
      deletedId: "visit_1",
    });

    const req = new Request("http://localhost/api/visits/visit_1", {
      method: "DELETE",
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: "visit_1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = await res.json();
    expect(json).toEqual({ deletedId: "visit_1" });
    expect(mockRemoveWaitingVisit).toHaveBeenCalledWith("rec_1", "visit_1");
  });
});

describe("removeWaitingVisit service guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects blank visit IDs before touching Prisma", async () => {
    const actual = await vi.importActual<typeof import("./visit.service")>(
      "./visit.service",
    );
    const result = await actual.removeWaitingVisit("rec_1", "   ");

    expect(result.ok).toBe(false);
    if (!result.ok && result.code === "VALIDATION_ERROR") {
      expect(result.fieldErrors.visitId).toBe("Visit ID is required");
    } else {
      throw new Error("Expected VALIDATION_ERROR");
    }
    expect(mockPrismaTransaction).not.toHaveBeenCalled();
  });

  it("returns CONFLICT when the visit is not in WAITING status", async () => {
    const actual = await vi.importActual<typeof import("./visit.service")>(
      "./visit.service",
    );
    const deleteMany = vi.fn();
    mockPrismaTransaction.mockImplementationOnce(
      async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          visit: {
            findUnique: vi.fn().mockResolvedValueOnce({
              id: "visit_1",
              status: "WITH_DOCTOR",
            }),
            deleteMany,
          },
        }),
    );

    const result = await actual.removeWaitingVisit("rec_1", "visit_1");
    expect(result).toEqual({
      ok: false,
      code: "CONFLICT",
      error: "Only WAITING visits can be removed from the queue.",
    });
    expect(deleteMany).not.toHaveBeenCalled();
  });
});
