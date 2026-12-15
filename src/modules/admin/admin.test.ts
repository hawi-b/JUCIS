import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  mockUserFindMany,
  mockUserFindUnique,
  mockUserCreate,
  mockUserUpdate,
  mockUserCount,
  mockAuditFindMany,
  mockAuditCount,
  mockTransaction,
  mockRecordAuditLog,
} = vi.hoisted(() => {
  const mockUserFindUnique = vi.fn();
  const mockUserCreate = vi.fn();
  const mockUserUpdate = vi.fn();
  const mockUserCount = vi.fn();
  const mockRecordAuditLog = vi.fn();

  const txClient = {
    user: {
      findUnique: mockUserFindUnique,
      create: mockUserCreate,
      update: mockUserUpdate,
      count: mockUserCount,
    },
  };

  return {
    mockUserFindMany: vi.fn(),
    mockUserFindUnique,
    mockUserCreate,
    mockUserUpdate,
    mockUserCount,
    mockAuditFindMany: vi.fn(),
    mockAuditCount: vi.fn(),
    mockTransaction: vi.fn(
      async (callback: (tx: typeof txClient) => Promise<unknown>) =>
        callback(txClient),
    ),
    mockRecordAuditLog,
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      findMany: mockUserFindMany,
    },
    auditLog: {
      findMany: mockAuditFindMany,
      count: mockAuditCount,
    },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/audit", () => ({
  AuditAction: {
    USER_CREATED: "USER_CREATED",
    USER_UPDATED: "USER_UPDATED",
    USER_DISABLED: "USER_DISABLED",
  },
  recordAuditLog: mockRecordAuditLog,
}));

import {
  auditLogQuerySchema,
  createUserSchema,
  updateUserSchema,
} from "./admin.schema";
import {
  AUDIT_LOG_SELECT,
  USER_SELECT,
  createUser,
  listAuditLogs,
  listUsers,
  updateUser,
} from "./admin.service";

describe("admin schemas", () => {
  it("validates and normalizes createUserSchema", () => {
    const parsed = createUserSchema.safeParse({
      name: "  Dr. Hanna Tesfaye  ",
      email: "  Hanna.Tesfaye@JU.EDU.ET  ",
      role: "DOCTOR",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toEqual({
      name: "Dr. Hanna Tesfaye",
      email: "hanna.tesfaye@ju.edu.et",
      role: "DOCTOR",
    });
  });

  it("rejects empty updateUserSchema", () => {
    const parsed = updateUserSchema.safeParse({});
    expect(parsed.success).toBe(false);
  });

  it("applies defaults and bounds to auditLogQuerySchema", () => {
    const parsed = auditLogQuerySchema.safeParse({
      action: "USER_CREATED",
      page: "2",
      pageSize: "50",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toEqual({
      action: "USER_CREATED",
      page: 2,
      pageSize: 50,
    });

    const invalid = auditLogQuerySchema.safeParse({ page: "0", pageSize: "200" });
    expect(invalid.success).toBe(false);
  });
});

describe("admin service & clinical data isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("never selects medicalRecord, prescription, or clinical fields in USER_SELECT or AUDIT_LOG_SELECT", () => {
    expect(USER_SELECT).not.toHaveProperty("medicalRecord");
    expect(USER_SELECT).not.toHaveProperty("prescriptions");
    expect(AUDIT_LOG_SELECT).not.toHaveProperty("medicalRecord");
    expect(AUDIT_LOG_SELECT).not.toHaveProperty("prescriptions");
    expect(AUDIT_LOG_SELECT).not.toHaveProperty("diagnosis");
  });

  it("creates user and records USER_CREATED atomically inside $transaction", async () => {
    const createdUser = {
      id: "usr_new",
      name: "Abebe Kebede",
      email: "abebe@ju.edu.et",
      role: "RECEPTIONIST" as const,
      isActive: true,
      createdAt: new Date("2026-01-01T10:00:00Z"),
      updatedAt: new Date("2026-01-01T10:00:00Z"),
    };
    mockUserFindUnique.mockResolvedValue(null);
    mockUserCreate.mockResolvedValue(createdUser);
    mockRecordAuditLog.mockResolvedValue({ id: "aud_1" });

    const result = await createUser("admin_1", {
      name: "Abebe Kebede",
      email: "Abebe@ju.edu.et",
      role: "RECEPTIONIST",
    });

    expect(result).toEqual({ ok: true, user: createdUser });
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "admin_1",
        action: "USER_CREATED",
        resourceType: "User",
        resourceId: "usr_new",
      }),
    );
  });

  it("prevents self-disable and self-demotion with SELF_LOCKOUT_PREVENTED", async () => {
    mockUserFindUnique.mockResolvedValue({
      id: "admin_1",
      name: "Admin One",
      email: "admin@ju.edu.et",
      role: "ADMIN",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const disableRes = await updateUser("admin_1", "admin_1", {
      isActive: false,
    });
    expect(disableRes).toEqual({
      ok: false,
      code: "SELF_LOCKOUT_PREVENTED",
      error: "You cannot disable or demote your own admin account.",
    });

    const demoteRes = await updateUser("admin_1", "admin_1", {
      role: "DOCTOR",
    });
    expect(demoteRes).toEqual({
      ok: false,
      code: "SELF_LOCKOUT_PREVENTED",
      error: "You cannot disable or demote your own admin account.",
    });

    expect(mockUserUpdate).not.toHaveBeenCalled();
    expect(mockRecordAuditLog).not.toHaveBeenCalled();
  });

  it("prevents disabling or demoting the last active admin with LAST_ADMIN_LOCKOUT", async () => {
    mockUserFindUnique.mockResolvedValue({
      id: "admin_2",
      name: "Last Admin",
      email: "admin2@ju.edu.et",
      role: "ADMIN",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockUserCount.mockResolvedValue(1);

    const result = await updateUser("admin_1", "admin_2", {
      isActive: false,
    });

    expect(result).toEqual({
      ok: false,
      code: "LAST_ADMIN_LOCKOUT",
      error: "At least one active administrator account must remain.",
    });
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it("records USER_DISABLED when deactivating and USER_UPDATED when changing role or re-enabling", async () => {
    mockUserFindUnique.mockResolvedValueOnce({
      id: "usr_2",
      name: "Doc One",
      email: "doc@ju.edu.et",
      role: "DOCTOR",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockUserUpdate.mockResolvedValueOnce({
      id: "usr_2",
      name: "Doc One",
      email: "doc@ju.edu.et",
      role: "DOCTOR",
      isActive: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const disableRes = await updateUser("admin_1", "usr_2", {
      isActive: false,
    });
    expect(disableRes.ok).toBe(true);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "admin_1",
        action: "USER_DISABLED",
        resourceType: "User",
        resourceId: "usr_2",
      }),
    );

    vi.clearAllMocks();

    mockUserFindUnique.mockResolvedValueOnce({
      id: "usr_2",
      name: "Doc One",
      email: "doc@ju.edu.et",
      role: "DOCTOR",
      isActive: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockUserUpdate.mockResolvedValueOnce({
      id: "usr_2",
      name: "Doc One",
      email: "doc@ju.edu.et",
      role: "RECEPTIONIST",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const updateRes = await updateUser("admin_1", "usr_2", {
      role: "RECEPTIONIST",
      isActive: true,
    });
    expect(updateRes.ok).toBe(true);
    expect(mockRecordAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "admin_1",
        action: "USER_UPDATED",
        resourceType: "User",
        resourceId: "usr_2",
      }),
    );
  });

  it("lists users and paginated audit logs using safe projections", async () => {
    mockUserFindMany.mockResolvedValue([]);
    await listUsers();
    expect(mockUserFindMany).toHaveBeenCalledWith({
      select: USER_SELECT,
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    });

    mockAuditFindMany.mockResolvedValue([]);
    mockAuditCount.mockResolvedValue(0);
    const logs = await listAuditLogs({
      action: "USER_CREATED",
      resourceType: "User",
      page: 1,
      pageSize: 10,
    });

    expect(logs).toEqual({
      ok: true,
      data: {
        items: [],
        total: 0,
        page: 1,
        pageSize: 10,
        totalPages: 1,
      },
    });
    expect(mockAuditFindMany).toHaveBeenCalledWith({
      where: { action: "USER_CREATED", resourceType: "User" },
      select: AUDIT_LOG_SELECT,
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 10,
    });
  });
});
