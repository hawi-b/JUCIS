import type { Role } from "@/generated/prisma/client";

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SerializedAdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogActorSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: Date;
  user: AuditLogActorSummary | null;
}

export interface SerializedAuditLogEntry {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
  user: AuditLogActorSummary | null;
}

export interface PaginatedAuditLogs {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SerializedPaginatedAuditLogs {
  items: SerializedAuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type CreateUserResult =
  | { ok: true; user: AdminUserSummary }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: Record<string, string>;
    }
  | {
      ok: false;
      code: "DUPLICATE_EMAIL";
      error: string;
    };

export type UpdateUserResult =
  | { ok: true; user: AdminUserSummary }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: Record<string, string>;
    }
  | {
      ok: false;
      code: "USER_NOT_FOUND";
      error: string;
    }
  | {
      ok: false;
      code: "SELF_LOCKOUT_PREVENTED";
      error: string;
    }
  | {
      ok: false;
      code: "LAST_ADMIN_LOCKOUT";
      error: string;
    };

export type ListAuditLogsResult =
  | { ok: true; data: PaginatedAuditLogs }
  | {
      ok: false;
      code: "VALIDATION_ERROR";
      error: string;
      fieldErrors: Record<string, string>;
    };
