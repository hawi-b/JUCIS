import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { checkRateLimit, getClientIp, rateLimitHeaders } from "./rate-limit";

describe("rate-limit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const g = globalThis as typeof globalThis & { __jucisRateLimitStore__?: Map<string, unknown> };
    g.__jucisRateLimitStore__ = new Map();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests under the limit and decrements remaining", () => {
    const a = checkRateLimit({ key: "k", limit: 2, windowMs: 1000 });
    const b = checkRateLimit({ key: "k", limit: 2, windowMs: 1000 });
    expect(a.ok).toBe(true);
    expect(a.remaining).toBe(1);
    expect(b.ok).toBe(true);
    expect(b.remaining).toBe(0);
  });

  it("blocks when limit exceeded and returns retryAfter", () => {
    checkRateLimit({ key: "k", limit: 2, windowMs: 10_000 });
    checkRateLimit({ key: "k", limit: 2, windowMs: 10_000 });
    const third = checkRateLimit({ key: "k", limit: 2, windowMs: 10_000 });
    expect(third.ok).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBe(10);
  });

  it("resets after window passes", () => {
    checkRateLimit({ key: "k", limit: 1, windowMs: 1000 });
    const blocked = checkRateLimit({ key: "k", limit: 1, windowMs: 1000 });
    expect(blocked.ok).toBe(false);
    vi.advanceTimersByTime(1001);
    const after = checkRateLimit({ key: "k", limit: 1, windowMs: 1000 });
    expect(after.ok).toBe(true);
  });

  it("builds rate limit headers", () => {
    const r = checkRateLimit({ key: "h", limit: 5, windowMs: 1000 });
    const headers = rateLimitHeaders(r);
    expect(headers["X-RateLimit-Limit"]).toBe("5");
    expect(headers["X-RateLimit-Remaining"]).toBe("4");
    expect(headers["X-RateLimit-Reset"]).toBeDefined();
  });

  it("extracts client ip from headers", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(getClientIp(req)).toBe("1.2.3.4");
    const req2 = new Request("http://localhost", {
      headers: { "x-real-ip": "9.9.9.9" },
    });
    expect(getClientIp(req2)).toBe("9.9.9.9");
  });
});
