import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  mockRequireRole,
  mockTransaction,
  mockStudentFindUnique,
  mockStudentFindUniqueOrThrow,
  mockVisitFindUnique,
  mockVisitUpdateMany,
  mockRecordAuditLog,
  mockTransitionVisitStatus,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockTransaction: vi.fn(),
  mockStudentFindUnique: vi.fn(),
  mockStudentFindUniqueOrThrow: vi.fn(),
  mockVisitFindUnique: vi.fn(),
  mockVisitUpdateMany: vi.fn(),
  mockRecordAuditLog: vi.fn(),
  mockTransitionVisitStatus: vi.fn(),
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
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditAction: {
    VISIT_CREATED: "VISIT_CREATED",
    VISIT_STARTED: "VISIT_STARTED",
    VISIT_COMPLETED: "VISIT_COMPLETED",
    MEDICAL_HISTORY_VIEWED: "MEDICAL_HISTORY_VIEWED",
  },
  recordAuditLog: mockRecordAuditLog,
}));

vi.mock("@/modules/visits/visit.service", () => ({
  transitionVisitStatus: mockTransitionVisitStatus,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET } from "@/app/api/doctor/patients/[studentId]/history/route";
import {
  consultationInputSchema,
  prescriptionInputSchema,
} from "./clinical.schema";
import {
  CLINICAL_STUDENT_SELECT,
  CLINICAL_VISIT_HISTORY_SELECT,
  getConsultationContext,
  getPatientHistory,
  startDoctorVisit,
} from "./clinical.service";

const DOCTOR_USER = {
  id: "doc_1",
  name: "Dr. Abebe Kebede",
  email: "abebe@jucis.test",
  role: "DOCTOR" as const,
  isActive: true,
};

const SAMPLE_STUDENT_HISTORY = {
  id: "stu_1",
  studentId: "JU/0012/15",
  patientNumber: "JU-000012",
  firstName: "Chaltu",
  lastName: "Tadesse",
  sex: "FEMALE" as const,
  dateOfBirth: new Date("2003-05-15T00:00:00.000Z"),
  faculty: "Institute of Technology",
  department: "Software Engineering",
  academicYear: 3,
  phone: "+251911000000",
  email: "chaltu@ju.edu.et",
  visits: [
    {
      id: "visit_2",
      reason: "Persistent headache",
      status: "COMPLETED" as const,
      createdAt: new Date("2026-12-10T09:00:00.000Z"),
      completedAt: new Date("2026-12-10T09:30:00.000Z"),
      doctor: { id: "doc_1", name: "Dr. Abebe Kebede" },
      medicalRecord: {
        id: "mr_1",
        diagnosis: "Tension headache",
        notes: "Hydration and rest advised.",
      },
      prescriptions: [
        {
          id: "rx_1",
          medication: "Paracetamol",
          dosage: "500mg",
          frequency: "Every 8 hours",
          duration: "3 days",
          instructions: "Take after meals",
        },
      ],
    },
  ],
};

describe("clinical module unit & RBAC tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          student: {
            findUnique: mockStudentFindUnique,
            findUniqueOrThrow: mockStudentFindUniqueOrThrow,
          },
          visit: {
            findUnique: mockVisitFindUnique,
            updateMany: mockVisitUpdateMany,
          },
        }),
    );
  });

  describe("clinical projections", () => {
    it("includes clinical fields for doctor history views", () => {
      expect(CLINICAL_STUDENT_SELECT.patientNumber).toBe(true);
      expect(CLINICAL_VISIT_HISTORY_SELECT.medicalRecord).toBeDefined();
      expect(CLINICAL_VISIT_HISTORY_SELECT.prescriptions).toBeDefined();
    });
  });

  describe("GET /api/doctor/patients/[studentId]/history", () => {
    it("returns 401 when unauthenticated", async () => {
      mockRequireRole.mockRejectedValue(new UnauthorizedError());

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/stu_1/history"),
        { params: Promise.resolve({ studentId: "stu_1" }) },
      );

      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    });

    it("returns 403 when caller is RECEPTIONIST", async () => {
      mockRequireRole.mockRejectedValue(
        new ForbiddenError("Insufficient role permissions"),
      );

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/stu_1/history"),
        { params: Promise.resolve({ studentId: "stu_1" }) },
      );

      expect(response.status).toBe(403);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(mockRequireRole).toHaveBeenCalledWith(["DOCTOR"]);
    });

    it("returns 403 when caller is ADMIN", async () => {
      mockRequireRole.mockRejectedValue(
        new ForbiddenError("Insufficient role permissions"),
      );

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/stu_1/history"),
        { params: Promise.resolve({ studentId: "stu_1" }) },
      );

      expect(response.status).toBe(403);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    });

    it("returns 400 when studentId is empty", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/%20/history"),
        { params: Promise.resolve({ studentId: "   " }) },
      );

      expect(response.status).toBe(400);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("returns 404 when student does not exist", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockStudentFindUnique.mockResolvedValue(null);

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/missing_1/history"),
        { params: Promise.resolve({ studentId: "missing_1" }) },
      );

      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });

    it("returns 200 with student, visits, and no-store header for DOCTOR", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockStudentFindUnique.mockResolvedValue(SAMPLE_STUDENT_HISTORY);

      const response = await GET(
        new Request("http://localhost/api/doctor/patients/stu_1/history"),
        { params: Promise.resolve({ studentId: "stu_1" }) },
      );
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(body.student.id).toBe("stu_1");
      expect(body.student.patientNumber).toBe("JU-000012");
      expect(body.visits).toHaveLength(1);
      expect(body.visits[0].medicalRecord.diagnosis).toBe("Tension headache");
      expect(body.visits[0].prescriptions).toHaveLength(1);
      expect(body.visits[0].doctor.name).toBe("Dr. Abebe Kebede");
    });
  });

  describe("getPatientHistory service", () => {
    it("enforces requireRole(['DOCTOR']) directly", async () => {
      mockRequireRole.mockRejectedValue(
        new ForbiddenError("Insufficient role permissions"),
      );

      await expect(getPatientHistory("stu_1")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(mockRequireRole).toHaveBeenCalledWith(["DOCTOR"]);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("records MEDICAL_HISTORY_VIEWED audit log when student exists", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockStudentFindUnique.mockResolvedValue(SAMPLE_STUDENT_HISTORY);

      const result = await getPatientHistory("stu_1");

      expect(result.ok).toBe(true);
      expect(mockRecordAuditLog).toHaveBeenCalledWith(expect.anything(), {
        userId: "doc_1",
        action: "MEDICAL_HISTORY_VIEWED",
        resourceType: "Student",
        resourceId: "stu_1",
      });
    });

    it("does not record audit log when student is not found", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockStudentFindUnique.mockResolvedValue(null);

      const result = await getPatientHistory("missing_stu");

      expect(result).toEqual({
        ok: false,
        code: "NOT_FOUND",
        error: "Student record was not found.",
      });
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });
  });

  describe("startDoctorVisit service", () => {
    it("enforces requireRole(['DOCTOR'])", async () => {
      mockRequireRole.mockRejectedValue(
        new ForbiddenError("Insufficient role permissions"),
      );

      await expect(startDoctorVisit("visit_1")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(mockRequireRole).toHaveBeenCalledWith(["DOCTOR"]);
      expect(mockTransitionVisitStatus).not.toHaveBeenCalled();
    });

    it("returns VALIDATION_ERROR for blank visitId", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);

      const result = await startDoctorVisit("   ");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("VALIDATION_ERROR");
      }
      expect(mockTransitionVisitStatus).not.toHaveBeenCalled();
    });

    it("delegates to transitionVisitStatus with WITH_DOCTOR", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockTransitionVisitStatus.mockResolvedValue({
        ok: true,
        visit: { id: "visit_1", status: "WITH_DOCTOR", doctorId: "doc_1" },
      });

      const result = await startDoctorVisit("visit_1");

      expect(result.ok).toBe(true);
      expect(mockTransitionVisitStatus).toHaveBeenCalledWith(
        "doc_1",
        "visit_1",
        { status: "WITH_DOCTOR" },
      );
    });
  });

  describe("consultation & prescription Zod schemas", () => {
    it("rejects empty or whitespace-only diagnosis", () => {
      const result = consultationInputSchema.safeParse({
        diagnosis: "   ",
        notes: "",
        prescriptions: [],
      });

      expect(result.success).toBe(false);
    });

    it("accepts diagnosis with optional notes and 0 prescriptions, trimming and normalizing blanks", () => {
      const result = consultationInputSchema.safeParse({
        diagnosis: "  Acute pharyngitis  ",
        notes: "   ",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.diagnosis).toBe("Acute pharyngitis");
        expect(result.data.notes).toBeUndefined();
        expect(result.data.prescriptions).toEqual([]);
      }
    });

    it("rejects prescription row missing medication, dosage, frequency, or duration", () => {
      const missingMedication = prescriptionInputSchema.safeParse({
        medication: " ",
        dosage: "500mg",
        frequency: "Every 8 hours",
        duration: "5 days",
      });
      expect(missingMedication.success).toBe(false);

      const missingDosage = prescriptionInputSchema.safeParse({
        medication: "Amoxicillin",
        dosage: "",
        frequency: "Every 8 hours",
        duration: "5 days",
      });
      expect(missingDosage.success).toBe(false);

      const missingFrequency = prescriptionInputSchema.safeParse({
        medication: "Amoxicillin",
        dosage: "500mg",
        frequency: "",
        duration: "5 days",
      });
      expect(missingFrequency.success).toBe(false);

      const missingDuration = prescriptionInputSchema.safeParse({
        medication: "Amoxicillin",
        dosage: "500mg",
        frequency: "Every 8 hours",
        duration: "",
      });
      expect(missingDuration.success).toBe(false);
    });

    it("trims prescription fields and normalizes empty instructions to undefined", () => {
      const result = consultationInputSchema.safeParse({
        diagnosis: "Bacterial tonsillitis",
        notes: "  Follow up in 5 days  ",
        prescriptions: [
          {
            medication: "  Amoxicillin  ",
            dosage: " 500mg ",
            frequency: " Every 8 hours ",
            duration: " 7 days ",
            instructions: "   ",
          },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.notes).toBe("Follow up in 5 days");
        expect(result.data.prescriptions[0]).toEqual({
          medication: "Amoxicillin",
          dosage: "500mg",
          frequency: "Every 8 hours",
          duration: "7 days",
          instructions: undefined,
        });
      }
    });
  });

  describe("getConsultationContext service", () => {
    it("throws UnauthorizedError (401) when unauthenticated", async () => {
      mockRequireRole.mockRejectedValue(new UnauthorizedError());

      await expect(getConsultationContext("visit_1")).rejects.toBeInstanceOf(
        UnauthorizedError,
      );
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("throws ForbiddenError (403) for RECEPTIONIST and ADMIN", async () => {
      mockRequireRole.mockRejectedValue(
        new ForbiddenError("Insufficient role permissions"),
      );

      await expect(getConsultationContext("visit_1")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(mockRequireRole).toHaveBeenCalledWith(["DOCTOR"]);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("returns VALIDATION_ERROR for blank visitId", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);

      const result = await getConsultationContext("   ");

      expect(result).toEqual({
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid visit identifier.",
      });
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("returns NOT_FOUND when visit does not exist", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockVisitFindUnique.mockResolvedValue(null);

      const result = await getConsultationContext("missing_visit");

      expect(result).toEqual({
        ok: false,
        code: "NOT_FOUND",
        error: "Visit was not found.",
      });
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });

    it("returns ALREADY_COMPLETED with studentId when visit is COMPLETED", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockVisitFindUnique.mockResolvedValue({
        id: "visit_2",
        studentId: "stu_1",
        doctorId: "doc_1",
        reason: "Headache",
        status: "COMPLETED",
        createdAt: new Date("2026-12-10T09:00:00.000Z"),
      });

      const result = await getConsultationContext("visit_2");

      expect(result).toEqual({
        ok: false,
        code: "ALREADY_COMPLETED",
        error: "This visit has already been completed.",
        studentId: "stu_1",
      });
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });

    it("returns FORBIDDEN when WITH_DOCTOR visit belongs to another doctor", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockVisitFindUnique.mockResolvedValue({
        id: "visit_3",
        studentId: "stu_1",
        doctorId: "doc_other",
        reason: "Fever",
        status: "WITH_DOCTOR",
        createdAt: new Date("2026-12-10T09:00:00.000Z"),
      });

      const result = await getConsultationContext("visit_3");

      expect(result).toEqual({
        ok: false,
        code: "FORBIDDEN",
        error: "This visit is currently assigned to another doctor.",
      });
      expect(mockStudentFindUniqueOrThrow).not.toHaveBeenCalled();
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });

    it("transitions WAITING visit to WITH_DOCTOR and logs VISIT_STARTED + MEDICAL_HISTORY_VIEWED", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockVisitFindUnique.mockResolvedValue({
        id: "visit_active",
        studentId: "stu_1",
        doctorId: null,
        reason: "Sore throat",
        status: "WAITING",
        createdAt: new Date("2026-12-15T08:00:00.000Z"),
      });
      mockVisitUpdateMany.mockResolvedValue({ count: 1 });
      mockStudentFindUniqueOrThrow.mockResolvedValue(SAMPLE_STUDENT_HISTORY);

      const result = await getConsultationContext("visit_active");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.visit.status).toBe("WITH_DOCTOR");
        expect(result.visit.doctorId).toBe("doc_1");
        expect(result.student.id).toBe("stu_1");
        expect(result.previousVisits).toHaveLength(1);
      }

      expect(mockVisitUpdateMany).toHaveBeenCalledWith({
        where: { id: "visit_active", status: "WAITING" },
        data: { status: "WITH_DOCTOR", doctorId: "doc_1" },
      });
      expect(mockRecordAuditLog).toHaveBeenNthCalledWith(1, expect.anything(), {
        userId: "doc_1",
        action: "VISIT_STARTED",
        resourceType: "Visit",
        resourceId: "visit_active",
      });
      expect(mockRecordAuditLog).toHaveBeenNthCalledWith(2, expect.anything(), {
        userId: "doc_1",
        action: "MEDICAL_HISTORY_VIEWED",
        resourceType: "Student",
        resourceId: "stu_1",
      });
    });

    it("returns CONFLICT when WAITING visit was claimed concurrently", async () => {
      mockRequireRole.mockResolvedValue(DOCTOR_USER);
      mockVisitFindUnique.mockResolvedValue({
        id: "visit_race",
        studentId: "stu_1",
        doctorId: null,
        reason: "Cough",
        status: "WAITING",
        createdAt: new Date("2026-12-15T08:00:00.000Z"),
      });
      mockVisitUpdateMany.mockResolvedValue({ count: 0 });

      const result = await getConsultationContext("visit_race");

      expect(result).toEqual({
        ok: false,
        code: "CONFLICT",
        error:
          "This visit was claimed or updated concurrently. Please refresh the queue.",
      });
      expect(mockRecordAuditLog).not.toHaveBeenCalled();
    });
  });
});
