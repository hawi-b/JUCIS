import type { VisitStatus } from "@/generated/prisma/client";

/**
 * Allowed forward-only state transitions for a clinic Visit.
 * COMPLETED visits are immutable in MVP (docs/visit-workflow.md).
 */
export const ALLOWED_VISIT_TRANSITIONS: Record<
  VisitStatus,
  readonly VisitStatus[]
> = {
  WAITING: ["WITH_DOCTOR"],
  WITH_DOCTOR: ["COMPLETED"],
  COMPLETED: [],
};

/**
 * Returns true if transitioning a visit from `from` to `to` is permitted.
 */
export function isAllowedVisitTransition(
  from: VisitStatus,
  to: VisitStatus,
): boolean {
  return ALLOWED_VISIT_TRANSITIONS[from].includes(to);
}

/**
 * Produces a deterministic, user-safe conflict message for illegal visit transitions.
 */
export function getTransitionErrorMessage(
  from: VisitStatus,
  to: VisitStatus,
): string {
  if (from === "COMPLETED") {
    return `Completed visits are immutable and cannot transition to ${to}.`;
  }
  if (from === to) {
    return `Visit is already in ${from} status.`;
  }
  return `Transition from ${from} to ${to} is not allowed.`;
}
