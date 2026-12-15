# Implementation Plan — Issue #12: Audit Logging and Admin User Management

## 1. SRS & Spec Alignment

- **Requirements Covered:**
  - **FR-15:** Admin staff account management (create staff user, update role, enable/disable account) and system audit log viewer with filtering and pagination.
  - **SEC-03:** Strict RBAC enforcement — only `ADMIN` can manage staff or view `AuditLog`; `ADMIN` has zero access to clinical records (`MedicalRecord`, `Prescription`).
  - **SEC-09:** Zero clinical text or sensitive medical details in audit logs, server logs, or URLs.
- **Allowed Roles:**
  - `/admin`, `/api/admin/users`, `/api/admin/users/[id]`, `/api/admin/audit-logs`: **`ADMIN` only**.
  - `RECEPTIONIST`, `DOCTOR`, unprovisioned/inactive users, and unauthenticated requests are denied (`401` / `403`).
- **Existing Infrastructure Verified:**
  - `src/lib/audit.ts` already defines `AuditAction.USER_CREATED`, `AuditAction.USER_UPDATED`, `AuditAction.USER_DISABLED`, and `recordAuditLog(tx, input)`.
  - `src/lib/auth/index.ts` already enforces `if (!user.isActive) throw new ForbiddenError("Staff account is inactive")` in `getCurrentUser()`.
  - `src/modules/navigation/nav.ts` already includes `{ href: "/admin", label: "Admin", role: "ADMIN" }`.

---

## 2. Data & Transaction Design

### Verified `prisma/schema.prisma` Models
- **`User`**: `id` (`String`, cuid), `name` (`String`), `email` (`String`, `@unique`), `role` (`Role`: `RECEPTIONIST | DOCTOR | ADMIN`), `isActive` (`Boolean`, `@default(true)`), `createdAt` (`DateTime`), `updatedAt` (`DateTime`).
- **`AuditLog`**: `id` (`String`, cuid), `userId` (`String?`), `action` (`String`), `resourceType` (`String`), `resourceId` (`String?`), `createdAt` (`DateTime`), relation `user User? @relation(fields: [userId], references: [id])`.

### Zod Input Schemas (`src/modules/admin/admin.schema.ts`)
- `createUserSchema`:
  - `name`: `z.string().trim().min(2, "Name must be at least 2 characters").max(120)`
  - `email`: `z.string().trim().toLowerCase().email("Valid email address is required").max(255)`
  - `role`: `z.enum(["RECEPTIONIST", "DOCTOR", "ADMIN"])`
- `updateUserSchema`:
  - `role`: `z.enum(["RECEPTIONIST", "DOCTOR", "ADMIN"]).optional()`
  - `isActive`: `z.boolean().optional()`
  - `.refine((v) => v.role !== undefined || v.isActive !== undefined, { message: "Provide at least role or isActive to update." })`
- `userIdParamSchema`:
  - `z.string().trim().min(1).max(64)`
- `auditLogQuerySchema`:
  - `action`: `z.string().trim().min(1).max(64).optional()`
  - `resourceType`: `z.string().trim().min(1).max(64).optional()`
  - `userId`: `z.string().trim().min(1).max(64).optional()`
  - `page`: `z.coerce.number().int().min(1).default(1)`
  - `pageSize`: `z.coerce.number().int().min(1).max(100).default(25)`

### Prisma Queries & `prisma.$transaction` Boundaries (`src/modules/admin/admin.service.ts`)
1. **`listUsers()`**:
   - `prisma.user.findMany` with explicit `select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, updatedAt: true }`, ordered by `[{ isActive: "desc" }, { createdAt: "desc" }]`.
2. **`createUser(actorId, rawInput)`**:
   - Validates `rawInput` with `createUserSchema`.
   - Runs inside `prisma.$transaction(async (tx) => { ... })`:
     - Checks `tx.user.findUnique({ where: { email } })`; if present, returns `{ ok: false, code: "DUPLICATE_EMAIL", error: "A staff account with this email already exists." }` (`409`). (Also handles Prisma `P2002` unique constraint error.)
     - Creates `tx.user.create({ data: { name, email, role, isActive: true }, select: USER_SELECT })`.
     - Calls `recordAuditLog(tx, { userId: actorId, action: AuditAction.USER_CREATED, resourceType: "User", resourceId: created.id })`.
3. **`updateUser(actorId, targetUserId, rawInput)`**:
   - Validates `targetUserId` and `rawInput` with `updateUserSchema`.
   - Runs inside `prisma.$transaction(async (tx) => { ... })`:
     - Fetches `tx.user.findUnique({ where: { id: targetUserId }, select: USER_SELECT })`; if missing, returns `{ ok: false, code: "USER_NOT_FOUND", error: "Staff user not found." }` (`404`).
     - **Self-lockout guard:** If `targetUserId === actorId` and (`isActive === false` or (`role !== undefined && role !== "ADMIN"`)), returns `{ ok: false, code: "SELF_LOCKOUT_PREVENTED", error: "You cannot disable or demote your own admin account." }` (`409`).
     - **Last-admin guard:** If `existing.role === "ADMIN" && existing.isActive` and the update sets `isActive === false` or `role !== "ADMIN"`, counts `tx.user.count({ where: { role: "ADMIN", isActive: true } })`; if `<= 1`, returns `{ ok: false, code: "LAST_ADMIN_LOCKOUT", error: "At least one active administrator account must remain." }` (`409`).
     - Updates `tx.user.update({ where: { id: targetUserId }, data: ..., select: USER_SELECT })`.
     - Records audit entries atomically:
       - If `existing.isActive && updated.isActive === false`, calls `recordAuditLog(tx, { userId: actorId, action: AuditAction.USER_DISABLED, resourceType: "User", resourceId: updated.id })`.
       - If `existing.role !== updated.role` or (`!existing.isActive && updated.isActive`), calls `recordAuditLog(tx, { userId: actorId, action: AuditAction.USER_UPDATED, resourceType: "User", resourceId: updated.id })`.
4. **`listAuditLogs(rawQuery)`**:
   - Validates `rawQuery` with `auditLogQuerySchema`.
   - Executes `prisma.auditLog.findMany` + `prisma.auditLog.count` in parallel with `where` built from optional `action`, `resourceType`, `userId`.
   - Explicit `select`: `{ id: true, userId: true, action: true, resourceType: true, resourceId: true, createdAt: true, user: { select: { id: true, name: true, email: true, role: true } } }`.
   - Ordered by `{ createdAt: "desc" }`, paginated with `skip: (page - 1) * pageSize`, `take: pageSize`.

---

## 3. Security & Privacy Checklist

- **Server-side RBAC Guards:**
  - Every `/api/admin/*` route handler calls `await requireRole(["ADMIN"])` as its first operation and delegates auth errors to `toAuthErrorResponse(error)` (`401`/`403` with `Cache-Control: no-store`).
  - All `200`/`201`/`400`/`404`/`409` responses from `/api/admin/*` include `Cache-Control: no-store`.
  - `/admin` Server Component calls `getShellAuthState()` inside `<Suspense>` and denies non-`ADMIN` roles with `ErrorState`.
- **Zero Clinical Data Leaks:**
  - `src/modules/admin/` and `src/app/admin/` NEVER import or query `MedicalRecord`, `Prescription`, `Visit`, or `Student` clinical fields.
  - `AuditLog` response only exposes metadata (`id`, `createdAt`, `action`, `resourceType`, `resourceId`, and actor `id`/`name`/`email`/`role`).
- **No PII/Clinical Text in Logs or URLs (SEC-09):**
  - Filter query params on `/api/admin/audit-logs` are strictly `action`, `resourceType`, `userId`, `page`, `pageSize` — no search strings containing patient names or medical text.
  - No `console.log` of user emails or PII.
- **AuditLog Action Names:**
  - `USER_CREATED` (`resourceType: "User"`)
  - `USER_UPDATED` (`resourceType: "User"`)
  - `USER_DISABLED` (`resourceType: "User"`)

---

## 4. UI & Viewport Plan

- **Primitives Used (`src/components/ui/`):**
  - `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`
  - `Button`, `Field`, `Input`, `Select`, `Tag`
  - `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`
  - `EmptyState`, `ErrorState`
- **Layout & Responsive Rules (`docs/ui-design.md`):**
  - Wrapped in `AppShell` with `getNavItemsForRole(user.role)` so the `Admin` tab is highlighted.
  - **Welcome Hero Banner:** Pastel gradient banner with `Welcome, {user.name}`, `ADMIN` `Tag`, and date pill.
  - **KPI Summary Row:** 4-column responsive grid (`grid-cols-2 lg:grid-cols-4`) using accented `Card`s (`blue`: Total Staff, `emerald`: Active Staff, `amber`: Inactive Staff, `purple`: Audit Events).
  - **Section Tabs (`Staff Management` / `Audit Logs`):** Touch-friendly `min-h-11` tab buttons switching between:
    1. **Staff Management:**
       - *Create Staff Account* form (`name`, `email`, `role` `Select`, `Create Staff` `Button` with `min-h-11`).
       - *Staff Directory*: Desktop `Table` (`hidden md:block`) and `375px`-safe mobile card list (`md:hidden`) with `min-h-11` role `Select` and `Disable` / `Enable` `Button` per row (own account controls disabled with clear label).
    2. **Audit Logs:**
       - Filter bar (`action` `Select`, `resourceType` `Select`, `Apply` & `Reset` `Button`s with `min-h-11`).
       - Audit log `Table` (`hidden md:block`) and mobile card list (`md:hidden`) displaying timestamp, actor name/email/role `Tag`, `action` `Tag`, `resourceType`, and `resourceId`.
       - Pagination footer (`Previous` / `Next` `Button`s with `min-h-11` and page counter).

---

## 5. File-by-File Plan

### Business Logic & UI Components (`src/modules/admin/`)
- `src/modules/admin/admin.schema.ts` — Zod schemas (`createUserSchema`, `updateUserSchema`, `userIdParamSchema`, `auditLogQuerySchema`).
- `src/modules/admin/admin.types.ts` — `AdminUserSummary`, `AuditLogEntry`, `PaginatedAuditLogs`, and service result discriminated unions.
- `src/modules/admin/admin.service.ts` — `listUsers`, `createUser`, `updateUser`, `listAuditLogs` with `prisma.$transaction` and `recordAuditLog`.
- `src/modules/admin/components/AdminDashboardClient.tsx` — Client dashboard with Staff Management & Audit Log tabs, inline feedback, and mobile-responsive views.

### Thin App Router Pages & API Routes (`src/app/`)
- `src/app/admin/page.tsx` — Server Component using `Suspense`, `getShellAuthState()`, `ADMIN` role check, and initial `listUsers()` + `listAuditLogs()` data load.
- `src/app/api/admin/users/route.ts` — `GET` (list users) and `POST` (create user).
- `src/app/api/admin/users/[id]/route.ts` — `PATCH` (update role / `isActive`).
- `src/app/api/admin/audit-logs/route.ts` — `GET` (filtered & paginated audit logs).

### Tests
- `src/modules/admin/admin.test.ts` — Unit tests for schemas, self-lockout, last-admin lockout, audit action selection, and absence of clinical fields.
- `src/app/api/admin/users/route.test.ts` — Route tests for `GET` & `POST` (401, 403 for `RECEPTIONIST`/`DOCTOR`, 400 validation, 409 duplicate email, 200/201 success).
- `src/app/api/admin/users/[id]/route.test.ts` — Route tests for `PATCH` (401, 403, 400, 404, 409 self/last-admin lockout, 200 success).
- `src/app/api/admin/audit-logs/route.test.ts` — Route tests for `GET` (401, 403, 400 invalid query, 200 filtered/paginated metadata).
- `src/modules/admin/admin.integration.test.ts` — Real PostgreSQL integration tests.

---

## 6. Test Matrix

| Test File | Cases Covered |
| :--- | :--- |
| `src/modules/admin/admin.test.ts` | Schema validation (`createUserSchema`, `updateUserSchema`, `auditLogQuerySchema`), self-disable/demotion rejection (`SELF_LOCKOUT_PREVENTED`), last-admin rejection (`LAST_ADMIN_LOCKOUT`), `USER_CREATED` / `USER_UPDATED` / `USER_DISABLED` audit calls, no `medicalRecord`/`prescription` in queries |
| `src/app/api/admin/users/route.test.ts` | `GET` & `POST`: 401 unauthenticated, 403 `RECEPTIONIST`, 403 `DOCTOR`, 400 invalid JSON/fields, 409 duplicate email, 200/201 `ADMIN` with `Cache-Control: no-store` |
| `src/app/api/admin/users/[id]/route.test.ts` | `PATCH`: 401 unauthenticated, 403 `RECEPTIONIST`/`DOCTOR`, 400 invalid body, 404 unknown user, 409 self/last-admin lockout, 200 `ADMIN` with `Cache-Control: no-store` |
| `src/app/api/admin/audit-logs/route.test.ts` | `GET`: 401 unauthenticated, 403 `RECEPTIONIST`/`DOCTOR`, 400 invalid pagination, 200 `ADMIN` with `action`/`resourceType`/`page` params and `Cache-Control: no-store` |
| `src/modules/admin/admin.integration.test.ts` | Real DB: `createUser` writes `User` + `AuditLog(USER_CREATED)` atomically; `updateUser` role change writes `USER_UPDATED`; `updateUser({ isActive: false })` writes `USER_DISABLED` and subsequent `getCurrentUser()` throws `ForbiddenError`; duplicate email returns `409`; self-disable & last-admin disable blocked; `listAuditLogs` filters & paginates accurately |

---

Ready for the `implementer` skill.
