import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { AuditAction, recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  auditLogQuerySchema,
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
} from "./admin.schema";
import type {
  AdminUserSummary,
  CreateUserResult,
  ListAuditLogsResult,
  UpdateUserResult,
} from "./admin.types";

/**
 * Explicit staff-account-only projection.
 * Never selects or includes MedicalRecord, Prescription, Visit, or Student data.
 */
export const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

/**
 * Explicit audit metadata projection.
 * Exposes only non-clinical audit metadata and actor identity.
 */
export const AUDIT_LOG_SELECT = {
  id: true,
  userId: true,
  action: true,
  resourceType: true,
  resourceId: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  },
} as const satisfies Prisma.AuditLogSelect;

const DUPLICATE_EMAIL_MESSAGE =
  "A staff account with this email already exists.";

function extractFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    const fieldName = typeof key === "string" ? key : "_form";
    if (!(fieldName in fieldErrors)) {
      fieldErrors[fieldName] = issue.message;
    }
  }
  return fieldErrors;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Lists all staff accounts ordered with active users first, then newest first.
 */
export async function listUsers(): Promise<AdminUserSummary[]> {
  return prisma.user.findMany({
    select: USER_SELECT,
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

/**
 * Pre-provisions a new staff account and records USER_CREATED atomically.
 */
export async function createUser(
  actorId: string,
  rawInput: unknown,
): Promise<CreateUserResult> {
  const parsed = createUserSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please correct the highlighted fields and try again.",
      fieldErrors: extractFieldErrors(parsed.error.issues),
    };
  }

  const { name, email, role } = parsed.data;

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (existing) {
        return {
          ok: false,
          code: "DUPLICATE_EMAIL",
          error: DUPLICATE_EMAIL_MESSAGE,
        };
      }

      const created = await tx.user.create({
        data: {
          name,
          email,
          role,
          isActive: true,
        },
        select: USER_SELECT,
      });

      await recordAuditLog(tx, {
        userId: actorId,
        action: AuditAction.USER_CREATED,
        resourceType: "User",
        resourceId: created.id,
      });

      return { ok: true, user: created };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "DUPLICATE_EMAIL",
        error: DUPLICATE_EMAIL_MESSAGE,
      };
    }
    throw error;
  }
}

/**
 * Updates a staff user's role or active status inside a transaction,
 * enforcing self-lockout and last-admin protections and recording audit logs.
 */
export async function updateUser(
  actorId: string,
  targetUserId: string,
  rawInput: unknown,
): Promise<UpdateUserResult> {
  const parsedId = userIdParamSchema.safeParse(targetUserId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid user identifier.",
      fieldErrors: { id: parsedId.error.issues[0]?.message ?? "Invalid user ID" },
    };
  }

  const parsedInput = updateUserSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsedInput.error.issues[0]?.message ??
        "Invalid user update payload.",
      fieldErrors: extractFieldErrors(parsedInput.error.issues),
    };
  }

  const targetId = parsedId.data;
  const { role, isActive } = parsedInput.data;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: targetId },
      select: USER_SELECT,
    });

    if (!existing) {
      return {
        ok: false,
        code: "USER_NOT_FOUND",
        error: "Staff user not found.",
      };
    }

    const disablesAccount = isActive === false;
    const demotesFromAdmin = role !== undefined && role !== "ADMIN";

    if (targetId === actorId && (disablesAccount || demotesFromAdmin)) {
      return {
        ok: false,
        code: "SELF_LOCKOUT_PREVENTED",
        error: "You cannot disable or demote your own admin account.",
      };
    }

    if (
      existing.role === "ADMIN" &&
      existing.isActive &&
      (disablesAccount || demotesFromAdmin)
    ) {
      const activeAdminCount = await tx.user.count({
        where: { role: "ADMIN", isActive: true },
      });

      if (activeAdminCount <= 1) {
        return {
          ok: false,
          code: "LAST_ADMIN_LOCKOUT",
          error: "At least one active administrator account must remain.",
        };
      }
    }

    const updated = await tx.user.update({
      where: { id: targetId },
      data: {
        ...(role !== undefined ? { role } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      },
      select: USER_SELECT,
    });

    if (existing.isActive && updated.isActive === false) {
      await recordAuditLog(tx, {
        userId: actorId,
        action: AuditAction.USER_DISABLED,
        resourceType: "User",
        resourceId: updated.id,
      });
    }

    if (
      existing.role !== updated.role ||
      (!existing.isActive && updated.isActive)
    ) {
      await recordAuditLog(tx, {
        userId: actorId,
        action: AuditAction.USER_UPDATED,
        resourceType: "User",
        resourceId: updated.id,
      });
    }

    return { ok: true, user: updated };
  });
}

/**
 * Returns filtered, paginated audit log metadata ordered newest-first.
 */
export async function listAuditLogs(
  rawQuery: unknown,
): Promise<ListAuditLogsResult> {
  const parsed = auditLogQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid audit log filter parameters.",
      fieldErrors: extractFieldErrors(parsed.error.issues),
    };
  }

  const { action, resourceType, userId, page, pageSize } = parsed.data;
  const where: Prisma.AuditLogWhereInput = {
    ...(action ? { action } : {}),
    ...(resourceType ? { resourceType } : {}),
    ...(userId ? { userId } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select: AUDIT_LOG_SELECT,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    ok: true,
    data: {
      items,
      total,
      page,
      pageSize,
      totalPages,
    },
  };
}
