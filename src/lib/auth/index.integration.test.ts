import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockCurrentUser } = vi.hoisted(() => ({
  mockCurrentUser: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mockCurrentUser,
}));

import { prisma } from "@/lib/db";
import { ForbiddenError, getCurrentUser, requireRole } from "./index";

const RUN_TAG = `IT8_${Date.now()}`;
const createdUserIds: string[] = [];

function mockVerifiedClerkEmail(email: string) {
  mockCurrentUser.mockResolvedValue({
    id: `clerk_${RUN_TAG}`,
    primaryEmailAddressId: "email_primary",
    emailAddresses: [
      {
        id: "email_primary",
        emailAddress: email,
        verification: { status: "verified" },
      },
    ],
    primaryEmailAddress: {
      id: "email_primary",
      emailAddress: email,
      verification: { status: "verified" },
    },
  });
}

describe("auth & RBAC integration (Postgres)", () => {
  const receptionistEmail = `rec_${RUN_TAG.toLowerCase()}@jucis.test`;
  const doctorEmail = `doc_${RUN_TAG.toLowerCase()}@jucis.test`;
  const adminEmail = `adm_${RUN_TAG.toLowerCase()}@jucis.test`;
  const inactiveEmail = `inactive_${RUN_TAG.toLowerCase()}@jucis.test`;
  const unprovisionedEmail = `unknown_${RUN_TAG.toLowerCase()}@jucis.test`;

  beforeAll(async () => {
    const users = await Promise.all([
      prisma.user.create({
        data: {
          name: "IT Receptionist",
          email: receptionistEmail,
          role: "RECEPTIONIST",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "IT Doctor",
          email: doctorEmail,
          role: "DOCTOR",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "IT Admin",
          email: adminEmail,
          role: "ADMIN",
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: "IT Inactive",
          email: inactiveEmail,
          role: "DOCTOR",
          isActive: false,
        },
      }),
    ]);

    createdUserIds.push(...users.map((u) => u.id));
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it.each([
    { email: receptionistEmail, expectedRole: "RECEPTIONIST" },
    { email: doctorEmail, expectedRole: "DOCTOR" },
    { email: adminEmail, expectedRole: "ADMIN" },
  ] as const)(
    "resolves active $expectedRole user from PostgreSQL by verified email",
    async ({ email, expectedRole }) => {
      mockVerifiedClerkEmail(email);

      const user = await getCurrentUser();

      expect(user.email).toBe(email);
      expect(user.role).toBe(expectedRole);
      expect(user.isActive).toBe(true);
    },
  );

  it("rejects unprovisioned email with ForbiddenError (403) without creating a User row", async () => {
    mockVerifiedClerkEmail(unprovisionedEmail);

    await expect(getCurrentUser()).rejects.toThrow(ForbiddenError);

    const created = await prisma.user.findUnique({
      where: { email: unprovisionedEmail },
    });
    expect(created).toBeNull();
  });

  it("rejects inactive user (isActive: false) with ForbiddenError (403)", async () => {
    mockVerifiedClerkEmail(inactiveEmail);

    await expect(getCurrentUser()).rejects.toThrow(ForbiddenError);
    await expect(getCurrentUser()).rejects.toMatchObject({
      status: 403,
      message: "Staff account is inactive",
    });
  });

  it("rejects RECEPTIONIST on requireRole(['DOCTOR']) with ForbiddenError (403)", async () => {
    mockVerifiedClerkEmail(receptionistEmail);

    await expect(requireRole(["DOCTOR"])).rejects.toThrow(ForbiddenError);
  });
});
