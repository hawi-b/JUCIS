import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AuditAction, recordAuditLog } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { transitionVisitStatus } from "@/modules/visits/visit.service";
import type { TransitionVisitResult } from "@/modules/visits/visit.types";
import { studentRecordIdSchema, visitRecordIdSchema } from "./clinical.schema";
import type {
  ConsultationContextResult,
  PatientHistoryResult,
} from "./clinical.types";

/**
 * Explicit Student projection for Doctor clinical views.
 */
export const CLINICAL_STUDENT_SELECT = {
  id: true,
  studentId: true,
  patientNumber: true,
  firstName: true,
  lastName: true,
  sex: true,
  dateOfBirth: true,
  faculty: true,
  department: true,
  academicYear: true,
  phone: true,
  email: true,
} as const satisfies Prisma.StudentSelect;

/**
 * Explicit Visit + MedicalRecord + Prescription projection for Doctor history views.
 */
export const CLINICAL_VISIT_HISTORY_SELECT = {
  id: true,
  reason: true,
  status: true,
  createdAt: true,
  completedAt: true,
  doctor: {
    select: {
      id: true,
      name: true,
    },
  },
  medicalRecord: {
    select: {
      id: true,
      diagnosis: true,
      notes: true,
    },
  },
  prescriptions: {
    select: {
      id: true,
      medication: true,
      dosage: true,
      frequency: true,
      duration: true,
      instructions: true,
    },
    orderBy: { id: "asc" as const },
  },
} as const satisfies Prisma.VisitSelect;

/**
 * Fetches a student's demographics and full clinical visit history (newest first)
 * for an authenticated `DOCTOR`, recording `MEDICAL_HISTORY_VIEWED` atomically.
 */
export async function getPatientHistory(
  rawStudentId: string,
): Promise<PatientHistoryResult> {
  const doctor = await requireRole(["DOCTOR"]);

  const parsed = studentRecordIdSchema.safeParse(rawStudentId);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid student identifier.",
    };
  }

  const studentId = parsed.data;

  return prisma.$transaction(async (tx) => {
    const record = await tx.student.findUnique({
      where: { id: studentId },
      select: {
        ...CLINICAL_STUDENT_SELECT,
        visits: {
          orderBy: { createdAt: "desc" },
          select: CLINICAL_VISIT_HISTORY_SELECT,
        },
      },
    });

    if (!record) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Student record was not found.",
      };
    }

    await recordAuditLog(tx, {
      userId: doctor.id,
      action: AuditAction.MEDICAL_HISTORY_VIEWED,
      resourceType: "Student",
      resourceId: record.id,
    });

    const { visits, ...student } = record;
    return {
      ok: true,
      student,
      visits,
    };
  });
}

/**
 * Transitions a `WAITING` visit to `WITH_DOCTOR` for the authenticated doctor
 * and records `VISIT_STARTED` via `transitionVisitStatus`.
 */
export async function startDoctorVisit(
  rawVisitId: string,
): Promise<TransitionVisitResult> {
  const doctor = await requireRole(["DOCTOR"]);

  const parsed = visitRecordIdSchema.safeParse(rawVisitId);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit identifier.",
      fieldErrors: {
        visitId: parsed.error.issues[0]?.message ?? "Invalid visit identifier.",
      },
    };
  }

  return transitionVisitStatus(doctor.id, parsed.data, {
    status: "WITH_DOCTOR",
  });
}

/**
 * Loads an active consultation context for an authenticated `DOCTOR`.
 * Atomically transitions `WAITING` visits to `WITH_DOCTOR` (`VISIT_STARTED`),
 * enforces doctor ownership on `WITH_DOCTOR` visits, and records
 * `MEDICAL_HISTORY_VIEWED` inside the same transaction.
 */
export async function getConsultationContext(
  rawVisitId: string,
): Promise<ConsultationContextResult> {
  const doctor = await requireRole(["DOCTOR"]);

  const parsed = visitRecordIdSchema.safeParse(rawVisitId);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit identifier.",
    };
  }

  const visitId = parsed.data;

  return prisma.$transaction(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
      select: {
        id: true,
        studentId: true,
        doctorId: true,
        reason: true,
        status: true,
        createdAt: true,
      },
    });

    if (!visit) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Visit was not found.",
      };
    }

    if (visit.status === "COMPLETED") {
      return {
        ok: false,
        code: "ALREADY_COMPLETED",
        error: "This visit has already been completed.",
        studentId: visit.studentId,
      };
    }

    if (visit.status === "WAITING") {
      const updated = await tx.visit.updateMany({
        where: { id: visitId, status: "WAITING" },
        data: { status: "WITH_DOCTOR", doctorId: doctor.id },
      });

      if (updated.count === 0) {
        return {
          ok: false,
          code: "CONFLICT",
          error:
            "This visit was claimed or updated concurrently. Please refresh the queue.",
        };
      }

      await recordAuditLog(tx, {
        userId: doctor.id,
        action: AuditAction.VISIT_STARTED,
        resourceType: "Visit",
        resourceId: visitId,
      });
    } else if (visit.status === "WITH_DOCTOR" && visit.doctorId !== doctor.id) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "This visit is currently assigned to another doctor.",
      };
    }

    const studentRecord = await tx.student.findUniqueOrThrow({
      where: { id: visit.studentId },
      select: {
        ...CLINICAL_STUDENT_SELECT,
        visits: {
          where: { id: { not: visit.id } },
          orderBy: { createdAt: "desc" },
          select: CLINICAL_VISIT_HISTORY_SELECT,
        },
      },
    });

    await recordAuditLog(tx, {
      userId: doctor.id,
      action: AuditAction.MEDICAL_HISTORY_VIEWED,
      resourceType: "Student",
      resourceId: studentRecord.id,
    });

    const { visits: previousVisits, ...student } = studentRecord;

    return {
      ok: true,
      visit: {
        id: visit.id,
        studentId: visit.studentId,
        doctorId: doctor.id,
        reason: visit.reason,
        status: "WITH_DOCTOR",
        createdAt: visit.createdAt,
      },
      student,
      previousVisits,
    };
  });
}
