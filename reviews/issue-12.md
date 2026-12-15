# Adversarial Review — Issue #12 / PR #33 (`feat/issue-12-admin-audit`)

## Scope Reviewed
- Diff audited against `main` (`git diff main...HEAD`)
- Plan & Specs: `plans/issue-12.md`, `docs/rbac-and-security.md`, `docs/audit-contract.md`, `docs/ui-design.md`, `docs/framework-gotchas.md`
- Files changed/added:
  - `plans/issue-12.md`
  - `src/modules/admin/admin.schema.ts`
  - `src/modules/admin/admin.types.ts`
  - `src/modules/admin/admin.service.ts`
  - `src/modules/admin/components/AdminDashboardClient.tsx`
  - `src/app/admin/page.tsx`
  - `src/app/api/admin/users/route.ts`
  - `src/app/api/admin/users/[id]/route.ts`
  - `src/app/api/admin/audit-logs/route.ts`
  - `src/modules/admin/admin.test.ts`
  - `src/modules/admin/admin.integration.test.ts`
  - `src/app/api/admin/users/route.test.ts`
  - `src/app/api/admin/users/[id]/route.test.ts`
  - `src/app/api/admin/audit-logs/route.test.ts`

---

## 6 Hard Gates Audit

### 1. RBAC & Data Leaks — PASS
- Every `/api/admin/*` route handler (`GET`/`POST /api/admin/users`, `PATCH /api/admin/users/[id]`, `GET /api/admin/audit-logs`) calls `await requireRole(["ADMIN"])` as its first operation and maps auth failures via `toAuthErrorResponse(error)` (`401` / `403` with `Cache-Control: no-store`).
- `requireRole(["ADMIN"])` delegates to `getCurrentUser()` in `src/lib/auth/index.ts`, which rejects `user.isActive === false` with `ForbiddenError("Staff account is inactive")`.
- `src/app/admin/page.tsx` calls `getShellAuthState()` inside `<Suspense>` and blocks unauthenticated, unprovisioned/inactive, and non-`ADMIN` users with `EmptyState` / `ErrorState` before loading any staff or audit data.
- Zero clinical data leaks: `USER_SELECT` (`id`, `name`, `email`, `role`, `isActive`, `createdAt`, `updatedAt`) and `AUDIT_LOG_SELECT` (`id`, `userId`, `action`, `resourceType`, `resourceId`, `createdAt`, `user: { id, name, email, role }`) never select or include `MedicalRecord`, `Prescription`, `Visit`, or `Student` fields.

### 2. State Machine & Transactions — PASS
- `createUser` (`src/modules/admin/admin.service.ts`) wraps the duplicate-email check, `tx.user.create`, and `recordAuditLog(tx, ...)` inside `prisma.$transaction`, and maps Prisma `P2002` unique constraint errors to `409 DUPLICATE_EMAIL`.
- `updateUser` (`src/modules/admin/admin.service.ts`) runs inside `prisma.$transaction`, enforces self-lockout prevention (`SELF_LOCKOUT_PREVENTED` when `targetId === actorId` and disabling or demoting from `ADMIN`) and last-admin protection (`LAST_ADMIN_LOCKOUT` when `activeAdminCount <= 1`), updates the user, and records audit logs atomically.

### 3. Audit Contract — PASS
- `createUser` records `AuditAction.USER_CREATED` (`resourceType: "User"`, `resourceId: created.id`, `userId: actorId`) inside `prisma.$transaction`.
- `updateUser` records `AuditAction.USER_DISABLED` (`resourceType: "User"`) when transitioning `isActive: true -> false`, and `AuditAction.USER_UPDATED` (`resourceType: "User"`) when changing `role` or re-enabling `isActive: false -> true`, inside `prisma.$transaction`.

### 4. Next.js 16 & Performance — PASS
- `src/app/admin/page.tsx` wraps `AdminDashboardContent` in `<Suspense fallback={<AdminShellSkeleton />}>` and reads dynamic auth state via `getShellAuthState()` so authenticated admin data is never statically cached under `cacheComponents`.
- All `/api/admin/*` responses (success and error) include `Cache-Control: no-store`.
- `listAuditLogs` runs `findMany` and `count` in parallel (`Promise.all`) with bounded pagination (`pageSize` max `100`).
- Zero Prisma imports in `src/app/` or in `AdminDashboardClient.tsx` (`"use client"` only imports `STAFF_ROLES` and `type StaffRole` from `../admin.schema`).

### 5. UI & Mobile UX — PASS
- `AdminDashboardClient` and `src/app/admin/page.tsx` reuse `@/components/ui` primitives (`AppShell`, `Button`, `Card`, `EmptyState`, `ErrorState`, `Field`, `Input`, `Select`, `Table`, `Tag`).
- All `Button`, `Input`, and `Select` controls use `min-h-11` touch targets.
- Desktop tables (`hidden md:block`) pair with `375px`-safe mobile card lists (`md:hidden`) using `min-w-0`, `break-words`, `break-all`, and responsive grids (`grid-cols-2 lg:grid-cols-4` for KPIs).

### 6. PII & Tests — PASS
- Zero `console.log`, `localStorage`, or PII/clinical text in URLs; `/api/admin/audit-logs` query parameters are strictly `action`, `resourceType`, `userId`, `page`, and `pageSize`.
- Negative `401` and `403` (`RECEPTIONIST` / `DOCTOR`) RBAC tests, `400` validation tests, `404` / `409` conflict tests, and `Cache-Control: no-store` assertions are present in `src/app/api/admin/users/route.test.ts`, `src/app/api/admin/users/[id]/route.test.ts`, and `src/app/api/admin/audit-logs/route.test.ts`.
- Service unit tests (`src/modules/admin/admin.test.ts`) and Postgres integration tests (`src/modules/admin/admin.integration.test.ts`) cover schema validation, self/last-admin lockout guards, atomic audit logging, `isActive === false` auth rejection, and audit log filtering/pagination.

---

## Verification Results (Sandbox)
- `pnpm typecheck`: PASS (`next typegen && tsc --noEmit` exited 0)
- `pnpm lint`: PASS (`eslint .` exited 0)
- `pnpm test:unit`: PASS (14 test files, 136 tests passed)
- `pnpm test:integration` / `pnpm build` / `gh pr review` / `gh pr merge`: Not run in this sandboxed reviewer session (delegated to parent).

VERDICT: PASS
