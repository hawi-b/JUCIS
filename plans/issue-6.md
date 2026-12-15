# Implementation Plan — Issue #6: Visit Model, Status Transitions, and Visit API

## 1. SRS & Spec Alignment
- **Functional Requirements:**
  - **FR-06:** Create a clinic visit (`WAITING`) for a registered student with a chief complaint (`reason`).
  - **FR-07:** View today's waiting queue (`WAITING` and `WITH_DOCTOR`) ordered by arrival time (`createdAt: "asc"`), and enforce allowed visit status transitions (`WAITING` → `WITH_DOCTOR` → `COMPLETED`).
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - `POST /api/visits` (create `WAITING` visit & set `reason`):
    - `RECEPTIONIST`: **Allow** (`201 Created`)
    - `DOCTOR`: **Deny** (`403 Forbidden`)
    - `ADMIN`: **Deny** (`403 Forbidden`)
    - Unauthenticated / unverified email: **Deny** (`401 Unauthorized`)
    - Unprovisioned or inactive (`User.isActive === false`): **Deny** (`403 Forbidden`)
  - `GET /api/visits` (view today's queue `WAITING` / `WITH_DOCTOR`):
    - `RECEPTIONIST`: **Allow** (`200 OK` — queue items with student/visit summary only, **zero** `MedicalRecord` or `Prescription` fields)
    - `DOCTOR`: **Allow** (`200 OK` — queue items with student/visit summary)
    - `ADMIN`: **Allow — counts only** (`200 OK` — aggregate counts only; **no** individual patient/visit rows)
    - Unauthenticated: **Deny** (`401 Unauthorized`)
  - `PATCH /api/visits/[id]/status`:
    - `WAITING` → `WITH_DOCTOR`: `DOCTOR` only (`200 OK`; sets `doctorId = currentUser.id`; `403` for `RECEPTIONIST` / `ADMIN`, `401` for unauthenticated)
    - `WITH_DOCTOR` → `COMPLETED`: Assigned `DOCTOR` only (`visit.doctorId === currentUser.id`; `403` if a different doctor or non-doctor)
    - Illegal transitions (e.g., `COMPLETED` → anything, `WAITING` → `COMPLETED`, `WITH_DOCTOR` → `WAITING`, or same-status transition): **Deny (`409 Conflict`)**
- **Note on Issue #14 Alignment:**
  - Per `docs/visit-workflow.md`, full consultation submission (FR-14, Issue #14) will atomically save `MedicalRecord` + `Prescription[]` alongside `WITH_DOCTOR` → `COMPLETED`. Issue #6 establishes the `Visit` state machine, `PATCH /api/visits/[id]/status` transition enforcement, ownership guard, `completedAt` timestamp, `VISIT_COMPLETED` audit log, and `409 Conflict` behavior without modifying `prisma/schema.prisma`.
- **Mandatory Specs Referenced:**
  - `docs/rbac-and-security.md` (RBAC matrix & zero clinical data leak)
  - `docs/visit-workflow.md` (allowed transitions & immutability of `COMPLETED`)
  - `docs/audit-contract.md` (`VISIT_CREATED`, `VISIT_STARTED`, `VISIT_COMPLETED` with `resourceType: "Visit"`)
  - `docs/framework-gotchas.md` (Next.js 16 dynamic per-request auth/no-store, async `params` in route handlers, Prisma 7 imports from `@/generated/prisma/client` and `@/lib/db`)

---

## 2. Data & Transaction Design

### 2.1 Prisma Model Verified (`prisma/schema.prisma`)
- `Visit`: `id` (`String @id`), `studentId` (`String`, FK to `Student.id`), `doctorId` (`String?`, FK to `User.id`), `reason` (`String`), `status` (`VisitStatus @default(WAITING)`), `createdAt` (`DateTime @default(now())`), `completedAt` (`DateTime?`).
- `VisitStatus`: `WAITING | WITH_DOCTOR | COMPLETED`.
- Existing indexes: `@@index([studentId])`, `@@index([doctorId])`, `@@index([status, createdAt])`. No schema changes required.

### 2.2 Zod Input Schemas (`src/modules/visits/visit.schema.ts`)
- `createVisitSchema`:
  - `studentId`: `z.string().trim().min(1, "Student ID is required").max(64)` (references `Student.id`, the internal CUID).
  - `reason`: `z.string().trim().min(2, "Reason for visit is required").max(500, "Reason must be 500 characters or fewer")`.
- `updateVisitStatusSchema`:
  - `status`: `z.enum(["WAITING", "WITH_DOCTOR", "COMPLETED"])`.
- `visitIdSchema`:
  - `z.string().trim().min(1, "Visit ID is required").max(64)`.

### 2.3 Pure State Machine (`src/modules/visits/visit.transitions.ts`)
- `ALLOWED_VISIT_TRANSITIONS: Record<VisitStatus, readonly VisitStatus[]>`:
  - `WAITING`: `["WITH_DOCTOR"]`
  - `WITH_DOCTOR`: `["COMPLETED"]`
  - `COMPLETED`: `[]`
- `isAllowedVisitTransition(from: VisitStatus, to: VisitStatus): boolean`
- `getTransitionErrorMessage(from: VisitStatus, to: VisitStatus): string`

### 2.4 Safe Queue Projection (`SAFE_VISIT_QUEUE_SELECT`)
All `Visit` queue queries MUST use an explicit `select` that NEVER includes `medicalRecord` or `prescriptions`:
- Visit fields: `id`, `studentId`, `doctorId`, `reason`, `status`, `createdAt`, `completedAt`
- `student`: `select: { id: true, studentId: true, patientNumber: true, firstName: true, lastName: true, sex: true, faculty: true, department: true, academicYear: true }`
- `doctor`: `select: { id: true, name: true }`

### 2.5 Transactional Operations (`src/modules/visits/visit.service.ts`)
1. **`getUtcDayBounds(referenceDate = new Date())`**:
   - Computes `[startOfDay, startOfNextDay)` in UTC for deterministic same-day filtering against PostgreSQL `DateTime` columns.
2. **`createVisit(actorId: string, rawInput: unknown)`**:
   - Validate `rawInput` with `createVisitSchema.safeParse(...)` → return `VALIDATION_ERROR` (`400`) on failure.
   - Inside `prisma.$transaction(async (tx) => ...)`:
     - Verify `student` exists (`tx.student.findUnique({ where: { id: studentId }, select: { id: true } })`) → return `STUDENT_NOT_FOUND` (`404`) if missing.
     - Acquire transaction-scoped advisory lock per student (`SELECT pg_advisory_xact_lock(hashtext('visit_open_' || ${studentId}))` via `tx.$executeRaw`) so concurrent `POST /api/visits` requests for the same student serialize cleanly without race conditions.
     - Check for existing open visit today:
       `tx.visit.findFirst({ where: { studentId, status: { in: ["WAITING", "WITH_DOCTOR"] }, createdAt: { gte: startOfDay, lt: startOfNextDay } }, select: { id: true, status: true } })`
       → if found, return `DUPLICATE_OPEN_VISIT` (`409`).
     - Create `Visit` with `status: "WAITING"`, `reason`, `studentId` using `SAFE_VISIT_QUEUE_SELECT`.
     - Call `recordAuditLog(tx, { userId: actorId, action: AuditAction.VISIT_CREATED, resourceType: "Visit", resourceId: created.id })`.
3. **`getTodayQueue(role: Role)`**:
   - Compute `[startOfDay, startOfNextDay)`.
   - Aggregate today's counts via `prisma.visit.groupBy({ by: ["status"], where: { createdAt: { gte: startOfDay, lt: startOfNextDay } }, _count: { _all: true } })`.
   - If `role === "ADMIN"`: return `{ counts }` only (no `items` array, zero patient/visit details).
   - If `role === "RECEPTIONIST" || role === "DOCTOR"`: query `prisma.visit.findMany({ where: { status: { in: ["WAITING", "WITH_DOCTOR"] }, createdAt: { gte: startOfDay, lt: startOfNextDay } }, orderBy: { createdAt: "asc" }, select: SAFE_VISIT_QUEUE_SELECT })` and return `{ counts, items }`.
4. **`transitionVisitStatus(actorId: string, visitId: string, rawInput: unknown)`**:
   - Validate `visitId` and `rawInput` with Zod → `VALIDATION_ERROR` (`400`).
   - Inside `prisma.$transaction(async (tx) => ...)`:
     - Fetch current visit (`tx.visit.findUnique({ where: { id: visitId }, select: { id: true, status: true, doctorId: true } })`) → `NOT_FOUND` (`404`) if missing.
     - Check `isAllowedVisitTransition(existing.status, targetStatus)` → if `false`, return `ILLEGAL_TRANSITION` (`409`).
     - If `existing.status === "WITH_DOCTOR"` and `existing.doctorId !== actorId` → return `FORBIDDEN` (`403`, only the assigned doctor may complete the visit).
     - Execute atomic conditional update (`tx.visit.updateMany`) matching `where: { id: visitId, status: existing.status, ...(existing.status === "WITH_DOCTOR" ? { doctorId: actorId } : {}) }`:
       - For `WAITING` → `WITH_DOCTOR`: `data: { status: "WITH_DOCTOR", doctorId: actorId }`.
       - For `WITH_DOCTOR` → `COMPLETED`: `data: { status: "COMPLETED", completedAt: new Date() }`.
       - If `updateMany.count === 0` (concurrent claim race lost), return `CONFLICT` (`409`).
     - Fetch updated visit with `SAFE_VISIT_QUEUE_SELECT`.
     - Call `recordAuditLog(tx, { userId: actorId, action: targetStatus === "WITH_DOCTOR" ? AuditAction.VISIT_STARTED : AuditAction.VISIT_COMPLETED, resourceType: "Visit", resourceId: visitId })`.

---

## 3. Security & Privacy Checklist
- [x] **RBAC Guards:**
  - `POST /api/visits` calls `requireRole(["RECEPTIONIST"])` first.
  - `GET /api/visits` calls `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` first.
  - `PATCH /api/visits/[id]/status` calls `requireRole(["DOCTOR"])` first, plus enforces `visit.doctorId === user.id` for `WITH_DOCTOR` → `COMPLETED`.
- [x] **Inactive / Unprovisioned Users:** Denied automatically by `requireRole(...)` → `getCurrentUser()`.
- [x] **Zero Clinical Data Leak:**
  - `SAFE_VISIT_QUEUE_SELECT` explicitly omits `medicalRecord` and `prescriptions`.
  - `ADMIN` receives aggregate counts only from `GET /api/visits`.
- [x] **Atomic Audit Logs:** `VISIT_CREATED`, `VISIT_STARTED`, and `VISIT_COMPLETED` are recorded inside `prisma.$transaction`.
- [x] **No Caching / No PII Logging:** Route handlers return `Cache-Control: no-store` headers and never log student names, `studentId`, `patientNumber`, or `reason`.

---

## 4. UI & Viewport Plan
- Issue #6 delivers the backend domain module and API routes (`POST /api/visits`, `GET /api/visits`, `PATCH /api/visits/[id]/status`) with no new UI pages.
- Future Reception and Doctor dashboard pages consuming these endpoints will follow `docs/ui-design.md` using `src/components/ui/` primitives (`Card`, `Tag`, `Button`, `StateMessage`) and `375px` mobile-first `min-h-11` touch targets.

---

## 5. File-by-File Plan

### Business Logic & Tests (`src/modules/visits/`)
1. `src/modules/visits/visit.schema.ts` — Zod schemas (`createVisitSchema`, `updateVisitStatusSchema`, `visitIdSchema`).
2. `src/modules/visits/visit.types.ts` — TypeScript result types (`QueueVisitItem`, `TodayVisitCounts`, `CreateVisitResult`, `GetQueueResult`, `TransitionVisitResult`).
3. `src/modules/visits/visit.transitions.ts` — Pure `ALLOWED_VISIT_TRANSITIONS` map and `isAllowedVisitTransition` helper.
4. `src/modules/visits/visit.service.ts` — `SAFE_VISIT_QUEUE_SELECT`, `getUtcDayBounds`, `createVisit`, `getTodayQueue`, `transitionVisitStatus`.
5. `src/modules/visits/visit.test.ts` — Unit tests for state transitions, Zod schemas, and route handler RBAC/status codes.
6. `src/modules/visits/visit.integration.test.ts` — DB-backed integration tests for visit creation, same-day duplicate open visit constraint (including concurrency), queue ordering (`createdAt: "asc"`), status transitions, concurrent claim race (`409`), and `AuditLog` atomicity.

### Thin API Route Handlers (`src/app/api/visits/`)
7. `src/app/api/visits/route.ts` — `GET` and `POST` handlers delegating to `visit.service.ts` with `requireRole(...)` and `Cache-Control: no-store`.
8. `src/app/api/visits/[id]/status/route.ts` — `PATCH` handler awaiting `params` (Next.js 16), calling `requireRole(["DOCTOR"])`, and delegating to `transitionVisitStatus`.

---

## 6. Test Matrix

### Unit Tests (`src/modules/visits/visit.test.ts`)
- **Transition State Machine:**
  - Allows `WAITING` → `WITH_DOCTOR` and `WITH_DOCTOR` → `COMPLETED`.
  - Rejects `WAITING` → `COMPLETED`, `WITH_DOCTOR` → `WAITING`, `COMPLETED` → `WAITING`, `COMPLETED` → `WITH_DOCTOR`, and same-status transitions.
- **Zod Validation:**
  - Rejects empty/whitespace `reason`, overly long `reason`, empty `studentId`, and invalid `status` values.
- **Route Handler RBAC & Status Codes (mocked `@/lib/auth` & `@/modules/visits/visit.service`):**
  - `POST /api/visits`: `401` unauthenticated, `403` for `DOCTOR` and `ADMIN`, `400` invalid body, `404` missing student, `409` duplicate open visit, `201` for `RECEPTIONIST`.
  - `GET /api/visits`: `401` unauthenticated, `200` with `items` (no `medicalRecord`/`prescriptions`) for `RECEPTIONIST` and `DOCTOR`, `200` with counts-only (no `items`) for `ADMIN`.
  - `PATCH /api/visits/[id]/status`: `401` unauthenticated, `403` for `RECEPTIONIST` and `ADMIN`, `403` when non-assigned doctor attempts `COMPLETED`, `404` missing visit, `409` illegal transition, `200` for valid `DOCTOR` transition.

### DB Integration Tests (`src/modules/visits/visit.integration.test.ts`)
- `createVisit` creates a `WAITING` visit and atomically writes `AuditLog` (`VISIT_CREATED`).
- Creating a second open visit (`WAITING` or `WITH_DOCTOR`) for the same student on the same day returns `DUPLICATE_OPEN_VISIT` (`409`), including under concurrent `Promise.all` calls.
- Creating a new visit for the same student on the same day succeeds once the earlier visit is `COMPLETED`.
- `getTodayQueue` returns only today's `WAITING` / `WITH_DOCTOR` visits ordered by `createdAt: "asc"`, excludes `COMPLETED` visits from `items`, and excludes `items` for `ADMIN`.
- `transitionVisitStatus` transitions `WAITING` → `WITH_DOCTOR` (sets `doctorId`, logs `VISIT_STARTED`) and `WITH_DOCTOR` → `COMPLETED` (sets `completedAt`, logs `VISIT_COMPLETED`).
- Concurrent `WAITING` → `WITH_DOCTOR` claims by two doctors allow exactly one winner (`200`) and return `409` for the second.
- Attempting `COMPLETED` → `WAITING`, `COMPLETED` → `WITH_DOCTOR`, or `WAITING` → `COMPLETED` returns `409` without mutating DB state.
- Attempting `WITH_DOCTOR` → `COMPLETED` as a different doctor returns `403` without mutating DB state.
