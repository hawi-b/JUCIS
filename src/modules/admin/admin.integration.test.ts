import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockCurrentUser } = vi.hoisted(() => ({
  mockCurrentUser: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mockCurrentUser,
}));

import { AuditAction } from "@/lib/audit";
import { ForbiddenError, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createUser, listAuditLogs, updateUser } from "./admin.service";

const RUN_TAG = `IT12_${Date.now()}`;
const createdUserIds: string[] = [];
let actorAdminId: string;

describe("admin user management & audit logs integration (Postgres)", () => {
  beforeAll(async () => {
    const actor = await prisma.user.create({
      data: {
        name: "Integration Admin",
        email: `admin_${RUN_TAG.toLowerCase()}@jucis.test`,
        role: "ADMIN",
        isActive: true,
      },
    });
    actorAdminId = actor.id;
    createdUserIds.push(actor.id);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { userId: { in: createdUserIds } },
            { resourceType: "User", resourceId: { in: createdUserIds } },
          ],
        },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("creates staff user and records USER_CREATED atomically, and rejects duplicate email", async () => {
    const email = `staff1_${RUN_TAG.toLowerCase()}@jucis.test`;
    const created = await createUser(actorAdminId, {
      name: "Reception Staff One",
      email,
      role: "RECEPTIONIST",
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdUserIds.push(created.user.id);

    const audit = await prisma.auditLog.findFirst({
      where: {
        userId: actorAdminId,
        action: AuditAction.USER_CREATED,
        resourceType: "User",
        resourceId: created.user.id,
      },
    });
    expect(audit).not.toBeNull();

    const duplicate = await createUser(actorAdminId, {
      name: "Duplicate Staff",
      email: email.toUpperCase(),
      role: "DOCTOR",
    });
    expect(duplicate).toEqual({
      ok: false,
      code: "DUPLICATE_EMAIL",
      error: "A staff account with this email already exists.",
    });
  });

  it("updates role (USER_UPDATED), disables user (USER_DISABLED), and blocks subsequent getCurrentUser()", async () => {
    const email = `staff2_${RUN_TAG.toLowerCase()}@jucis.test`;
    const created = await createUser(actorAdminId, {
      name: "Doctor Staff Two",
      email,
      role: "RECEPTIONIST",
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdUserIds.push(created.user.id);

    const promoted = await updateUser(actorAdminId, created.user.id, {
      role: "DOCTOR",
    });
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    expect(promoted.user.role).toBe("DOCTOR");

    const updatedAudit = await prisma.auditLog.findFirst({
      where: {
        userId: actorAdminId,
        action: AuditAction.USER_UPDATED,
        resourceType: "User",
        resourceId: created.user.id,
      },
    });
    expect(updatedAudit).not.toBeNull();

    const disabled = await updateUser(actorAdminId, created.user.id, {
      isActive: false,
    });
    expect(disabled.ok).toBe(true);
    if (!disabled.ok) return;
    expect(disabled.user.isActive).toBe(false);

    const disabledAudit = await prisma.auditLog.findFirst({
      where: {
        userId: actorAdminId,
        action: AuditAction.USER_DISABLED,
        resourceType: "User",
        resourceId: created.user.id,
      },
    });
    expect(disabledAudit).not.toBeNull();

    mockCurrentUser.mockResolvedValue({
      primaryEmailAddressId: "em_1",
      emailAddresses: [
        {
          id: "em_1",
          emailAddress: email,
          verification: { status: "verified" },
        },
      ],
    });

    await expect(getCurrentUser()).rejects.toThrow(ForbiddenError);
  });

  it("blocks self-disable and filters/paginates audit logs accurately", async () => {
    const selfDisable = await updateUser(actorAdminId, actorAdminId, {
      isActive: false,
    });
    expect(selfDisable).toEqual({
      ok: false,
      code: "SELF_LOCKOUT_PREVENTED",
      error: "You cannot disable or demote your own admin account.",
    });

    const filtered = await listAuditLogs({
      action: AuditAction.USER_CREATED,
      resourceType: "User",
      userId: actorAdminId,
      page: 1,
      pageSize: 1,
    });

    expect(filtered.ok).toBe(true);
    if (!filtered.ok) return;
    expect(filtered.data.items.length).toBe(1);
    expect(filtered.data.total).toBeGreaterThanOrEqual(2);
    expect(filtered.data.totalPages).toBeGreaterThanOrEqual(2);
    expect(filtered.data.items[0]?.action).toBe(AuditAction.USER_CREATED);
    expect(filtered.data.items[0]?.user?.id).toBe(actorAdminId);
  });
});
