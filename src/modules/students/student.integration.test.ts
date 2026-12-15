import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { registerStudent } from "./student.service";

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
