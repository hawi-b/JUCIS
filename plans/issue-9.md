# Implementation Plan: Issue #9 — [Dev B] Reception Dashboard and Waiting Queue

## 1. SRS & Spec Alignment
- **Functional Requirements:**
  - **FR-08 (Reception Dashboard):** Displays today's visit counts (`Visits today`, `Waiting`, `With doctor`, `Completed`), the live waiting queue (`WAITING` and `WITH_DOCTOR` ordered FIFO by `createdAt`), a search box to filter the queue and navigate to student registration (`/reception/students/new`), an empty state (`"No patients waiting"`), and the ability to remove `WAITING` visits from the queue.
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - `/reception` page: `RECEPTIONIST` only (`DOCTOR` and `ADMIN` see an Access Denied `ErrorState`; unauthenticated users see Sign In `EmptyState`).
  - `GET /api/visits`: `RECEPTIONIST`, `DOCTOR`, `ADMIN` (already implemented; `ADMIN` receives `counts` only, `RECEPTIONIST` and `DOCTOR` receive `counts` + `items` without clinical fields).
  - `DELETE /api/visits/[id]`: `RECEPTIONIST` only (`401` if unauthenticated, `403` if `DOCTOR` or `ADMIN`).
- **Next.js 16 Compliance (`docs/framework-gotchas.md`):**
  - `cacheComponents: true` compatible: `src/app/reception/page.tsx` wraps `<ReceptionDashboardContent />` in `<Suspense>` and reads `getShellAuthState()` + `getTodayQueue("RECEPTIONIST")` per-request.
  - All API responses from `DELETE /api/visits/[id]` set `Cache-Control: no-store`.

---

## 2. Data & Transaction Design

### A. Zod Schemas (`src/modules/visits/visit.schema.ts`)
- Reuse existing `visitIdSchema` (`z.string().trim().min(1, "Visit ID is required").max(64)`).

### B. Service Layer (`src/modules/visits/visit.service.ts` & `visit.types.ts`)
- Add `RemoveVisitResult` to `src/modules/visits/visit.types.ts`:
  - `{ ok: true; deletedId: string }`
  - `{ ok: false; code: "VALIDATION_ERROR"; error: string; fieldErrors: VisitFieldErrors }`
  - `{ ok: false; code: "NOT_FOUND"; error: string }`
  - `{ ok: false; code: "CONFLICT"; error: string }`
- Add `removeWaitingVisit(actorId: string, rawVisitId: string): Promise<RemoveVisitResult>` to `src/modules/visits/visit.service.ts`:
  1. Validate `rawVisitId` with `visitIdSchema.safeParse(rawVisitId)`; return `VALIDATION_ERROR` on failure.
  2. Run inside `prisma.$transaction(async (tx) => { ... })`:
     - Query `tx.visit.findUnique({ where: { id: visitId }, select: { id: true, status: true } })`.
     - If `!existing`, return `{ ok: false, code: "NOT_FOUND", error: "Visit was not found." }`.
     - If `existing.status !== "WAITING"`, return `{ ok: false, code: "CONFLICT", error: "Only WAITING visits can be removed from the queue." }`.
     - Execute conditional delete: `const deleted = await tx.visit.deleteMany({ where: { id: visitId, status: "WAITING" } })`.
     - If `deleted.count === 0`, return `{ ok: false, code: "CONFLICT", error: "Visit status was modified concurrently. Please refresh and try again." }`.
     - Call `await recordAuditLog(tx, { userId: actorId, action: AuditAction.VISIT_REMOVED, resourceType: "Visit", resourceId: visitId })`.
     - Return `{ ok: true, deletedId: visitId }`.

### C. API Route (`src/app/api/visits/[id]/route.ts`)
- Export `DELETE(request: Request, context: { params: Promise<{ id: string }> })`:
  1. Call `const user = await requireRole(["RECEPTIONIST"])`; map `UnauthorizedError` → `401`, `ForbiddenError` → `403`.
  2. Await `context.params` to read `id` and call `removeWaitingVisit(user.id, id)`.
  3. Map result codes:
     - `VALIDATION_ERROR` → `400` `{ error, fieldErrors }`
     - `NOT_FOUND` → `404` `{ error }`
     - `CONFLICT` → `409` `{ error }`
     - `ok: true` → `200` `{ deletedId: result.deletedId }`
  4. All responses use `Cache-Control: no-store`.

### D. Live Queue Synchronization (Acceptance Criteria)
- `ReceptionDashboardClient` initializes with SSR-fetched `initialCounts` and `initialItems` (serialized `createdAt` / `completedAt` ISO strings).
- `refreshQueue()` fetches `GET /api/visits` with `{ cache: "no-store" }` and updates `counts` and `items` without a full page reload.
- Triggers for `refreshQueue()`:
  1. Explicit `Refresh` button in the Waiting Queue card header.
  2. Window custom events: `"jucis:visit-created"` and `"jucis:queue-updated"`.
  3. Periodic polling (`15_000ms` interval, only firing when `document.visibilityState === "visible"`).
  4. Window `"focus"` / `"visibilitychange"` when returning to the tab.
  5. Immediately after a successful `DELETE /api/visits/[id]` call.

---

## 3. Security & Privacy Checklist
- **Authentication & RBAC Guards:**
  - `src/app/reception/page.tsx`: `getShellAuthState()` + explicit `user.role !== "RECEPTIONIST"` guard.
  - `src/app/api/visits/[id]/route.ts`: `requireRole(["RECEPTIONIST"])` before any DB access.
- **Zero Clinical Data Leaks:**
  - `getTodayQueue("RECEPTIONIST")` uses `SAFE_VISIT_QUEUE_SELECT`, which never selects `medicalRecord` or `prescriptions`.
  - `removeWaitingVisit` selects only `{ id: true, status: true }` and returns only `{ deletedId }`.
  - Client components type and render only student demographics, `reason`, `status`, `createdAt`, and `doctor.name`.
- **No PII in URLs or Logs:**
  - Search input filters queue state in memory only; the link to `/reception/students/new` does NOT pass `studentId`, `patientNumber`, or names in query parameters.
  - No `console.log` of student names, IDs, or visit reasons.
- **AuditLog Contract (`src/lib/audit.ts`):**
  - Add `VISIT_REMOVED: "VISIT_REMOVED"` to `AuditAction`.
  - `removeWaitingVisit` writes `{ userId: actorId, action: AuditAction.VISIT_REMOVED, resourceType: "Visit", resourceId: visitId }` inside `prisma.$transaction`.

---

## 4. UI & Viewport Plan (`docs/ui-design.md`)
- **Primitives from `src/components/ui/`:**
  - `AppShell` (header + role nav)
  - `Card` (`accentColor`: `"blue"`, `"amber"`, `"purple"`, `"emerald"`), `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`
  - `Field`, `Input`, `Button`, `Tag` (`WAITING`, `WITH_DOCTOR`, `info`), `EmptyState`, `ErrorState`
- **Layout Hierarchy:**
  1. **Welcome Hero Banner:** Pastel gradient (`from-[#E6F0FF] via-[#ECE8FF] to-[#E3EAFF]`), greeting `Welcome, {user.name}`, subtitle `Find a student or check who is waiting.`, `RECEPTIONIST` `Tag`, and current date pill.
  2. **KPI Summary Row:** `grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4` with 4 accented `Card`s (`Visits today`, `Waiting`, `With doctor`, `Completed`).
  3. **Action & Queue Workspace:** `grid grid-cols-1 gap-6 lg:grid-cols-2`:
     - **Left Card (`Find a student`):** Search `Input` (`University ID or Patient Number`, placeholder `RU1234/14 or JU-000001`) that filters the waiting queue live by student name, `studentId`, `patientNumber`, or `reason`, plus a `Clear` control and a primary link/button to `/reception/students/new` (`Register New Student`).
     - **Right Card (`Waiting queue`):** Header with queue count badge and `Refresh` `Button`. Each row renders circular initials avatar, student full name, `patientNumber`, chief complaint (`reason`), `Tag` (`WAITING` or `WITH_DOCTOR`), and—only when `status === "WAITING"`—an outlined `Remove` `Button` (`min-h-11`). When empty, renders `<EmptyState title="No patients waiting" ... />`.
- **Responsive (`375px` Mobile & Desktop):**
  - `min-h-11` on all buttons, inputs, and action links.
  - `min-w-0` and `break-words` on text containers to prevent horizontal overflow on `375px` viewports.

---

## 5. File-by-File Plan

| Layer | File Path | Purpose |
| :--- | :--- | :--- |
| Core Infra | `src/lib/audit.ts` | Add `VISIT_REMOVED` to `AuditAction`. |
| Domain Types | `src/modules/visits/visit.types.ts` | Add `RemoveVisitResult` and serialized `ReceptionQueueItem` / `ReceptionQueueSnapshot` types (or export from component). |
| Domain Service | `src/modules/visits/visit.service.ts` | Implement `removeWaitingVisit(actorId, rawVisitId)` inside `prisma.$transaction` with `VISIT_REMOVED` audit log. |
| API Route | `src/app/api/visits/[id]/route.ts` | Implement `DELETE` handler (`RECEPTIONIST` only, `Cache-Control: no-store`). |
| Client UI | `src/modules/visits/components/ReceptionDashboardClient.tsx` | Live KPI counts, student search filter + `/reception/students/new` link, waiting queue list with `Remove` action, `"No patients waiting"` empty state, and `GET /api/visits` refresh/polling/event listener. |
| App Page | `src/app/reception/page.tsx` | Thin Server Component with `<Suspense>`, `getShellAuthState()`, `RECEPTIONIST` guard, and initial `getTodayQueue("RECEPTIONIST")` load. |
| Unit Tests | `src/modules/visits/visit.test.ts` | Unit tests for `DELETE /api/visits/[id]` and `removeWaitingVisit`. |
| Integration Tests | `src/modules/visits/visit.integration.test.ts` | DB transaction tests for `removeWaitingVisit` and `VISIT_REMOVED` audit logging. |

---

## 6. Test Matrix

### Unit Tests (`src/modules/visits/visit.test.ts`)
1. `DELETE /api/visits/[id]` returns `401` when unauthenticated (`UnauthorizedError`).
2. `DELETE /api/visits/[id]` returns `403` when authenticated as `DOCTOR` or `ADMIN` (`ForbiddenError`).
3. `DELETE /api/visits/[id]` returns `400` for blank/invalid visit ID.
4. `DELETE /api/visits/[id]` returns `404` when visit does not exist.
5. `DELETE /api/visits/[id]` returns `409` when visit status is `WITH_DOCTOR` or `COMPLETED`.
6. `DELETE /api/visits/[id]` returns `200` with `{ deletedId }` and `Cache-Control: no-store` when `RECEPTIONIST` removes a `WAITING` visit.
7. `removeWaitingVisit` service unit test verifies validation and non-`WAITING` conflict guard.

### Integration Tests (`src/modules/visits/visit.integration.test.ts`)
1. `removeWaitingVisit` deletes a `WAITING` visit from PostgreSQL and atomically writes an `AuditLog` row (`action: "VISIT_REMOVED"`, `resourceType: "Visit"`, `resourceId`, `userId`).
2. `removeWaitingVisit` returns `CONFLICT` and leaves both the `Visit` row and `AuditLog` untouched when the visit is `WITH_DOCTOR` or `COMPLETED`.

---

Ready for implementation with the `implementer` skill.
