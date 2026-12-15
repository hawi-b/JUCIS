import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  mockRequireRole,
  mockFindUnique,
  mockFindFirst,
  mockTransaction,
  mockRecordAuditLog,
} = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockFindUnique: vi.fn(),
  mockFindFirst: vi.fn(),
  mockTransaction: vi.fn(),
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
    student: {
      findUnique: mockFindUnique,
      findFirst: mockFindFirst,
    },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditAction: {
    STUDENT_CREATED: "STUDENT_CREATED",
  },
  recordAuditLog: mockRecordAuditLog,
}));

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import {
  registerStudentSchema,
  searchStudentSchema,
  studentRecordIdSchema,
} from "./student.schema";
import {
  registerStudentAction,
  searchStudentAction,
} from "./student.actions";
import {
  getStudentProfileById,
  SAFE_STUDENT_SELECT,
  searchStudentByIdentifier,
} from "./student.service";

const VALID_PAYLOAD = {
  studentId: "RU1234/14",
  firstName: "Abebe",
  lastName: "Bikila",
  sex: "MALE",
  dateOfBirth: "2003-05-14",
  faculty: "Institute of Technology",
  department: "Software Engineering",
  academicYear: "3",
  phone: "+251911223344",
  email: "abebe@ju.edu.et",
};

function buildFormData(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    fd.set(k, v);
  }
  return fd;
}

describe("registerStudentSchema", () => {
  it("accepts a valid payload and normalizes optional empty strings to null", () => {
    const parsed = registerStudentSchema.safeParse({
      ...VALID_PAYLOAD,
      phone: "   ",
      email: "",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.phone).toBeNull();
    expect(parsed.data.email).toBeNull();
    expect(parsed.data.academicYear).toBe(3);
    expect(parsed.data.dateOfBirth).toEqual(new Date(Date.UTC(2003, 4, 14)));
  });

  it("rejects missing required fields", () => {
    const parsed = registerStudentSchema.safeParse({});
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const paths = parsed.error.issues.map((i) => i.path[0]);
    expect(paths).toContain("studentId");
    expect(paths).toContain("firstName");
    expect(paths).toContain("lastName");
    expect(paths).toContain("sex");
    expect(paths).toContain("dateOfBirth");
    expect(paths).toContain("faculty");
    expect(paths).toContain("department");
    expect(paths).toContain("academicYear");
  });

  it("rejects invalid sex, non-existent calendar date, future dateOfBirth, out-of-range academicYear, and malformed email", () => {
    const futureYear = new Date().getUTCFullYear() + 2;

    expect(
      registerStudentSchema.safeParse({ ...VALID_PAYLOAD, sex: "OTHER" })
        .success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({
        ...VALID_PAYLOAD,
        dateOfBirth: "2024-02-30",
      }).success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({
        ...VALID_PAYLOAD,
        dateOfBirth: `${futureYear}-01-01`,
      }).success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({ ...VALID_PAYLOAD, academicYear: 0 })
        .success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({ ...VALID_PAYLOAD, academicYear: 9 })
        .success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({ ...VALID_PAYLOAD, academicYear: 2.5 })
        .success,
    ).toBe(false);

    expect(
      registerStudentSchema.safeParse({
        ...VALID_PAYLOAD,
        email: "not-an-email",
      }).success,
    ).toBe(false);
  });
});

describe("SAFE_STUDENT_SELECT", () => {
  it("never includes clinical relations", () => {
    const keys = Object.keys(SAFE_STUDENT_SELECT);
    expect(keys).not.toContain("visits");
    expect(keys).not.toContain("medicalRecord");
    expect(keys).not.toContain("prescriptions");
  });
});

describe("registerStudentAction RBAC and service delegation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("denies unauthenticated callers without touching the database", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData(VALID_PAYLOAD),
    );

    expect(result.status).toBe("error");
    expect(mockRequireRole).toHaveBeenCalledWith(["RECEPTIONIST", "ADMIN"]);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("denies DOCTOR role (403) without touching the database", async () => {
    mockRequireRole.mockRejectedValue(
      new ForbiddenError("Insufficient role permissions"),
    );

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData(VALID_PAYLOAD),
    );

    expect(result.status).toBe("error");
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("denies inactive or unprovisioned users (403) without touching the database", async () => {
    mockRequireRole.mockRejectedValue(
      new ForbiddenError("Staff account is inactive"),
    );

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData(VALID_PAYLOAD),
    );

    expect(result.status).toBe("error");
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("allows RECEPTIONIST to register a student atomically with audit log", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_rec_1",
      role: "RECEPTIONIST",
      isActive: true,
    });
    mockFindUnique.mockResolvedValue(null);

    const createdStudent = {
      id: "stu_1",
      studentId: "RU1234/14",
      patientNumber: "JU-000001",
      firstName: "Abebe",
      lastName: "Bikila",
      sex: "MALE" as const,
      dateOfBirth: new Date(Date.UTC(2003, 4, 14)),
      faculty: "Institute of Technology",
      department: "Software Engineering",
      academicYear: 3,
      phone: "+251911223344",
      email: "abebe@ju.edu.et",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockTransaction.mockImplementation(async (fn) => {
      const tx = {
        student: {
          create: vi.fn().mockResolvedValue(createdStudent),
        },
      };
      return fn(tx);
    });
    mockRecordAuditLog.mockResolvedValue({ id: "audit_1" });

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData(VALID_PAYLOAD),
    );

    expect(result).toEqual({
      status: "success",
      student: createdStudent,
    });
    expect(mockRecordAuditLog).toHaveBeenCalledWith(expect.anything(), {
      userId: "user_rec_1",
      action: "STUDENT_CREATED",
      resourceType: "Student",
      resourceId: "stu_1",
    });
  });

  it("allows ADMIN to register a student", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_admin_1",
      role: "ADMIN",
      isActive: true,
    });
    mockFindUnique.mockResolvedValue(null);

    const createdStudent = {
      id: "stu_2",
      studentId: "RU5678/15",
      patientNumber: "JU-000002",
      firstName: "Chaltu",
      lastName: "Tadesse",
      sex: "FEMALE" as const,
      dateOfBirth: new Date(Date.UTC(2004, 1, 20)),
      faculty: "Public Health",
      department: "Nursing",
      academicYear: 2,
      phone: null,
      email: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockTransaction.mockImplementation(async (fn) => {
      const tx = {
        student: {
          create: vi.fn().mockResolvedValue(createdStudent),
        },
      };
      return fn(tx);
    });
    mockRecordAuditLog.mockResolvedValue({ id: "audit_2" });

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData({
        ...VALID_PAYLOAD,
        studentId: "RU5678/15",
        firstName: "Chaltu",
        lastName: "Tadesse",
        sex: "FEMALE",
        dateOfBirth: "2004-02-20",
        faculty: "Public Health",
        department: "Nursing",
        academicYear: "2",
        phone: "",
        email: "",
      }),
    );

    expect(result).toEqual({
      status: "success",
      student: createdStudent,
    });
  });

  it("returns duplicate status with existingStudent and no clinical fields when studentId already exists", async () => {
    mockRequireRole.mockResolvedValue({
      id: "user_rec_1",
      role: "RECEPTIONIST",
      isActive: true,
    });

    const existingStudent = {
      id: "stu_existing",
      studentId: "RU1234/14",
      patientNumber: "JU-000001",
      firstName: "Abebe",
      lastName: "Bikila",
      sex: "MALE" as const,
      dateOfBirth: new Date(Date.UTC(2003, 4, 14)),
      faculty: "Institute of Technology",
      department: "Software Engineering",
      academicYear: 3,
      phone: null,
      email: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mockFindUnique.mockResolvedValue(existingStudent);

    const result = await registerStudentAction(
      { status: "idle" },
      buildFormData(VALID_PAYLOAD),
    );

    expect(result.status).toBe("duplicate");
    if (result.status !== "duplicate") return;
    expect(result.existingStudent).toEqual(existingStudent);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

describe("searchStudentSchema & studentRecordIdSchema", () => {
  it("trims surrounding whitespace and accepts valid identifiers", () => {
    const parsed = searchStudentSchema.safeParse({ query: "  RU1234/14  " });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.query).toBe("RU1234/14");
  });

  it("rejects empty, 1-char, and >64-char search queries", () => {
    expect(searchStudentSchema.safeParse({ query: "   " }).success).toBe(false);
    expect(searchStudentSchema.safeParse({ query: "A" }).success).toBe(false);
    expect(
      searchStudentSchema.safeParse({ query: "X".repeat(65) }).success,
    ).toBe(false);
  });

  it("validates studentRecordIdSchema", () => {
    expect(studentRecordIdSchema.safeParse("  stu_123  ").success).toBe(true);
    expect(studentRecordIdSchema.safeParse("   ").success).toBe(false);
    expect(studentRecordIdSchema.safeParse("X".repeat(65)).success).toBe(false);
  });
});

describe("searchStudentAction RBAC & service delegation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns error state on UnauthorizedError without querying Prisma", async () => {
    mockRequireRole.mockRejectedValue(new UnauthorizedError());

    const result = await searchStudentAction(
      { status: "idle" },
      buildFormData({ query: "RU1234/14" }),
    );

    expect(result.status).toBe("error");
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it("returns error state on ForbiddenError without querying Prisma", async () => {
    mockRequireRole.mockRejectedValue(new ForbiddenError());

    const result = await searchStudentAction(
      { status: "idle" },
      buildFormData({ query: "RU1234/14" }),
    );

    expect(result.status).toBe("error");
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it("allows RECEPTIONIST, DOCTOR, and ADMIN to search", async () => {
    const matchedStudent = {
      id: "stu_1",
      studentId: "RU1234/14",
      patientNumber: "JU-000001",
      firstName: "Abebe",
      lastName: "Bikila",
      sex: "MALE" as const,
      dateOfBirth: new Date(Date.UTC(2003, 4, 14)),
      faculty: "Institute of Technology",
      department: "Software Engineering",
      academicYear: 3,
      phone: null,
      email: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    for (const role of ["RECEPTIONIST", "DOCTOR", "ADMIN"] as const) {
      mockRequireRole.mockResolvedValue({
        id: `user_${role.toLowerCase()}`,
        role,
        isActive: true,
      });
      mockFindFirst.mockResolvedValue(matchedStudent);

      const result = await searchStudentAction(
        { status: "idle" },
        buildFormData({ query: "ru1234/14" }),
      );

      expect(result).toEqual({ status: "found", student: matchedStudent });
    }
  });

  it("searchStudentByIdentifier and getStudentProfileById use SAFE_STUDENT_SELECT only", async () => {
    mockFindFirst.mockResolvedValue(null);
    const searchRes = await searchStudentByIdentifier({ query: "JU-000001" });
    expect(searchRes).toEqual({ ok: true, found: false, student: null });
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { studentId: { equals: "JU-000001", mode: "insensitive" } },
          { patientNumber: { equals: "JU-000001", mode: "insensitive" } },
        ],
      },
      select: SAFE_STUDENT_SELECT,
    });

    mockFindUnique.mockResolvedValue(null);
    const profileRes = await getStudentProfileById("stu_missing");
    expect(profileRes.ok).toBe(false);
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: "stu_missing" },
      select: SAFE_STUDENT_SELECT,
    });
  });
});
