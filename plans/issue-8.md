# Implementation Plan — Issue #8: Authentication, Roles, and Server-Side Authorization

## 1. SRS & Spec Alignment
- **Requirements Covered:**
  - `FR-01`: Staff authentication via Clerk with pre-provisioned clinic roles (`RECEPTIONIST`, `DOCTOR`, `ADMIN`) mapped to `User` in PostgreSQL.
  - `SEC-01` to `SEC-04`: Secure server-side session verification, edge/proxy route protection (`src/proxy.ts`), strict server-side RBAC (`requireRole(...)`), immediate denial of inactive (`isActive: false`) or unprovisioned accounts, and zero clinical data exposure to unauthorized roles.
- **Allowed Roles & Access Rules:**
  - `RECEPTIONIST`, `DOCTOR`, `ADMIN`: May authenticate via `/sign-in` and inspect their own provisioned session via `GET /api/auth/me`.
  - Unauthenticated requests: Denied (`401` JSON with `Cache-Control: no-store` on `/api/*`; redirected to `/sign-in` on protected page routes).
  - Authenticated Clerk users without a matching active `User` row in PostgreSQL (`!user` or `user.isActive === false`): Denied (`403 Forbidden`) — self-signup accounts are never auto-provisioned (`docs/auth-mapping.md`).
  - Role-restricted endpoints and Server Actions: Enforced server-side via `requireRole([...])` (`403 Forbidden` when the user's `role` is not in the allowed list).

---

## 2. Data & Transaction Design
- **Prisma Model (`prisma/schema.prisma`):**
  - `User`: `id` (`String @id @default(cuid())`), `name` (`String`), `email` (`String @unique`), `role` (`Role`: `RECEPTIONIST | DOCTOR | ADMIN`), `isActive` (`Boolean @default(true)`), `createdAt` (`DateTime`), `updatedAt` (`DateTime`).
- **Queries & Schemas:**
  - `getCurrentUser()` in `src/lib/auth/index.ts`:
    1. Calls `currentUser()` from `@clerk/nextjs/server`. If `null` → throws `UnauthorizedError` (401).
    2. Extracts the primary email matching `clerkUser.primaryEmailAddressId ?? clerkUser.primaryEmailAddress` and verifies `primaryEmail.verification?.status === "verified"`. Otherwise → throws `UnauthorizedError` (401).
    3. Queries `prisma.user.findUnique({ where: { email: primaryEmail.emailAddress } })`.
    4. If `!user` → throws `ForbiddenError("Staff account is not provisioned")` (403).
    5. If `!user.isActive` → throws `ForbiddenError("Staff account is inactive")` (403).
  - `GET /api/auth/me`:
    - No request body or query params (no Zod input schema needed).
    - Calls `requireAuth()` (which delegates to `getCurrentUser()`).
    - Returns `{ user: { id, name, email, role, isActive } }` with HTTP `200` and `Cache-Control: no-store`.
- **Transaction Boundaries:**
  - Auth resolution and `GET /api/auth/me` are read-only lookups on `User`; no multi-table writes or `prisma.$transaction` blocks are required for Issue #8.

---

## 3. Security & Privacy Checklist
- **Server-Side Guards:**
  - `src/proxy.ts` uses `clerkMiddleware` with `isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"])`.
    - For `/api/*` routes (excluding public routes if any): when unauthenticated (`!userId` from `await auth()`), return `NextResponse.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "no-store" } })` so API callers reliably receive `401` JSON rather than an HTML redirect.
    - For non-API page routes: call `await auth.protect()` so unauthenticated page requests redirect to `/sign-in`.
  - Every API route handler and Server Action calls `requireRole([...])` (or `requireAuth()` for role-agnostic session inspection in `/api/auth/me`) as its first operation.
  - Add a shared `toAuthErrorResponse(error)` helper in `src/lib/auth/index.ts` that maps `UnauthorizedError` → `401` and `ForbiddenError` → `403` with `Cache-Control: no-store` (re-throwing unknown errors), so route handlers do not duplicate auth error mapping.
- **Data Leak Prevention:**
  - `getCurrentUser()` and `GET /api/auth/me` query only `User` and never `include` or `select` `MedicalRecord`, `Prescription`, `Visit`, or `Student` fields.
  - `GET /api/auth/me` sets `Cache-Control: no-store` and returns only `{ id, name, email, role, isActive }`.
  - Never log PII, emails, or clinical data, and never place user/patient identifiers in URL query params or `localStorage`.
  - `src/app/layout.tsx` configures `<ClerkProvider signInUrl="/sign-in" signInFallbackRedirectUrl="/">` (and `.env.example` documents `NEXT_PUBLIC_CLERK_SIGN_IN_URL="/sign-in"`) so Clerk redirects stay inside the application.
- **Audit Logging:**
  - Per `docs/audit-contract.md`, read-only auth/session checks do not emit `AuditLog` entries (`USER_CREATED`, `USER_UPDATED`, `USER_DISABLED` are emitted by Admin user management).

---

## 4. UI & Viewport Plan
- **Sign-In Route (`src/app/sign-in/[[...sign-in]]/page.tsx`):**
  - Renders inside a clean, centered responsive layout matching `docs/ui-design.md` (`min-h-screen`, icy blue-gray canvas gradient `from-[#F4F7FC] to-[#EEF3FB]`, dark-mode support) with JUCIS clinic branding above Clerk's `<SignIn />` component.
  - Mobile-first (`375px` viewport): full-width centered container (`max-w-md px-4 py-8`) with `min-h-11` interactive targets and zero horizontal overflow.
  - Never queries or displays any clinic, student, or patient data.
- **Unauthenticated & Forbidden States (`src/app/page.tsx`, `src/components/shell/AppShell.tsx`):**
  - Already wired to `/sign-in` via `<Link href="/sign-in">` and `<SignOutButton redirectUrl="/sign-in">`. Creating `src/app/sign-in/[[...sign-in]]/page.tsx` completes these navigation targets.

---

## 5. File-by-File Plan

| File | Layer | Responsibility |
| :--- | :--- | :--- |
| `src/lib/auth/index.ts` | Core Auth (`src/lib/`) | Keep `UnauthorizedError`, `ForbiddenError`, `getCurrentUser`, `requireAuth`, `requireRole`, `getShellAuthState`; add `toAuthErrorResponse(error)` helper returning `401`/`403` `NextResponse.json` with `Cache-Control: no-store`. |
| `src/proxy.ts` | Edge / Proxy (`src/`) | Enforce Clerk session on all non-public routes (`/sign-in(.*)`, `/sign-up(.*)`): return `401` JSON (`no-store`) for unauthenticated `/api/*` requests and `auth.protect()` redirect for unauthenticated page requests. |
| `src/app/api/auth/me/route.ts` | Thin Route Handler (`src/app/`) | `GET` handler calling `requireAuth()` and `toAuthErrorResponse(error)`, returning `{ user: { id, name, email, role, isActive } }` with `Cache-Control: no-store`. |
| `src/app/sign-in/[[...sign-in]]/page.tsx` | Thin UI Page (`src/app/`) | Clerk `<SignIn />` catch-all route styled with `docs/ui-design.md` canvas and JUCIS branding, mobile-first (`375px`). |
| `src/app/layout.tsx` | Root Layout (`src/app/`) | Pass `signInUrl="/sign-in"` and `signInFallbackRedirectUrl="/"` to `<ClerkProvider>`. |
| `.env.example` | Config Docs | Document `NEXT_PUBLIC_CLERK_SIGN_IN_URL="/sign-in"` alongside Clerk keys. |
| `src/lib/auth/index.test.ts` | Unit Tests | Comprehensive unit tests for `getCurrentUser`, `requireAuth`, `requireRole`, `getShellAuthState`, and `toAuthErrorResponse`. |
| `src/app/api/auth/me/route.test.ts` | Unit Tests | Unit tests for `GET /api/auth/me` (401, 403, 200 + `no-store` header). |
| `src/lib/auth/index.integration.test.ts` | Integration Tests | DB-backed tests verifying `getCurrentUser` and `requireRole` against real PostgreSQL `User` rows (active roles, inactive user, unprovisioned email). |

---

## 6. Test Matrix

### Unit Tests (`pnpm test:unit`)
1. **`src/lib/auth/index.test.ts`** (mocking `server-only`, `@clerk/nextjs/server`, and `@/lib/db`):
   - `getCurrentUser()` / `requireAuth()`:
     - Throws `UnauthorizedError` (401) when `currentUser()` returns `null`.
     - Throws `UnauthorizedError` (401) when primary email is missing or `verification.status !== "verified"`.
     - Throws `ForbiddenError` (403) when `prisma.user.findUnique` returns `null` (verifies no auto-provisioning).
     - Throws `ForbiddenError` (403) when `user.isActive === false`.
     - Returns the Prisma `User` when Clerk primary email is verified and `User` is active.
   - `requireRole()`:
     - Throws `UnauthorizedError` (401) when unauthenticated.
     - Throws `ForbiddenError` (403) when `RECEPTIONIST` calls `requireRole(["DOCTOR"])` (acceptance criterion).
     - Throws `ForbiddenError` (403) when `ADMIN` calls `requireRole(["DOCTOR"])`.
     - Throws `ForbiddenError` (403) when `DOCTOR` calls `requireRole(["RECEPTIONIST", "ADMIN"])`.
     - Returns `User` when role is in `allowedRoles` (`RECEPTIONIST`, `DOCTOR`, `ADMIN`).
   - `getShellAuthState()`:
     - Returns `{ status: "unauthenticated" }` on `UnauthorizedError`.
     - Returns `{ status: "forbidden", message }` on `ForbiddenError`.
     - Returns `{ status: "authenticated", user: { id, name, role } }` on success.
   - `toAuthErrorResponse()`:
     - Maps `UnauthorizedError` → `401` JSON with `Cache-Control: no-store`.
     - Maps `ForbiddenError` → `403` JSON with `Cache-Control: no-store`.
     - Re-throws non-auth errors.
2. **`src/app/api/auth/me/route.test.ts`**:
   - Returns `401` JSON (`no-store`) when `requireAuth()` throws `UnauthorizedError`.
   - Returns `403` JSON (`no-store`) when `requireAuth()` throws `ForbiddenError` (unprovisioned or inactive).
   - Returns `200` JSON (`no-store`) with `{ user: { id, name, email, role, isActive } }` when authenticated.

### DB Integration Tests (`pnpm test:integration`)
3. **`src/lib/auth/index.integration.test.ts`** (mocking `server-only` and `currentUser()`, using real `prisma` against PostgreSQL):
   - Resolves active `RECEPTIONIST`, `DOCTOR`, and `ADMIN` users from PostgreSQL by verified email.
   - Rejects unprovisioned email with `ForbiddenError` (403) and confirms no `User` row is created.
   - Rejects inactive user (`isActive: false`) with `ForbiddenError` (403).
   - Rejects `RECEPTIONIST` on `requireRole(["DOCTOR"])` with `ForbiddenError` (403).

---

**Ready for Implementation:** `plans/issue-8.md` is complete and ready for the `implementer` skill.
