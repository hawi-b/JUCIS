import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { prisma } from "@/lib/db";

export const AuditAction = {
  STUDENT_CREATED: "STUDENT_CREATED",
  STUDENT_UPDATED: "STUDENT_UPDATED",
  VISIT_CREATED: "VISIT_CREATED",
  VISIT_STARTED: "VISIT_STARTED",
  VISIT_COMPLETED: "VISIT_COMPLETED",
  VISIT_REMOVED: "VISIT_REMOVED",
  MEDICAL_HISTORY_VIEWED: "MEDICAL_HISTORY_VIEWED",
  USER_CREATED: "USER_CREATED",
  USER_UPDATED: "USER_UPDATED",
  USER_DISABLED: "USER_DISABLED",
} as const;

export type AuditActionType = (typeof AuditAction)[keyof typeof AuditAction];

export type AuditClient = Prisma.TransactionClient | typeof prisma;

export interface RecordAuditLogInput {
  userId?: string | null;
  action: AuditActionType | (string & {});
  resourceType: string;
  resourceId?: string | null;
}

/**
 * Records an immutable audit log entry using either the root Prisma client
 * or an active transaction client so audit writes stay atomic with mutations.
 */
export async function recordAuditLog(
  tx: AuditClient,
  input: RecordAuditLogInput,
) {
  return tx.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
    },
  });
}
