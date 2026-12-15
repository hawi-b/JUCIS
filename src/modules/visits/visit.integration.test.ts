import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import {
  createVisit,
  getTodayQueue,
  removeWaitingVisit,
  transitionVisitStatus,
} from "./visit.service";

const RUN_TAG = `IT6_${Date.now()}`;
const createdStudentIds: string[] = [];
const createdVisitIds: string[] = [];
const createdUserIds: string[] = [];

let receptionistId: string;
let doctorAId: string;
let doctorBId: string;

async function createTestStudent(suffix: string) {
  const student = await prisma.student.create({
    data: {
      studentId: `${RUN_TAG}_${suffix}`,
      firstName: "Test",
      lastName: `Student_${suffix}`,
      sex: "FEMALE",
      dateOfBirth: new Date(Date.UTC(2003, 4, 15)),
      faculty: "Institute of Technology",
      department: "Software Engineering",
      academicYear: 3,
    },
  });
  createdStudentIds.push(student.id);
  return student;
}

describe("visits module integration (Postgres)", () => {
  beforeAll(async () => {
    const [receptionist, doctorA, doctorB] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Integration Receptionist",
          email: `rec_${RUN_TAG.toLowerCase()}@jucis.test`,
          role: "RECEPTIONIST",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Dr. Integration Alpha",
          email: `doca_${RUN_TAG.toLowerCase()}@jucis.test`,
          role: "DOCTOR",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "Dr. Integration Beta",
          email: `docb_${RUN_TAG.toLowerCase()}@jucis.test`,
          role: "DOCTOR",
          isActive: true,
        },
      }),
    ]);

    receptionistId = receptionist.id;
    doctorAId = doctorA.id;
    doctorBId = doctorB.id;
    createdUserIds.push(receptionistId, doctorAId, doctorBId);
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

    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { userId: { in: createdUserIds } },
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

    await prisma.$disconnect();
  });

  it("creates a WAITING visit and atomically writes VISIT_CREATED AuditLog", async () => {
    const student = await createTestStudent("CREATE");
    const result = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "High fever and chills",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    createdVisitIds.push(result.visit.id);

    expect(result.visit.status).toBe("WAITING");
    expect(result.visit.doctorId).toBeNull();
    expect(result.visit.student.id).toBe(student.id);

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "VISIT_CREATED",
        resourceType: "Visit",
        resourceId: result.visit.id,
        userId: receptionistId,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("prevents duplicate open visits for the same student today, including concurrent calls", async () => {
    const student = await createTestStudent("CONC_DUP");
    const [resA, resB] = await Promise.all([
      createVisit(receptionistId, {
        studentId: student.id,
        reason: "First check-in attempt",
      }),
      createVisit(receptionistId, {
        studentId: student.id,
        reason: "Concurrent duplicate check-in",
      }),
    ]);

    const successes = [resA, resB].filter((r) => r.ok);
    const failures = [resA, resB].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    if (successes[0]?.ok) {
      createdVisitIds.push(successes[0].visit.id);
    }
    if (failures[0] && !failures[0].ok) {
      expect(failures[0].code).toBe("DUPLICATE_OPEN_VISIT");
    }
  });

  it("allows a new visit on the same day after the prior visit is COMPLETED", async () => {
    const student = await createTestStudent("REVISIT");
    const first = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Morning visit",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    createdVisitIds.push(first.visit.id);

    const started = await transitionVisitStatus(doctorAId, first.visit.id, {
      status: "WITH_DOCTOR",
    });
    expect(started.ok).toBe(true);

    const completed = await transitionVisitStatus(doctorAId, first.visit.id, {
      status: "COMPLETED",
    });
    expect(completed.ok).toBe(true);
    if (completed.ok) {
      expect(completed.visit.completedAt).not.toBeNull();
    }

    const second = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Afternoon follow-up",
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    createdVisitIds.push(second.visit.id);
  });

  it("returns FIFO ordered active queue for staff and counts-only for ADMIN", async () => {
    const studentA = await createTestStudent("QUEUE_A");
    const studentB = await createTestStudent("QUEUE_B");

    const v1 = await createVisit(receptionistId, {
      studentId: studentA.id,
      reason: "First in line",
    });
    const v2 = await createVisit(receptionistId, {
      studentId: studentB.id,
      reason: "Second in line",
    });
    expect(v1.ok && v2.ok).toBe(true);
    if (!v1.ok || !v2.ok) return;
    createdVisitIds.push(v1.visit.id, v2.visit.id);

    const staffQueue = await getTodayQueue("RECEPTIONIST");
    expect("items" in staffQueue).toBe(true);
    if ("items" in staffQueue) {
      const idx1 = staffQueue.items.findIndex((item) => item.id === v1.visit.id);
      const idx2 = staffQueue.items.findIndex((item) => item.id === v2.visit.id);
      expect(idx1).toBeGreaterThanOrEqual(0);
      expect(idx2).toBeGreaterThan(idx1);
      expect(staffQueue.items[idx1]).not.toHaveProperty("medicalRecord");
      expect(staffQueue.items[idx1]).not.toHaveProperty("prescriptions");
    }

    const adminQueue = await getTodayQueue("ADMIN");
    expect("items" in adminQueue).toBe(false);
    expect(adminQueue.counts.total).toBeGreaterThanOrEqual(2);
  });

  it("handles concurrent WAITING -> WITH_DOCTOR claims with one winner and one conflict", async () => {
    const student = await createTestStudent("RACE_CLAIM");
    const created = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Sprained ankle",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdVisitIds.push(created.visit.id);

    const [claimA, claimB] = await Promise.all([
      transitionVisitStatus(doctorAId, created.visit.id, {
        status: "WITH_DOCTOR",
      }),
      transitionVisitStatus(doctorBId, created.visit.id, {
        status: "WITH_DOCTOR",
      }),
    ]);

    const winners = [claimA, claimB].filter((r) => r.ok);
    const losers = [claimA, claimB].filter((r) => !r.ok);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    if (losers[0] && !losers[0].ok) {
      expect(["CONFLICT", "ILLEGAL_TRANSITION"]).toContain(losers[0].code);
    }

    const startedAudits = await prisma.auditLog.findMany({
      where: {
        action: "VISIT_STARTED",
        resourceType: "Visit",
        resourceId: created.visit.id,
      },
    });
    expect(startedAudits).toHaveLength(1);
  });

  it("rejects illegal transitions and unauthorized doctor completion without mutating DB", async () => {
    const student = await createTestStudent("GUARDS");
    const created = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Stomach pain",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdVisitIds.push(created.visit.id);

    // WAITING -> COMPLETED directly is illegal
    const skipAttempt = await transitionVisitStatus(doctorAId, created.visit.id, {
      status: "COMPLETED",
    });
    expect(skipAttempt.ok).toBe(false);
    if (!skipAttempt.ok) {
      expect(skipAttempt.code).toBe("ILLEGAL_TRANSITION");
    }

    // Claim by doctorA
    const claimed = await transitionVisitStatus(doctorAId, created.visit.id, {
      status: "WITH_DOCTOR",
    });
    expect(claimed.ok).toBe(true);

    // Different doctor cannot complete
    const otherDoctorComplete = await transitionVisitStatus(
      doctorBId,
      created.visit.id,
      { status: "COMPLETED" },
    );
    expect(otherDoctorComplete.ok).toBe(false);
    if (!otherDoctorComplete.ok) {
      expect(otherDoctorComplete.code).toBe("FORBIDDEN");
    }

    // Assigned doctor completes
    const completed = await transitionVisitStatus(doctorAId, created.visit.id, {
      status: "COMPLETED",
    });
    expect(completed.ok).toBe(true);

    // COMPLETED is immutable
    const revertAttempt = await transitionVisitStatus(
      doctorAId,
      created.visit.id,
      { status: "WITH_DOCTOR" },
    );
    expect(revertAttempt.ok).toBe(false);
    if (!revertAttempt.ok) {
      expect(revertAttempt.code).toBe("ILLEGAL_TRANSITION");
    }

    const finalVisit = await prisma.visit.findUnique({
      where: { id: created.visit.id },
      select: { status: true, doctorId: true, completedAt: true },
    });
    expect(finalVisit?.status).toBe("COMPLETED");
    expect(finalVisit?.doctorId).toBe(doctorAId);
    expect(finalVisit?.completedAt).not.toBeNull();
  });

  it("deletes a WAITING visit and atomically writes VISIT_REMOVED AuditLog", async () => {
    const student = await createTestStudent("REMOVE_WAITING");
    const created = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Checked in by mistake",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdVisitIds.push(created.visit.id);

    const removed = await removeWaitingVisit(receptionistId, created.visit.id);
    expect(removed).toEqual({ ok: true, deletedId: created.visit.id });

    const visitInDb = await prisma.visit.findUnique({
      where: { id: created.visit.id },
    });
    expect(visitInDb).toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "VISIT_REMOVED",
        resourceType: "Visit",
        resourceId: created.visit.id,
        userId: receptionistId,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("returns CONFLICT and leaves Visit and AuditLog untouched when removing WITH_DOCTOR or COMPLETED visit", async () => {
    const student = await createTestStudent("REMOVE_CONFLICT");
    const created = await createVisit(receptionistId, {
      studentId: student.id,
      reason: "Active consultation",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdVisitIds.push(created.visit.id);

    const started = await transitionVisitStatus(doctorAId, created.visit.id, {
      status: "WITH_DOCTOR",
    });
    expect(started.ok).toBe(true);

    const removeActive = await removeWaitingVisit(
      receptionistId,
      created.visit.id,
    );
    expect(removeActive.ok).toBe(false);
    if (!removeActive.ok) {
      expect(removeActive.code).toBe("CONFLICT");
    }

    const completed = await transitionVisitStatus(doctorAId, created.visit.id, {
      status: "COMPLETED",
    });
    expect(completed.ok).toBe(true);

    const removeCompleted = await removeWaitingVisit(
      receptionistId,
      created.visit.id,
    );
    expect(removeCompleted.ok).toBe(false);
    if (!removeCompleted.ok) {
      expect(removeCompleted.code).toBe("CONFLICT");
    }

    const visitInDb = await prisma.visit.findUnique({
      where: { id: created.visit.id },
      select: { status: true },
    });
    expect(visitInDb?.status).toBe("COMPLETED");

    const removedAudit = await prisma.auditLog.findFirst({
      where: {
        action: "VISIT_REMOVED",
        resourceType: "Visit",
        resourceId: created.visit.id,
      },
    });
    expect(removedAudit).toBeNull();
  });
});
