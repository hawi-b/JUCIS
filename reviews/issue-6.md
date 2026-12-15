# Adversarial Review Report — Issue #6 / PR #27

- **PR:** #27 (`feat/issue-6-visit-api`)
- **Plan:** `plans/issue-6.md`
- **Reviewer:** Adversarial Security & Quality Reviewer

## Verification Runs (Sandboxed)
- `pnpm typecheck`: **PASS** (`next typegen && tsc --noEmit`, exit code 0)
- `pnpm lint`: **PASS** (`eslint .`, exit code 0)
- `pnpm test:unit`: **PASS** (`vitest run --project unit`, 4 files, 43 tests passed, including 21 tests in `src/modules/visits/visit.test.ts`)
- `pnpm test:integration` / `pnpm build`: Not run in this sandboxed review session (integration suite `src/modules/visits/visit.integration.test.ts` inspected statically).

## Hard Gate Audit

### 1. RBAC & Data Leaks — PASS
- `GET /api/visits` (`src/app/api/visits/route.ts:25`) calls `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` first.
- `POST /api/visits` (`src/app/api/visits/route.ts:36`) calls `requireRole(["RECEPTIONIST"])` first.
- `PATCH /api/visits/[id]/status` (`src/app/api/visits/[id]/status/route.ts:29`) calls `requireRole(["DOCTOR"])` first.
- `requireRole` (`src/lib/auth/index.ts`) delegates to `getCurrentUser()`, rejecting unauthenticated/unverified Clerk sessions (`401`), unprovisioned users (`403`), and inactive users (`User.isActive === false`, `403`).
- `SAFE_VISIT_QUEUE_SELECT` (`src/modules/visits/visit.service.ts:26-53`) explicitly selects only visit summary, student demographic/ID fields, and doctor `{ id, name }`; `medicalRecord` and `prescriptions` are never selected or included.
- `getTodayQueue("ADMIN")` (`src/modules/visits/visit.service.ts:196-198`) returns `{ counts }` only with no `items` array.
- `transitionVisitStatus` (`src/modules/visits/visit.service.ts:266-278`) enforces `existing.doctorId === actorId` for `WITH_DOCTOR -> COMPLETED`, returning `403 FORBIDDEN` otherwise.

### 2. State Machine & Transactions — PASS
- `ALLOWED_VISIT_TRANSITIONS` (`src/modules/visits/visit.transitions.ts:7-14`) strictly permits only `WAITING -> WITH_DOCTOR` and `WITH_DOCTOR -> COMPLETED`; `COMPLETED` has `[]` transitions.
- Illegal transitions (including backward, skip, same-status, and any transition from `COMPLETED`) return `ILLEGAL_TRANSITION` (`409 Conflict`).
- `createVisit` (`src/modules/visits/visit.service.ts:107-159`) runs student lookup, per-student `pg_advisory_xact_lock`, same-day open-visit check, `visit.create`, and `recordAuditLog` inside a single `prisma.$transaction`.
- `transitionVisitStatus` (`src/modules/visits/visit.service.ts:244-311`) runs `findUnique`, conditional `updateMany` (preventing concurrent claim races with `409 CONFLICT`), `findUniqueOrThrow`, and `recordAuditLog` inside a single `prisma.$transaction`.
- Note: Full consultation submission (`MedicalRecord` + `Prescription[]` on `WITH_DOCTOR -> COMPLETED`) is scoped to Issue #14 per `plans/issue-6.md`.

### 3. Audit Contract — PASS
- `createVisit` logs `AuditAction.VISIT_CREATED` with `resourceType: "Visit"` and `resourceId: created.id` inside `prisma.$transaction`.
- `transitionVisitStatus` logs `AuditAction.VISIT_STARTED` (`WAITING -> WITH_DOCTOR`) and `AuditAction.VISIT_COMPLETED` (`WITH_DOCTOR -> COMPLETED`) with `resourceType: "Visit"` and `resourceId: visitId` inside `prisma.$transaction`.

### 4. Next.js 16 & Performance — PASS
- All responses in `src/app/api/visits/route.ts` and `src/app/api/visits/[id]/status/route.ts` set `Cache-Control: no-store`.
- `PATCH` (`src/app/api/visits/[id]/status/route.ts:42`) awaits `context.params` per Next.js 16 convention.
- No Prisma imports in `src/app/`; Prisma types/client in `src/modules/visits/` import from `@/generated/prisma/client` and `@/lib/db`.
- No N+1 queries (`getTodayQueue` uses 1 `groupBy` and at most 1 `findMany` with explicit `select`).

### 5. UI & Mobile UX — N/A
- Issue #6 is backend-only (domain module + API routes) with no UI changes.

### 6. PII & Tests — PASS
- Zero PII in logs, error messages, URLs, or `localStorage`.
- `src/modules/visits/visit.test.ts` covers `401`, `403`, `400`, `404`, `409`, and `200`/`201` paths across all three route handlers, state machine transitions, Zod schemas, and `SAFE_VISIT_QUEUE_SELECT` clinical-field exclusion.
- `src/modules/visits/visit.integration.test.ts` covers Postgres transactions, concurrent duplicate-visit advisory locking, FIFO queue ordering, `ADMIN` counts-only visibility, concurrent doctor claim races, and `AuditLog` atomicity.

VERDICT: PASS
