import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import type { Role, User } from "@/generated/prisma/client";

/**
 * Thrown when a request has no valid authenticated Clerk session.
 */
export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Thrown when an authenticated user is not provisioned, inactive, or lacks the required role.
 */
export class ForbiddenError extends Error {
  readonly status = 403;

  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Resolves the currently authenticated Clerk user to an active pre-provisioned Prisma User.
 * Follows docs/auth-mapping.md: never auto-provisions self-signup accounts.
 */
export async function getCurrentUser(): Promise<User> {
  const clerkUser = await currentUser();
  if (!clerkUser) {
    throw new UnauthorizedError();
  }

  const primaryEmail =
    clerkUser.emailAddresses.find(
      (e) => e.id === clerkUser.primaryEmailAddressId,
    ) ?? clerkUser.primaryEmailAddress;

  if (
    !primaryEmail?.emailAddress ||
    primaryEmail.verification?.status !== "verified"
  ) {
    throw new UnauthorizedError("Verified primary email is required");
  }

  const user = await prisma.user.findUnique({
    where: { email: primaryEmail.emailAddress },
  });

  if (!user) {
    throw new ForbiddenError("Staff account is not provisioned");
  }

  if (!user.isActive) {
    throw new ForbiddenError("Staff account is inactive");
  }

  return user;
}

/**
 * Ensures the caller is an active, pre-provisioned JUCIS user.
 */
export async function requireAuth(): Promise<User> {
  return getCurrentUser();
}

/**
 * Ensures the caller is an active JUCIS user holding one of the allowed roles.
 */
export async function requireRole(allowedRoles: readonly Role[]): Promise<User> {
  const user = await getCurrentUser();
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError("Insufficient role permissions");
  }
  return user;
}

export type ShellAuthState =
  | {
      status: "authenticated";
      user: Pick<User, "id" | "name" | "role">;
    }
  | {
      status: "unauthenticated";
    }
  | {
      status: "forbidden";
      message: string;
    };

/**
 * Safely resolves the current user's shell auth state without throwing on
 * unauthenticated, unprovisioned, or inactive sessions.
 */
export async function getShellAuthState(): Promise<ShellAuthState> {
  try {
    const user = await getCurrentUser();
    return {
      status: "authenticated",
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { status: "unauthenticated" };
    }
    if (error instanceof ForbiddenError) {
      return { status: "forbidden", message: error.message };
    }
    throw error;
  }
}
