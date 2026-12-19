import "server-only";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { TodayVisitCounts } from "./visit.types";

export const CLINIC_TIME_ZONE = "Africa/Addis_Ababa";

export function formatClinicTodayLabel(referenceDate = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: CLINIC_TIME_ZONE,
  }).format(referenceDate);
}

/**
 * Returns half-open [start, end) bounds for the current day in Africa/Addis_Ababa,
 * expressed as UTC Date objects suitable for Prisma timestamp comparisons.
 */
export function getAddisAbabaDayBounds(referenceDate = new Date()): {
  startOfDay: Date;
  startOfNextDay: Date;
} {
  // en-CA yields YYYY-MM-DD
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);

  const startOfDay = new Date(`${datePart}T00:00:00+03:00`);
  const startOfNextDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
  return { startOfDay, startOfNextDay };
}

/**
 * Shared dashboard counts for "today" (Africa/Addis_Ababa). Safe for all roles
 * (aggregates only; no clinical fields).
 */
export async function getTodayVisitCounts(
  referenceDate = new Date(),
): Promise<TodayVisitCounts> {
  const { startOfDay, startOfNextDay } = getAddisAbabaDayBounds(referenceDate);
  const grouped = await prisma.visit.groupBy({
    by: ["status"],
    where: { createdAt: { gte: startOfDay, lt: startOfNextDay } },
    _count: { _all: true },
  });

  const counts: TodayVisitCounts = {
    waiting: 0,
    withDoctor: 0,
    completed: 0,
    total: 0,
  };

  for (const row of grouped) {
    const count = row._count._all;
    counts.total += count;
    if (row.status === "WAITING") counts.waiting = count;
    else if (row.status === "WITH_DOCTOR") counts.withDoctor = count;
    else if (row.status === "COMPLETED") counts.completed = count;
  }

  return counts;
}

export function assertDashboardRole(role: Role): Role {
  // Explicit helper so callers are clear; counts are safe for all staff roles.
  return role;
}
