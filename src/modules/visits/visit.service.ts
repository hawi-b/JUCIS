import "server-only";
import type { Prisma, Role } from "@/generated/prisma/client";
import { AuditAction, recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  createVisitSchema,
  updateVisitStatusSchema,
  visitIdSchema,
  type VisitFieldErrors,
} from "./visit.schema";
import {
  getTransitionErrorMessage,
  isAllowedVisitTransition,
} from "./visit.transitions";
import type {
  CreateVisitResult,
  GetQueueResult,
  RemoveVisitResult,
  TodayVisitCounts,
  TransitionVisitResult,
} from "./visit.types";

/**
 * Explicit queue projection for Visit queries.
 * Never selects or includes `medicalRecord` or `prescriptions` (docs/rbac-and-security.md).
 */
export const SAFE_VISIT_QUEUE_SELECT = {
  id: true,
  studentId: true,
  doctorId: true,
  reason: true,
  status: true,
  createdAt: true,
  completedAt: true,
  student: {
    select: {
      id: true,
      studentId: true,
      patientNumber: true,
      firstName: true,
      lastName: true,
      sex: true,
      faculty: true,
      department: true,
      academicYear: true,
    },
  },
  doctor: {
    select: {
      id: true,
      name: true,
    },
  },
} as const satisfies Prisma.VisitSelect;

function extractFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
  fallbackField?: keyof VisitFieldErrors,
): VisitFieldErrors {
  const fieldErrors: VisitFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0] ?? fallbackField;
    if (typeof field === "string" && !(field in fieldErrors)) {
      fieldErrors[field as keyof VisitFieldErrors] = issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Computes half-open `[startOfDay, startOfNextDay)` UTC bounds for same-day queue queries.
 */
export function getUtcDayBounds(referenceDate = new Date()): {
  startOfDay: Date;
  startOfNextDay: Date;
} {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const day = referenceDate.getUTCDate();

  return {
    startOfDay: new Date(Date.UTC(year, month, day)),
    startOfNextDay: new Date(Date.UTC(year, month, day + 1)),
  };
}

/**
 * Creates a `WAITING` visit for an existing student, preventing duplicate open visits
 * for the same student on the same UTC day and logging `VISIT_CREATED` atomically.
 */
export async function createVisit(
  actorId: string,
  rawInput: unknown,
): Promise<CreateVisitResult> {
  const parsed = createVisitSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please correct the visit details and try again.",
      fieldErrors: extractFieldErrors(parsed.error.issues),
    };
  }

  const { studentId, reason } = parsed.data;
  const { startOfDay, startOfNextDay } = getUtcDayBounds();

  return prisma.$transaction(async (tx) => {
    const student = await tx.student.findUnique({
      where: { id: studentId },
      select: { id: true },
    });

    if (!student) {
      return {
        ok: false,
        code: "STUDENT_NOT_FOUND",
        error: "Student record was not found.",
      };
    }

    // Serialize concurrent visit-creation attempts for the same student within Postgres.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('visit_open_' || ${studentId}))`;

    const existingOpenVisit = await tx.visit.findFirst({
      where: {
        studentId,
        status: { in: ["WAITING", "WITH_DOCTOR"] },
        createdAt: { gte: startOfDay, lt: startOfNextDay },
      },
      select: { id: true, status: true },
    });

    if (existingOpenVisit) {
      return {
        ok: false,
        code: "DUPLICATE_OPEN_VISIT",
        error: "Student already has an open visit in today's queue.",
        existingVisitId: existingOpenVisit.id,
      };
    }

    const created = await tx.visit.create({
      data: {
        studentId,
        reason,
        status: "WAITING",
      },
      select: SAFE_VISIT_QUEUE_SELECT,
    });

    await recordAuditLog(tx, {
      userId: actorId,
      action: AuditAction.VISIT_CREATED,
      resourceType: "Visit",
      resourceId: created.id,
    });

    return { ok: true, visit: created };
  });
}

/**
 * Returns today's visit queue counts, and for `RECEPTIONIST` / `DOCTOR`, the ordered
 * active queue items (`WAITING` and `WITH_DOCTOR`, FIFO by `createdAt`).
 * `ADMIN` receives aggregate counts only.
 */
export async function getTodayQueue(role: Role): Promise<GetQueueResult> {
  const { startOfDay, startOfNextDay } = getUtcDayBounds();
  const createdAtRange = { gte: startOfDay, lt: startOfNextDay };

  const grouped = await prisma.visit.groupBy({
    by: ["status"],
    where: { createdAt: createdAtRange },
    _count: { _all: true },
  });

  const counts: TodayVisitCounts = {
    waiting: 0,
    withDoctor: 0,
    completed: 0,
    total: 0,
  };

  for (const row of grouped) {
    const count = row._count._all;
    counts.total += count;
    if (row.status === "WAITING") {
      counts.waiting = count;
    } else if (row.status === "WITH_DOCTOR") {
      counts.withDoctor = count;
    } else if (row.status === "COMPLETED") {
      counts.completed = count;
    }
  }

  if (role === "ADMIN") {
    return { counts };
  }

  const items = await prisma.visit.findMany({
    where: {
      status: { in: ["WAITING", "WITH_DOCTOR"] },
      createdAt: createdAtRange,
    },
    orderBy: { createdAt: "asc" },
    select: SAFE_VISIT_QUEUE_SELECT,
  });

  return { counts, items };
}

/**
 * Enforces the Visit state machine (`WAITING` -> `WITH_DOCTOR` -> `COMPLETED`),
 * doctor ownership on completion, atomic conditional updates, and audit logging.
 */
export async function transitionVisitStatus(
  actorId: string,
  rawVisitId: string,
  rawInput: unknown,
): Promise<TransitionVisitResult> {
  const parsedId = visitIdSchema.safeParse(rawVisitId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit identifier.",
      fieldErrors: extractFieldErrors(parsedId.error.issues, "visitId"),
    };
  }

  const parsedBody = updateVisitStatusSchema.safeParse(rawInput);
  if (!parsedBody.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit status payload.",
      fieldErrors: extractFieldErrors(parsedBody.error.issues),
    };
  }

  const visitId = parsedId.data;
  const targetStatus = parsedBody.data.status;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.visit.findUnique({
      where: { id: visitId },
      select: { id: true, status: true, doctorId: true },
    });

    if (!existing) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Visit was not found.",
      };
    }

    if (!isAllowedVisitTransition(existing.status, targetStatus)) {
      return {
        ok: false,
        code: "ILLEGAL_TRANSITION",
        error: getTransitionErrorMessage(existing.status, targetStatus),
      };
    }

    if (existing.status === "WITH_DOCTOR" && existing.doctorId !== actorId) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "Only the assigned doctor can complete this visit.",
      };
    }

    const updateResult = await tx.visit.updateMany({
      where: {
        id: visitId,
        status: existing.status,
        ...(existing.status === "WITH_DOCTOR" ? { doctorId: actorId } : {}),
      },
      data:
        targetStatus === "WITH_DOCTOR"
          ? { status: "WITH_DOCTOR", doctorId: actorId }
          : { status: "COMPLETED", completedAt: new Date() },
    });

    if (updateResult.count === 0) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Visit status was modified concurrently. Please refresh and try again.",
      };
    }

    const updated = await tx.visit.findUniqueOrThrow({
      where: { id: visitId },
      select: SAFE_VISIT_QUEUE_SELECT,
    });

    await recordAuditLog(tx, {
      userId: actorId,
      action:
        targetStatus === "WITH_DOCTOR"
          ? AuditAction.VISIT_STARTED
          : AuditAction.VISIT_COMPLETED,
      resourceType: "Visit",
      resourceId: visitId,
    });

    return { ok: true, visit: updated };
  });
}

/**
 * Removes a `WAITING` visit from today's queue and records `VISIT_REMOVED`
 * atomically inside a Prisma transaction.
 */
export async function removeWaitingVisit(
  actorId: string,
  rawVisitId: string,
): Promise<RemoveVisitResult> {
  const parsedId = visitIdSchema.safeParse(rawVisitId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid visit identifier.",
      fieldErrors: extractFieldErrors(parsedId.error.issues, "visitId"),
    };
  }

  const visitId = parsedId.data;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.visit.findUnique({
      where: { id: visitId },
      select: { id: true, status: true },
    });

    if (!existing) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Visit was not found.",
      };
    }

    if (existing.status !== "WAITING") {
      return {
        ok: false,
        code: "CONFLICT",
        error: "Only WAITING visits can be removed from the queue.",
      };
    }

    const deleted = await tx.visit.deleteMany({
      where: {
        id: visitId,
        status: "WAITING",
      },
    });

    if (deleted.count === 0) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Visit status was modified concurrently. Please refresh and try again.",
      };
    }

    await recordAuditLog(tx, {
      userId: actorId,
      action: AuditAction.VISIT_REMOVED,
      resourceType: "Visit",
      resourceId: visitId,
    });

    return { ok: true, deletedId: visitId };
  });
}
