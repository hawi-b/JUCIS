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
import { getPatientHistory, startDoctorVisit } from "./clinical.service";

const RUN_TAG = `IT7_${Date.now()}`;
const createdStudentIds: string[] = [];
const createdVisitIds: string[] = [];
const createdUserIds: string[] = [];

let doctorId: string;
let studentId: string;
let completedVisitId: string;
let waitingVisitId: string;

describe("clinical module integration (Postgres)", () => {
  beforeAll(async () => {
    const doctor = await prisma.user.create({
      data: {
        name: "Dr. Integration Clinical",
        email: `doc_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "DOCTOR",
        isActive: true,
      },
    });
    doctorId = doctor.id;
    createdUserIds.push(doctor.id);

    mockRequireRole.mockResolvedValue(doctor);

    const student = await prisma.student.create({
      data: {
        studentId: `${RUN_TAG}_STU`,
        firstName: "Bikila",
        lastName: "Gemechu",
        sex: "MALE",
        dateOfBirth: new Date(Date.UTC(2002, 8, 10)),
        faculty: "College of Natural Sciences",
        department: "Biology",
        academicYear: 4,
        phone: "+251911223344",
        email: `stu_${RUN_TAG.toLowerCase()}@ju.edu.et`,
      },
    });
    studentId = student.id;
    createdStudentIds.push(student.id);

    const completedVisit = await prisma.visit.create({
      data: {
        studentId: student.id,
        doctorId: doctor.id,
        reason: "Fever and cough",
        status: "COMPLETED",
        createdAt: new Date(Date.now() - 60 * 60 * 1000),
        completedAt: new Date(Date.now() - 30 * 60 * 1000),
        medicalRecord: {
          create: {
            diagnosis: "Upper respiratory tract infection",
            notes: "Advise rest and fluids.",
          },
        },
        prescriptions: {
          create: [
            {
              medication: "Amoxicillin",
              dosage: "500mg",
              frequency: "Every 8 hours",
              duration: "7 days",
              instructions: "Complete full course",
            },
          ],
        },
      },
    });
    completedVisitId = completedVisit.id;
    createdVisitIds.push(completedVisit.id);

    const waitingVisit = await prisma.visit.create({
      data: {
        studentId: student.id,
        reason: "Follow-up checkup",
        status: "WAITING",
        createdAt: new Date(),
      },
    });
    waitingVisitId = waitingVisit.id;
    createdVisitIds.push(waitingVisit.id);
  });

  afterAll(async () => {
    if (createdStudentIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          resourceType: "Student",
          resourceId: { in: createdStudentIds },
        },
      });
    }

    if (createdVisitIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          resourceType: "Visit",
          resourceId: { in: createdVisitIds },
        },
      });
      await prisma.visit.deleteMany({
        where: { id: { in: createdVisitIds } },
      });
    }

    if (createdStudentIds.length > 0) {
      await prisma.student.deleteMany({
        where: { id: { in: createdStudentIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  });

  it("reads full clinical history newest-first and records MEDICAL_HISTORY_VIEWED", async () => {
    const result = await getPatientHistory(studentId);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.student.id).toBe(studentId);
    expect(result.student.firstName).toBe("Bikila");
    expect(result.visits).toHaveLength(2);

    // Newest first: waitingVisitId then completedVisitId
    expect(result.visits[0]?.id).toBe(waitingVisitId);
    expect(result.visits[1]?.id).toBe(completedVisitId);
    expect(result.visits[1]?.doctor?.name).toBe("Dr. Integration Clinical");
    expect(result.visits[1]?.medicalRecord?.diagnosis).toBe(
      "Upper respiratory tract infection",
    );
    expect(result.visits[1]?.medicalRecord?.notes).toBe(
      "Advise rest and fluids.",
    );
    expect(result.visits[1]?.prescriptions).toHaveLength(1);
    expect(result.visits[1]?.prescriptions[0]?.medication).toBe("Amoxicillin");

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        userId: doctorId,
        action: AuditAction.MEDICAL_HISTORY_VIEWED,
        resourceType: "Student",
        resourceId: studentId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(auditLog).not.toBeNull();
  });

  it("transitions WAITING visit to WITH_DOCTOR and logs VISIT_STARTED", async () => {
    const result = await startDoctorVisit(waitingVisitId);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.visit.status).toBe("WITH_DOCTOR");
    expect(result.visit.doctorId).toBe(doctorId);

    const auditLog = await prisma.auditLog.findFirst({
      where: {
        userId: doctorId,
        action: AuditAction.VISIT_STARTED,
        resourceType: "Visit",
        resourceId: waitingVisitId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(auditLog).not.toBeNull();
  });
});
