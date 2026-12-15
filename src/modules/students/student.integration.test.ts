import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockRequireRole } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireRole: mockRequireRole,
}));

import { AuditAction } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { getPatientHistory } from "@/modules/clinical/clinical.service";
import {
  getStudentProfileById,
  registerStudent,
  searchStudentByIdentifier,
} from "./student.service";

const RUN_TAG = `IT4_${Date.now()}`;
const createdStudentIds: string[] = [];
let actorId: string;

describe("student registration integration (Postgres)", () => {
  beforeAll(async () => {
    const actor = await prisma.user.create({
      data: {
        name: "Integration Receptionist",
        email: `rec_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "RECEPTIONIST",
        isActive: true,
      },
    });
    actorId = actor.id;
  });

  afterAll(async () => {
    if (createdStudentIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          resourceType: "Student",
          resourceId: { in: createdStudentIds },
        },
      });
      await prisma.student.deleteMany({
        where: { id: { in: createdStudentIds } },
      });
    }
    if (actorId) {
      await prisma.auditLog.deleteMany({ where: { userId: actorId } });
      await prisma.user.delete({ where: { id: actorId } });
    }
    await prisma.$disconnect();
  });

  it("creates a Student with JU-XXXXXX patientNumber and an atomic STUDENT_CREATED AuditLog", async () => {
    const studentId = `${RUN_TAG}_001`;
    const result = await registerStudent(actorId, {
      studentId,
      firstName: "Mekdes",
      lastName: "Alemu",
      sex: "FEMALE",
      dateOfBirth: "2003-09-12",
      faculty: "Institute of Technology",
      department: "Computer Science",
      academicYear: 3,
      phone: "+251911000111",
      email: "mekdes@ju.edu.et",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    createdStudentIds.push(result.student.id);
    expect(result.student.patientNumber).toMatch(/^JU-\d{6}$/);
    expect(result.student.studentId).toBe(studentId);

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "STUDENT_CREATED",
        resourceType: "Student",
        resourceId: result.student.id,
        userId: actorId,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("assigns strictly distinct patientNumbers for concurrent registrations", async () => {
    const [resA, resB] = await Promise.all([
      registerStudent(actorId, {
        studentId: `${RUN_TAG}_CONC_A`,
        firstName: "Dawit",
        lastName: "Kebede",
        sex: "MALE",
        dateOfBirth: "2002-03-10",
        faculty: "Natural Sciences",
        department: "Mathematics",
        academicYear: 4,
      }),
      registerStudent(actorId, {
        studentId: `${RUN_TAG}_CONC_B`,
        firstName: "Hanna",
        lastName: "Tesfaye",
        sex: "FEMALE",
        dateOfBirth: "2004-07-21",
        faculty: "Business and Economics",
        department: "Accounting",
        academicYear: 2,
      }),
    ]);

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    if (!resA.ok || !resB.ok) return;

    createdStudentIds.push(resA.student.id, resB.student.id);
    expect(resA.student.patientNumber).toMatch(/^JU-\d{6}$/);
    expect(resB.student.patientNumber).toMatch(/^JU-\d{6}$/);
    expect(resA.student.patientNumber).not.toBe(resB.student.patientNumber);
  });

  it("returns DUPLICATE_STUDENT_ID without creating a second Student or extra AuditLog", async () => {
    const duplicateUniversityId = `${RUN_TAG}_DUP`;
    const first = await registerStudent(actorId, {
      studentId: duplicateUniversityId,
      firstName: "Biniyam",
      lastName: "Girma",
      sex: "MALE",
      dateOfBirth: "2001-11-05",
      faculty: "Medicine",
      department: "Medicine",
      academicYear: 5,
    });

    expect(first.ok).toBe(true);
    if (!first.ok) return;
    createdStudentIds.push(first.student.id);

    const second = await registerStudent(actorId, {
      studentId: duplicateUniversityId,
      firstName: "Biniyam",
      lastName: "Girma",
      sex: "MALE",
      dateOfBirth: "2001-11-05",
      faculty: "Medicine",
      department: "Medicine",
      academicYear: 5,
    });

    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.code).toBe("DUPLICATE_STUDENT_ID");
    if (second.code !== "DUPLICATE_STUDENT_ID") return;
    expect(second.existingStudent?.id).toBe(first.student.id);
    expect(second.existingStudent?.patientNumber).toBe(
      first.student.patientNumber,
    );

    const studentCount = await prisma.student.count({
      where: { studentId: duplicateUniversityId },
    });
    expect(studentCount).toBe(1);

    const auditCount = await prisma.auditLog.count({
      where: {
        action: "STUDENT_CREATED",
        resourceType: "Student",
        resourceId: first.student.id,
      },
    });
    expect(auditCount).toBe(1);
  });

  it("rolls back Student creation when AuditLog creation fails inside the transaction", async () => {
    const rollbackStudentId = `${RUN_TAG}_ROLLBACK`;

    await expect(
      registerStudent("nonexistent_actor_id_fk_violation", {
        studentId: rollbackStudentId,
        firstName: "Yonas",
        lastName: "Bekele",
        sex: "MALE",
        dateOfBirth: "2003-01-15",
        faculty: "Engineering",
        department: "Civil Engineering",
        academicYear: 3,
      }),
    ).rejects.toThrow();

    const persisted = await prisma.student.findUnique({
      where: { studentId: rollbackStudentId },
    });
    expect(persisted).toBeNull();
  });
});

describe("student search & profile integration (Postgres)", () => {
  let doctorId: string;
  let searchActorId: string;
  let searchStudentRecordId: string;
  let searchStudentUniversityId: string;
  let searchStudentPatientNumber: string;
  const searchCreatedStudentIds: string[] = [];
  const searchCreatedVisitIds: string[] = [];

  beforeAll(async () => {
    const doctor = await prisma.user.create({
      data: {
        name: "Dr. Search Integration",
        email: `doc_search_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "DOCTOR",
        isActive: true,
      },
    });
    doctorId = doctor.id;

    const searchActor = await prisma.user.create({
      data: {
        name: "Reception Search Integration",
        email: `rec_search_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "RECEPTIONIST",
        isActive: true,
      },
    });
    searchActorId = searchActor.id;

    searchStudentUniversityId = `RU_${RUN_TAG}_CASE`;
    const created = await registerStudent(searchActorId, {
      studentId: searchStudentUniversityId,
      firstName: "Dawit",
      lastName: "Mulugeta",
      sex: "MALE",
      dateOfBirth: "2002-11-04",
      faculty: "Institute of Technology",
      department: "Electrical Engineering",
      academicYear: 4,
      phone: "+251911223344",
      email: "dawit@ju.edu.et",
    });

    if (!created.ok) {
      throw new Error("Failed to seed student for search integration tests");
    }

    searchStudentRecordId = created.student.id;
    searchStudentPatientNumber = created.student.patientNumber;
    searchCreatedStudentIds.push(created.student.id);

    const visit = await prisma.visit.create({
      data: {
        studentId: created.student.id,
        doctorId,
        reason: "Headache and fever",
        status: "COMPLETED",
        completedAt: new Date(),
        medicalRecord: {
          create: {
            diagnosis: "Tension headache",
            notes: "Hydration and rest advised",
          },
        },
        prescriptions: {
          create: [
            {
              medication: "Paracetamol",
              dosage: "500mg",
              frequency: "TID",
              duration: "3 days",
              instructions: "After meals",
            },
          ],
        },
      },
    });
    searchCreatedVisitIds.push(visit.id);
  });

  afterAll(async () => {
    if (searchCreatedVisitIds.length > 0) {
      await prisma.prescription.deleteMany({
        where: { visitId: { in: searchCreatedVisitIds } },
      });
      await prisma.medicalRecord.deleteMany({
        where: { visitId: { in: searchCreatedVisitIds } },
      });
      await prisma.visit.deleteMany({
        where: { id: { in: searchCreatedVisitIds } },
      });
    }
    if (searchCreatedStudentIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          resourceType: "Student",
          resourceId: { in: searchCreatedStudentIds },
        },
      });
      await prisma.student.deleteMany({
        where: { id: { in: searchCreatedStudentIds } },
      });
    }
    if (doctorId) {
      await prisma.auditLog.deleteMany({ where: { userId: doctorId } });
      await prisma.user.delete({ where: { id: doctorId } });
    }
    if (searchActorId) {
      await prisma.auditLog.deleteMany({ where: { userId: searchActorId } });
      await prisma.user.delete({ where: { id: searchActorId } });
    }
  });

  it("matches studentId case-insensitively", async () => {
    const result = await searchStudentByIdentifier({
      query: searchStudentUniversityId.toLowerCase(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok || !result.found) return;
    expect(result.student.id).toBe(searchStudentRecordId);
    expect(result.student.studentId).toBe(searchStudentUniversityId);
  });

  it("matches patientNumber case-insensitively", async () => {
    const result = await searchStudentByIdentifier({
      query: searchStudentPatientNumber.toLowerCase(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok || !result.found) return;
    expect(result.student.id).toBe(searchStudentRecordId);
    expect(result.student.patientNumber).toBe(searchStudentPatientNumber);
  });

  it("returns found: false for non-matching or partial substrings", async () => {
    const partial = await searchStudentByIdentifier({
      query: searchStudentUniversityId.slice(0, 6),
    });
    expect(partial).toEqual({ ok: true, found: false, student: null });

    const missing = await searchStudentByIdentifier({
      query: "NONEXISTENT-999999",
    });
    expect(missing).toEqual({ ok: true, found: false, student: null });
  });

  it("excludes visits, medicalRecord, and prescriptions from search and non-doctor profile queries", async () => {
    const searchRes = await searchStudentByIdentifier({
      query: searchStudentUniversityId,
    });
    expect(searchRes.ok).toBe(true);
    if (searchRes.ok && searchRes.found) {
      expect(searchRes.student).not.toHaveProperty("visits");
      expect(searchRes.student).not.toHaveProperty("medicalRecord");
      expect(searchRes.student).not.toHaveProperty("prescriptions");
    }

    const profileRes = await getStudentProfileById(searchStudentRecordId);
    expect(profileRes.ok).toBe(true);
    if (profileRes.ok) {
      expect(profileRes.student).not.toHaveProperty("visits");
      expect(profileRes.student).not.toHaveProperty("medicalRecord");
      expect(profileRes.student).not.toHaveProperty("prescriptions");
    }
  });

  it("returns clinical history and inserts MEDICAL_HISTORY_VIEWED AuditLog for DOCTOR", async () => {
    mockRequireRole.mockResolvedValue({
      id: doctorId,
      role: "DOCTOR",
      isActive: true,
    });

    const historyRes = await getPatientHistory(searchStudentRecordId);
    expect(historyRes.ok).toBe(true);
    if (!historyRes.ok) return;

    expect(historyRes.student.id).toBe(searchStudentRecordId);
    expect(historyRes.visits).toHaveLength(1);
    expect(historyRes.visits[0]?.medicalRecord?.diagnosis).toBe(
      "Tension headache",
    );

    const auditEntry = await prisma.auditLog.findFirst({
      where: {
        userId: doctorId,
        action: AuditAction.MEDICAL_HISTORY_VIEWED,
        resourceType: "Student",
        resourceId: searchStudentRecordId,
      },
    });
    expect(auditEntry).not.toBeNull();
  });
});
