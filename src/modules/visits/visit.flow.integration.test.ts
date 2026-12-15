import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import {
  registerStudent,
  searchStudentByIdentifier,
} from "@/modules/students/student.service";
import { createVisit, getTodayQueue } from "./visit.service";

const RUN_TAG = `IT11_${Date.now()}`;
const createdStudentIds: string[] = [];
const createdVisitIds: string[] = [];
const createdUserIds: string[] = [];

let receptionistId: string;

describe("reception visit creation flow integration (Postgres)", () => {
  beforeAll(async () => {
    const receptionist = await prisma.user.create({
      data: {
        name: "Integration Flow Receptionist",
        email: `rec_flow_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "RECEPTIONIST",
        isActive: true,
      },
    });
    receptionistId = receptionist.id;
    createdUserIds.push(receptionistId);
  });

  afterAll(async () => {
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

    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }

    await prisma.$disconnect();
  });

  it("Scenario 1: first-time student search miss -> register -> add to waiting queue -> appears in reception queue", async () => {
    const universityId = `RU/${RUN_TAG}/S1`;

    // 1. Search miss
    const searchMiss = await searchStudentByIdentifier({ query: universityId });
    expect(searchMiss).toEqual({
      ok: true,
      found: false,
      student: null,
    });

    // 2. Register student
    const queueBefore = await getTodayQueue("RECEPTIONIST");
    const regResult = await registerStudent(receptionistId, {
      studentId: universityId,
      firstName: "Chaltu",
      lastName: "Bekele",
      sex: "FEMALE",
      dateOfBirth: "2004-03-10",
      faculty: "Institute of Technology",
      department: "Computer Science",
      academicYear: 2,
    });

    expect(regResult.ok).toBe(true);
    if (!regResult.ok) return;
    createdStudentIds.push(regResult.student.id);

    expect(regResult.student.patientNumber).toMatch(/^JU-\d{6}$/);

    const studentAudit = await prisma.auditLog.findFirst({
      where: {
        userId: receptionistId,
        action: "STUDENT_CREATED",
        resourceType: "Student",
        resourceId: regResult.student.id,
      },
    });
    expect(studentAudit).not.toBeNull();

    // 3. Create WAITING visit
    const visitResult = await createVisit(receptionistId, {
      studentId: regResult.student.id,
      reason: "Fever and sore throat",
    });

    expect(visitResult.ok).toBe(true);
    if (!visitResult.ok) return;
    createdVisitIds.push(visitResult.visit.id);

    expect(visitResult.visit.status).toBe("WAITING");
    expect(visitResult.visit.studentId).toBe(regResult.student.id);

    const visitAudit = await prisma.auditLog.findFirst({
      where: {
        userId: receptionistId,
        action: "VISIT_CREATED",
        resourceType: "Visit",
        resourceId: visitResult.visit.id,
      },
    });
    expect(visitAudit).not.toBeNull();

    // 4. Verify reception queue includes new visit and updated counts
    const queueAfter = await getTodayQueue("RECEPTIONIST");
    expect("items" in queueAfter).toBe(true);
    if (!("items" in queueAfter)) return;
    const queuedItem = queueAfter.items.find(
      (item) => item.id === visitResult.visit.id,
    );
    expect(queuedItem).toBeDefined();
    expect(queuedItem?.status).toBe("WAITING");
    expect(queuedItem?.student.patientNumber).toBe(
      regResult.student.patientNumber,
    );
    expect(queueAfter.counts.waiting).toBe(queueBefore.counts.waiting + 1);
    expect(queueAfter.counts.total).toBe(queueBefore.counts.total + 1);
  });

  it("Scenario 3: returning student search hit -> add to waiting queue without duplicate student row, and guards duplicate open visit", async () => {
    const universityId = `RU/${RUN_TAG}/S3`;

    const existing = await prisma.student.create({
      data: {
        studentId: universityId,
        firstName: "Dawit",
        lastName: "Tadesse",
        sex: "MALE",
        dateOfBirth: new Date(Date.UTC(2002, 7, 22)),
        faculty: "College of Natural Sciences",
        department: "Mathematics",
        academicYear: 4,
      },
    });
    createdStudentIds.push(existing.id);

    // 1. Search hit by University ID and by Patient Number
    const byStudentId = await searchStudentByIdentifier({
      query: universityId.toLowerCase(),
    });
    expect(byStudentId.ok).toBe(true);
    if (!byStudentId.ok || !byStudentId.found) return;
    expect(byStudentId.student.id).toBe(existing.id);

    const byPatientNumber = await searchStudentByIdentifier({
      query: existing.patientNumber,
    });
    expect(byPatientNumber.ok).toBe(true);
    if (!byPatientNumber.ok || !byPatientNumber.found) return;
    expect(byPatientNumber.student.id).toBe(existing.id);

    // 2. Create WAITING visit for existing student
    const firstVisit = await createVisit(receptionistId, {
      studentId: existing.id,
      reason: "Persistent cough",
    });

    expect(firstVisit.ok).toBe(true);
    if (!firstVisit.ok) return;
    createdVisitIds.push(firstVisit.visit.id);

    const visitAudit = await prisma.auditLog.findFirst({
      where: {
        userId: receptionistId,
        action: "VISIT_CREATED",
        resourceType: "Visit",
        resourceId: firstVisit.visit.id,
      },
    });
    expect(visitAudit).not.toBeNull();

    // Verify no duplicate student row was created
    const studentCount = await prisma.student.count({
      where: { studentId: universityId },
    });
    expect(studentCount).toBe(1);

    // 3. Duplicate open visit guard
    const visitCountBefore = await prisma.visit.count({
      where: { studentId: existing.id },
    });

    const duplicateAttempt = await createVisit(receptionistId, {
      studentId: existing.id,
      reason: "Second attempt while waiting",
    });

    expect(duplicateAttempt.ok).toBe(false);
    if (!duplicateAttempt.ok && duplicateAttempt.code === "DUPLICATE_OPEN_VISIT") {
      expect(duplicateAttempt.existingVisitId).toBe(firstVisit.visit.id);
    } else {
      throw new Error("Expected DUPLICATE_OPEN_VISIT failure");
    }

    const visitCountAfter = await prisma.visit.count({
      where: { studentId: existing.id },
    });
    expect(visitCountAfter).toBe(visitCountBefore);
  });
});
