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
import {
  getConsultationContext,
  getPatientHistory,
  startDoctorVisit,
} from "./clinical.service";

const RUN_TAG = `IT7_${Date.now()}`;
const createdStudentIds: string[] = [];
const createdVisitIds: string[] = [];
const createdUserIds: string[] = [];

let doctorId: string;
let otherDoctorId: string;
let studentId: string;
let completedVisitId: string;
let waitingVisitId: string;
let consultWaitingVisitId: string;
let otherDoctorVisitId: string;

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

    const otherDoctor = await prisma.user.create({
      data: {
        name: "Dr. Other Integration",
        email: `doc_other_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "DOCTOR",
        isActive: true,
      },
    });
    otherDoctorId = otherDoctor.id;
    createdUserIds.push(otherDoctor.id);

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

    const consultWaitingVisit = await prisma.visit.create({
      data: {
        studentId: student.id,
        reason: "Acute stomachache",
        status: "WAITING",
        createdAt: new Date(Date.now() + 1000),
      },
    });
    consultWaitingVisitId = consultWaitingVisit.id;
    createdVisitIds.push(consultWaitingVisit.id);

    const otherDoctorVisit = await prisma.visit.create({
      data: {
        studentId: student.id,
        doctorId: otherDoctorId,
        reason: "Assigned to other doctor",
        status: "WITH_DOCTOR",
        createdAt: new Date(Date.now() + 2000),
      },
    });
    otherDoctorVisitId = otherDoctorVisit.id;
    createdVisitIds.push(otherDoctorVisit.id);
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
    expect(result.visits).toHaveLength(4);

    // Newest first: otherDoctorVisitId -> consultWaitingVisitId -> waitingVisitId -> completedVisitId
    expect(result.visits[0]?.id).toBe(otherDoctorVisitId);
    expect(result.visits[1]?.id).toBe(consultWaitingVisitId);
    expect(result.visits[2]?.id).toBe(waitingVisitId);
    expect(result.visits[3]?.id).toBe(completedVisitId);
    expect(result.visits[3]?.doctor?.name).toBe("Dr. Integration Clinical");
    expect(result.visits[3]?.medicalRecord?.diagnosis).toBe(
      "Upper respiratory tract infection",
    );
    expect(result.visits[3]?.medicalRecord?.notes).toBe(
      "Advise rest and fluids.",
    );
    expect(result.visits[3]?.prescriptions).toHaveLength(1);
    expect(result.visits[3]?.prescriptions[0]?.medication).toBe("Amoxicillin");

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

  it("getConsultationContext claims WAITING visit, excludes active visit, and writes VISIT_STARTED + MEDICAL_HISTORY_VIEWED", async () => {
    const result = await getConsultationContext(consultWaitingVisitId);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.visit.id).toBe(consultWaitingVisitId);
    expect(result.visit.status).toBe("WITH_DOCTOR");
    expect(result.visit.doctorId).toBe(doctorId);
    expect(
      result.previousVisits.some((v) => v.id === consultWaitingVisitId),
    ).toBe(false);

    const startedLog = await prisma.auditLog.findFirst({
      where: {
        userId: doctorId,
        action: AuditAction.VISIT_STARTED,
        resourceType: "Visit",
        resourceId: consultWaitingVisitId,
      },
    });
    expect(startedLog).not.toBeNull();

    const historyLog = await prisma.auditLog.findFirst({
      where: {
        userId: doctorId,
        action: AuditAction.MEDICAL_HISTORY_VIEWED,
        resourceType: "Student",
        resourceId: studentId,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(historyLog).not.toBeNull();
  });

  it("getConsultationContext returns FORBIDDEN for WITH_DOCTOR visit owned by another doctor", async () => {
    const result = await getConsultationContext(otherDoctorVisitId);

    expect(result).toEqual({
      ok: false,
      code: "FORBIDDEN",
      error: "This visit is currently assigned to another doctor.",
    });
  });

  it("getConsultationContext returns ALREADY_COMPLETED with studentId for COMPLETED visit", async () => {
    const result = await getConsultationContext(completedVisitId);

    expect(result).toEqual({
      ok: false,
      code: "ALREADY_COMPLETED",
      error: "This visit has already been completed.",
      studentId,
    });
  });
});
