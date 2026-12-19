import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mockGroupBy } = vi.hoisted(() => ({
  mockGroupBy: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    visit: {
      groupBy: mockGroupBy,
    },
  },
}));

import { getAddisAbabaDayBounds, getTodayVisitCounts, formatClinicTodayLabel } from "./visit.counts";

describe("visit.counts (Africa/Addis_Ababa)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes Addis Ababa day bounds as UTC+3 half-open interval", () => {
    // 2026-03-01 22:30:00Z is 2026-03-02 01:30:00 in Addis Ababa (+03:00)
    const ref = new Date("2026-03-01T22:30:00.000Z");
    const { startOfDay, startOfNextDay } = getAddisAbabaDayBounds(ref);
    expect(startOfDay.toISOString()).toBe("2026-03-01T21:00:00.000Z"); // 2026-03-02 00:00:00+03:00
    expect(startOfNextDay.toISOString()).toBe("2026-03-02T21:00:00.000Z");
  });

  it("uses the same Addis day for times before UTC midnight but after Addis midnight", () => {
    // 2026-03-01 21:30:00Z is 2026-03-02 00:30:00 in Addis Ababa
    const ref = new Date("2026-03-01T21:30:00.000Z");
    const { startOfDay } = getAddisAbabaDayBounds(ref);
    expect(startOfDay.toISOString()).toBe("2026-03-01T21:00:00.000Z");
  });

  it("aggregates status counts into TodayVisitCounts", async () => {
    mockGroupBy.mockResolvedValue([
      { status: "WAITING", _count: { _all: 2 } },
      { status: "WITH_DOCTOR", _count: { _all: 1 } },
      { status: "COMPLETED", _count: { _all: 3 } },
    ]);

    const counts = await getTodayVisitCounts(new Date("2026-03-02T10:00:00.000Z"));
    expect(counts).toEqual({ waiting: 2, withDoctor: 1, completed: 3, total: 6 });

    expect(mockGroupBy).toHaveBeenCalledTimes(1);
    const arg = mockGroupBy.mock.calls[0][0];
    expect(arg.by).toEqual(["status"]);
    expect(arg.where.createdAt.gte.toISOString()).toBe("2026-03-01T21:00:00.000Z");
    expect(arg.where.createdAt.lt.toISOString()).toBe("2026-03-02T21:00:00.000Z");
  });

  it("formats today label in Addis Ababa timezone", () => {
    // 2026-03-01 22:30:00Z is March 2 in Addis
    const label = formatClinicTodayLabel(new Date("2026-03-01T22:30:00.000Z"));
    expect(label).toContain("02");
    expect(label).toContain("Mar");
    expect(label).toContain("2026");
  });
});
