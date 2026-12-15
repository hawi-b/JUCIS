import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockCurrentUser, mockUserFindUnique } = vi.hoisted(() => ({
  mockCurrentUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mockCurrentUser,
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
    },
  },
}));

import {
  ForbiddenError,
  getCurrentUser,
  getShellAuthState,
  requireAuth,
  requireRole,
  toAuthErrorResponse,
  UnauthorizedError,
} from "./index";

function makeClerkUser(overrides?: {
  primaryEmailAddressId?: string | null;
  emailAddresses?: Array<{
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  }>;
  primaryEmailAddress?: {
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  } | null;
}) {
  return {
    id: "clerk_123",
    primaryEmailAddressId: "email_1",
    emailAddresses: [
      {
        id: "email_1",
        emailAddress: "staff@ju.edu.et",
        verification: { status: "verified" },
      },
    ],
    primaryEmailAddress: {
      id: "email_1",
      emailAddress: "staff@ju.edu.et",
      verification: { status: "verified" },
    },
    ...overrides,
  };
}

function makeDbUser(overrides?: {
  id?: string;
  name?: string;
  email?: string;
  role?: "RECEPTIONIST" | "DOCTOR" | "ADMIN";
  isActive?: boolean;
}) {
  return {
    id: "user_1",
    name: "Hanna Girma",
    email: "staff@ju.edu.et",
    role: "RECEPTIONIST" as const,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

describe("src/lib/auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getCurrentUser / requireAuth", () => {
    it("throws UnauthorizedError (401) when currentUser() returns null", async () => {
      mockCurrentUser.mockResolvedValue(null);

      await expect(getCurrentUser()).rejects.toThrow(UnauthorizedError);
      await expect(requireAuth()).rejects.toMatchObject({ status: 401 });
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });

    it("throws UnauthorizedError (401) when primary email is missing", async () => {
      mockCurrentUser.mockResolvedValue(
        makeClerkUser({
          primaryEmailAddressId: null,
          emailAddresses: [],
          primaryEmailAddress: null,
        }),
      );

      await expect(getCurrentUser()).rejects.toThrow(UnauthorizedError);
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });

    it("throws UnauthorizedError (401) when primary email is not verified", async () => {
      mockCurrentUser.mockResolvedValue(
        makeClerkUser({
          emailAddresses: [
            {
              id: "email_1",
              emailAddress: "staff@ju.edu.et",
              verification: { status: "unverified" },
            },
          ],
          primaryEmailAddress: {
            id: "email_1",
            emailAddress: "staff@ju.edu.et",
            verification: { status: "unverified" },
          },
        }),
      );

      await expect(getCurrentUser()).rejects.toThrow(UnauthorizedError);
      expect(mockUserFindUnique).not.toHaveBeenCalled();
    });

    it("throws ForbiddenError (403) when staff account is not provisioned", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(null);

      await expect(getCurrentUser()).rejects.toThrow(ForbiddenError);
      await expect(getCurrentUser()).rejects.toMatchObject({
        status: 403,
        message: "Staff account is not provisioned",
      });
    });

    it("throws ForbiddenError (403) when staff account is inactive", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(makeDbUser({ isActive: false }));

      await expect(getCurrentUser()).rejects.toThrow(ForbiddenError);
      await expect(getCurrentUser()).rejects.toMatchObject({
        status: 403,
        message: "Staff account is inactive",
      });
    });

    it("returns the Prisma User when primary email is verified and account is active", async () => {
      const dbUser = makeDbUser({ role: "DOCTOR" });
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(dbUser);

      const result = await requireAuth();

      expect(result).toEqual(dbUser);
      expect(mockUserFindUnique).toHaveBeenCalledWith({
        where: { email: "staff@ju.edu.et" },
      });
    });
  });

  describe("requireRole", () => {
    it("throws UnauthorizedError (401) when unauthenticated", async () => {
      mockCurrentUser.mockResolvedValue(null);

      await expect(requireRole(["DOCTOR"])).rejects.toThrow(UnauthorizedError);
    });

    it("throws ForbiddenError (403) when RECEPTIONIST calls requireRole(['DOCTOR'])", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(makeDbUser({ role: "RECEPTIONIST" }));

      await expect(requireRole(["DOCTOR"])).rejects.toThrow(ForbiddenError);
      await expect(requireRole(["DOCTOR"])).rejects.toMatchObject({
        status: 403,
        message: "Insufficient role permissions",
      });
    });

    it("throws ForbiddenError (403) when ADMIN calls requireRole(['DOCTOR'])", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(makeDbUser({ role: "ADMIN" }));

      await expect(requireRole(["DOCTOR"])).rejects.toThrow(ForbiddenError);
    });

    it("throws ForbiddenError (403) when DOCTOR calls requireRole(['RECEPTIONIST', 'ADMIN'])", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(makeDbUser({ role: "DOCTOR" }));

      await expect(requireRole(["RECEPTIONIST", "ADMIN"])).rejects.toThrow(
        ForbiddenError,
      );
    });

    it.each(["RECEPTIONIST", "DOCTOR", "ADMIN"] as const)(
      "returns User when %s is in allowedRoles",
      async (role) => {
        const dbUser = makeDbUser({ role });
        mockCurrentUser.mockResolvedValue(makeClerkUser());
        mockUserFindUnique.mockResolvedValue(dbUser);

        await expect(requireRole([role])).resolves.toEqual(dbUser);
      },
    );
  });

  describe("getShellAuthState", () => {
    it("returns unauthenticated on UnauthorizedError", async () => {
      mockCurrentUser.mockResolvedValue(null);

      await expect(getShellAuthState()).resolves.toEqual({
        status: "unauthenticated",
      });
    });

    it("returns forbidden with message on ForbiddenError", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(makeDbUser({ isActive: false }));

      await expect(getShellAuthState()).resolves.toEqual({
        status: "forbidden",
        message: "Staff account is inactive",
      });
    });

    it("returns authenticated with minimal user summary on success", async () => {
      mockCurrentUser.mockResolvedValue(makeClerkUser());
      mockUserFindUnique.mockResolvedValue(
        makeDbUser({ id: "u_99", name: "Dr. Dawit", role: "DOCTOR" }),
      );

      await expect(getShellAuthState()).resolves.toEqual({
        status: "authenticated",
        user: {
          id: "u_99",
          name: "Dr. Dawit",
          role: "DOCTOR",
        },
      });
    });
  });

  describe("toAuthErrorResponse", () => {
    it("maps UnauthorizedError to 401 JSON with Cache-Control: no-store", async () => {
      const response = toAuthErrorResponse(
        new UnauthorizedError("Authentication required"),
      );

      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({
        error: "Authentication required",
      });
    });

    it("maps ForbiddenError to 403 JSON with Cache-Control: no-store", async () => {
      const response = toAuthErrorResponse(
        new ForbiddenError("Staff account is inactive"),
      );

      expect(response.status).toBe(403);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({
        error: "Staff account is inactive",
      });
    });

    it("re-throws unexpected errors", () => {
      const boom = new Error("Database connection lost");

      expect(() => toAuthErrorResponse(boom)).toThrow(boom);
    });
  });
});
