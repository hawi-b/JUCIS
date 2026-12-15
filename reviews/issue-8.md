# Adversarial Security & Quality Review — Issue #8 / PR #29

**Branch:** `feat/issue-8-auth-rbac`  
**Plan:** `plans/issue-8.md`  
**Scope:** Clerk ↔ Prisma `User` authentication mapping, `src/proxy.ts` route protection, `GET /api/auth/me`, `/sign-in` page, `toAuthErrorResponse`, and unit/integration tests.

---

## 1. Gate Audit Results

### Gate 1: RBAC & Data Leaks — PASS
- `src/lib/auth/index.ts`:
  - `getCurrentUser()` calls `currentUser()`, throws `UnauthorizedError` (401) if unauthenticated or if the primary email is missing or not `"verified"`.
  - Queries `prisma.user.findUnique({ where: { email: primaryEmail.emailAddress } })` and throws `ForbiddenError` (403) when no `User` row exists (`"Staff account is not provisioned"`) or when `!user.isActive` (`"Staff account is inactive"`). Self-signup accounts are never auto-provisioned (`docs/auth-mapping.md`).
  - `requireRole(allowedRoles)` enforces server-side role checks and throws `ForbiddenError` (403) on role mismatch.
  - `toAuthErrorResponse(error)` maps `UnauthorizedError` → `401` and `ForbiddenError` → `403` JSON with `Cache-Control: no-store`, re-throwing unexpected errors.
- `src/app/api/auth/me/route.ts`:
  - Calls `requireAuth()` as its first operation and delegates error handling to `toAuthErrorResponse(error)`.
  - Returns only `{ user: { id, name, email, role, isActive } }` with HTTP `200` and `Cache-Control: no-store`. Never queries or exposes `Student`, `Visit`, `MedicalRecord`, or `Prescription`.
- `src/proxy.ts`:
  - Allows `/sign-in(.*)` and `/sign-up(.*)` as public routes.
  - Returns `401` JSON (`{ error: "Authentication required" }`, `Cache-Control: no-store`) for unauthenticated `/api(.*)` and `/trpc(.*)` requests.
  - Calls `await auth.protect()` for all other non-public routes.

### Gate 2: State Machine & Transactions — PASS (N/A)
- Issue #8 performs read-only `User` lookups; no multi-table mutations or visit state transitions are introduced.

### Gate 3: Audit Contract — PASS (N/A)
- Per `docs/audit-contract.md`, read-only session inspection (`GET /api/auth/me`, `getCurrentUser`) does not emit `AuditLog` records.

### Gate 4: Next.js 16 & Performance — PASS
- `src/proxy.ts` follows the Next.js 16 proxy convention and stays lightweight.
- `src/app/sign-in/[[...sign-in]]/page.tsx` wraps `<SignIn />` in `<Suspense>` for `cacheComponents: true` compatibility.
- `src/lib/auth/index.ts` enforces `import "server-only"`, imports Prisma types from `@/generated/prisma/client`, and uses `@/lib/db`.
- No Prisma imports in `src/app/` or Client Components, and no static caching of user/clinic responses (`Cache-Control: no-store` set on `/api/auth/me` and proxy 401 responses).

### Gate 5: UI & Mobile UX — PASS
- `src/app/sign-in/[[...sign-in]]/page.tsx` uses a centered `max-w-md` mobile-first layout (`min-h-screen`, `overflow-x-hidden`, `px-4 py-8`) matching `docs/ui-design.md` (`#F4F7FC` → `#EEF3FB` canvas, `#163E9C` → `#2563EB` primary gradient, `min-h-11` button target).
- `src/app/layout.tsx` configures `<ClerkProvider signInUrl="/sign-in" signInFallbackRedirectUrl="/">`, and `.env.example` documents `NEXT_PUBLIC_CLERK_SIGN_IN_URL="/sign-in"`.

### Gate 6: PII & Tests — PASS
- Zero PII in `console.log`, error messages, URLs, or `localStorage`.
- Unit tests cover all negative 401/403 paths and 200 responses:
  - `src/lib/auth/index.test.ts` (19 tests)
  - `src/app/api/auth/me/route.test.ts` (3 tests)
- DB integration tests in `src/lib/auth/index.integration.test.ts` cover active roles, unprovisioned 403 (no auto-create), inactive 403, and role mismatch 403.

---

## 2. Verification Commands Run (Sandbox)
- `pnpm typecheck` — PASS (`next typegen && tsc --noEmit`)
- `pnpm lint` — PASS (`eslint .`)
- `pnpm test:unit` — PASS (7 test files, 78 tests passed)
- *Note:* `pnpm build` and `pnpm test:integration` were not run in this sandboxed review per caller instructions.

---

VERDICT: PASS
