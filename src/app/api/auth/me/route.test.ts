import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("server-only", () => ({}));

const { mockRequireAuth } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/auth", () => {
  class UnauthorizedError extends Error {
    readonly status = 401;
    constructor(message = "Authentication required") {
      super(message);
      this.name = "UnauthorizedError";
    }
  }
  class ForbiddenError extends Error {
    readonly status = 403;
    constructor(message = "Forbidden") {
      super(message);
      this.name = "ForbiddenError";
    }
  }
  function toAuthErrorResponse(error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json(
        { error: error.message },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json(
        { error: error.message },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw error;
  }
  return {
    UnauthorizedError,
    ForbiddenError,
    requireAuth: mockRequireAuth,
    toAuthErrorResponse,
  };
});

import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { GET } from "./route";

describe("GET /api/auth/me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 JSON with Cache-Control: no-store when unauthenticated", async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());

    const response = await GET();

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Authentication required",
    });
  });

  it("returns 403 JSON with Cache-Control: no-store when unprovisioned or inactive", async () => {
    mockRequireAuth.mockRejectedValue(
      new ForbiddenError("Staff account is not provisioned"),
    );

    const response = await GET();

    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Staff account is not provisioned",
    });
  });

  it("returns 200 JSON with Cache-Control: no-store and user profile when authenticated", async () => {
    mockRequireAuth.mockResolvedValue({
      id: "user_1",
      name: "Hanna Girma",
      email: "hanna@ju.edu.et",
      role: "RECEPTIONIST",
      isActive: true,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      user: {
        id: "user_1",
        name: "Hanna Girma",
        email: "hanna@ju.edu.et",
        role: "RECEPTIONIST",
        isActive: true,
      },
    });
  });
});
