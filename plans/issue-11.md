# Implementation Plan — Issue #11: `[Dev D] Visit creation flow for reception`

## 1. SRS & Spec Alignment
- **SRS Coverage:** SRS §9 (First-time and returning student reception workflows), FR-1–FR-6 (search, registration, visit creation, waiting queue).
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - Search student (`POST /api/students/search`): `RECEPTIONIST`, `DOCTOR`, `ADMIN`.
  - Register student (`/reception/students/new`, `registerStudentAction`): `RECEPTIONIST`, `ADMIN`.
  - Create `Visit` (`WAITING`) & set `reason` (`POST /api/visits`): **`RECEPTIONIST` only** (`DOCTOR` and `ADMIN` MUST receive `403 Forbidden`; unauthenticated MUST receive `401 Unauthorized`).
  - View reception dashboard & queue (`/reception`, `GET /api/visits`): `RECEPTIONIST` (full queue without clinical fields).
- **Non-Negotiable Invariants:**
  - Zero clinical data (`MedicalRecord`, `Prescription`) in any query, API response, or UI component rendered for `RECEPTIONIST` or `ADMIN`.
  - Zero PII (`studentId` university ID, `firstName`, `lastName`, `patientNumber`, `reason`) in URLs or `localStorage`. Navigation uses opaque internal `Student.id` (`/students/[id]`) or static routes (`/reception`, `/reception/students/new`).

---

## 2. Data & Transaction Design

### Existing Backend Contracts (Verified Against `prisma/schema.prisma` & `src/modules/`)
No schema or API route changes are required—the backend primitives from Issues #4, #6, #9, and #10 are already in place and atomic:
1. **Student Search (`src/modules/students/student.service.ts`):**
   - `searchStudentByIdentifier({ query })` queries `prisma.student.findFirst` using `SAFE_STUDENT_SELECT` (no `visits`, `medicalRecord`, or `prescriptions`).
   - Route: `POST /api/students/search` (`requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])`).
2. **Student Registration (`src/modules/students/student.service.ts` & `student.actions.ts`):**
   - `registerStudent(actorId, rawInput)` runs inside `prisma.$transaction`: checks duplicate `studentId`, inserts `Student` with DB-generated `patientNumber` (`JU-XXXXXX` via `patient_number_seq`), and calls `recordAuditLog(tx, { userId: actorId, action: AuditAction.STUDENT_CREATED, resourceType: "Student", resourceId: created.id })`.
   - Server Action: `registerStudentAction` (`requireRole(["RECEPTIONIST", "ADMIN"])`).
3. **Visit Creation (`src/modules/visits/visit.service.ts` & `visit.schema.ts`):**
   - Zod schema `createVisitSchema`:
     - `studentId`: `z.string().trim().min(1, "Student ID is required").max(64)` (FK to `Student.id`, not the university ID).
     - `reason`: `z.string().trim().min(2, "Reason for visit is required").max(500, "Reason must be 500 characters or fewer")`.
   - `createVisit(actorId, rawInput)` runs inside `prisma.$transaction`:
     - Verifies `Student` exists (`tx.student.findUnique`).
     - Acquires `pg_advisory_xact_lock(hashtext('visit_open_' || studentId))` to prevent concurrent duplicate open visits.
     - Checks `tx.visit.findFirst` for `status IN ('WAITING', 'WITH_DOCTOR')` on the same UTC day (`getUtcDayBounds()`).
     - Inserts `Visit` with `status: "WAITING"`, `studentId`, `reason`, selecting `SAFE_VISIT_QUEUE_SELECT` (explicitly excludes `medicalRecord` and `prescriptions`).
     - Calls `recordAuditLog(tx, { userId: actorId, action: AuditAction.VISIT_CREATED, resourceType: "Visit", resourceId: created.id })`.
   - Route: `POST /api/visits` (`requireRole(["RECEPTIONIST"])`), returning:
     - `201 Created`: `{ visit }`
     - `400 Bad Request`: `{ error, fieldErrors }`
     - `401 Unauthorized` / `403 Forbidden`
     - `404 Not Found`: `{ error }` (`STUDENT_NOT_FOUND`)
     - `409 Conflict`: `{ error, existingVisitId }` (`DUPLICATE_OPEN_VISIT`)

---

## 3. Security & Privacy Checklist
- [x] **Role Guard on Visit Creation:** `POST /api/visits` enforces `requireRole(["RECEPTIONIST"])`.
- [x] **UI Role Scoping:**
  - On `/students/[id]` (`src/app/students/[id]/page.tsx`): Render `AddToWaitingQueueForm` **only** when `user.role === "RECEPTIONIST"`. Do not render it for `ADMIN` or `DOCTOR`.
  - On `/reception/students/new` (`src/app/reception/students/new/page.tsx`): Pass `canCreateVisit={user.role === "RECEPTIONIST"}` to `StudentRegistrationForm` so `RECEPTIONIST` sees the post-registration "Add to waiting queue" step, while `ADMIN` only sees registration confirmation.
- [x] **Zero Clinical Data Leaks:**
  - `SAFE_STUDENT_SELECT` and `SAFE_VISIT_QUEUE_SELECT` never select `medicalRecord` or `prescriptions`.
  - `RECEPTIONIST` never hits `getPatientHistory` or `/doctor/*`.
- [x] **Zero PII in URLs / Storage:**
  - Search miss link goes to `/reception/students/new` (no query string).
  - Search hit navigates to `/students/${student.id}` (opaque CUID).
  - Duplicate student notice in `StudentRegistrationForm` links to `/students/${existingStudent.id}` (opaque CUID).
  - Visit creation redirects to `/reception` (no query string).
- [x] **Audit Logging:**
  - `STUDENT_CREATED` (`Student`) on first-time registration.
  - `VISIT_CREATED` (`Visit`) on adding student to waiting queue.

---

## 4. UI & Viewport Plan (`docs/ui-design.md`)
- **Primitives Used (`@/components/ui`):** `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`, `Field`, `Textarea`, `Button`, `Tag`.
- **New Shared Client Component: `AddToWaitingQueueForm` (`src/modules/visits/components/AddToWaitingQueueForm.tsx`):**
  - Displays student context (`patientNumber` `Tag` + optional name).
  - `Field` + `Textarea` (`id="visit-reason"`, `name="reason"`, required, 2–500 chars, placeholder e.g. `"Fever and sore throat"`).
  - Primary `Button` (`variant="primary"`, `min-h-11`, full-width on `375px` mobile `w-full sm:w-auto`): `"Add to waiting queue"`.
  - Client-side guard for trimmed `reason.length < 2 || reason.length > 500` before `fetch("/api/visits", { method: "POST", cache: "no-store" })`.
  - Error states:
    - `400`: maps `fieldErrors.reason` to `Field` error.
    - `409`: renders inline amber/red alert explaining the student already has an open visit in today's queue, with a link to `/reception`.
    - `401`/`403`/`404`/network error: renders `role="alert"` error banner.
  - Success behavior:
    - Dispatches `window.dispatchEvent(new CustomEvent("jucis:visit-created"))` (consumed by `ReceptionDashboardClient` to refresh live queue).
    - Calls `router.push("/reception")` and `router.refresh()`.
- **Flow 1 — Returning Student (`/reception` → `/students/[id]` → `/reception`):**
  1. Receptionist searches by University ID or Patient Number in `StudentSearchCard`.
  2. Hit → `router.push("/students/${student.id}")`.
  3. `/students/[id]` renders `StudentProfileView` + (for `RECEPTIONIST` only) `AddToWaitingQueueForm` below the profile card.
  4. Receptionist enters `reason` and clicks `"Add to waiting queue"` → `POST /api/visits` → redirects to `/reception` showing the new `WAITING` visit in the queue.
- **Flow 2 — First-Time Student (`/reception` → `/reception/students/new` → `/reception`):**
  1. Receptionist searches in `StudentSearchCard` → `EmptyState` ("Student not found") → clicks `"Register New Student"` (`/reception/students/new`).
  2. Receptionist completes `StudentRegistrationForm` → `registerStudentAction` succeeds → "Student Registered" card displays assigned `JU-XXXXXX` Patient Number.
  3. Directly inside/below the success card (when `canCreateVisit === true`), `AddToWaitingQueueForm` is rendered with `studentId={student.id}`.
  4. Receptionist enters `reason` and clicks `"Add to waiting queue"` → `POST /api/visits` → redirects to `/reception` showing the new `WAITING` visit in the queue.
  5. If `registerStudentAction` returns `status: "duplicate"` with `existingStudent`, display an `"Open Existing Student Profile"` link to `/students/${state.existingStudent.id}` so reception can queue the returning student without re-searching.
- **Mobile (`375px`) & Desktop (`lg`) Layout:**
  - Single-column stacked layout on `375px` (`min-w-0`, `w-full` buttons, `min-h-11` touch targets, `break-words` on student identifiers).
  - Clean centered `max-w-3xl` / `max-w-4xl` container on desktop with `sm:flex-row` action footers.

---

## 5. File-by-File Plan

### `src/modules/` (Business Logic & Domain UI Components)
1. **Create `src/modules/visits/components/AddToWaitingQueueForm.tsx`:**
   - `"use client"` form component handling `reason` input, validation, `POST /api/visits`, `409` duplicate-open-visit feedback, `jucis:visit-created` event dispatch, and redirect to `/reception`.
2. **Update `src/modules/students/components/StudentRegistrationForm.tsx`:**
   - Accept optional prop `canCreateVisit?: boolean` (default `false`).
   - On `state.status === "success"` when `canCreateVisit` is `true`, render `AddToWaitingQueueForm` for the newly registered `student` alongside secondary `"Register Another Student"` and `"Back to Reception"` actions.
   - On `state.status === "duplicate"` when `state.existingStudent` is present, render a link to `/students/${state.existingStudent.id}` (`"Open Student Profile"`).

### `src/app/` (Thin Server Components / Route Wrappers)
3. **Update `src/app/students/[id]/page.tsx`:**
   - When `user.role === "RECEPTIONIST"` and `getStudentProfileById(id)` succeeds, render `AddToWaitingQueueForm` below `StudentProfileView` inside a `space-y-6` container.
   - Keep `ADMIN` view read-only (no `AddToWaitingQueueForm`) and `DOCTOR` view unchanged (`PatientHistoryView`).
4. **Update `src/app/reception/students/new/page.tsx`:**
   - Pass `canCreateVisit={user.role === "RECEPTIONIST"}` to `<StudentRegistrationForm canCreateVisit={user.role === "RECEPTIONIST"} />`.

---

## 6. Test Matrix

### Unit Tests (`src/modules/visits/visit.flow.test.ts`)
- `POST /api/visits` RBAC negative cases:
  - Returns `401` when unauthenticated (`UnauthorizedError`).
  - Returns `403` when authenticated as `DOCTOR` or `ADMIN` (`ForbiddenError`).
- `POST /api/visits` validation & conflict cases:
  - Returns `400` with `fieldErrors.reason` when `reason` is empty, `< 2` chars, or `> 500` chars.
  - Returns `409` with `existingVisitId` when `createVisit` returns `DUPLICATE_OPEN_VISIT`.
  - Returns `201` with `visit` (`status: "WAITING"`) when `RECEPTIONIST` submits valid `studentId` and `reason`.
- Clinical leak check:
  - Asserts `SAFE_VISIT_QUEUE_SELECT` does not contain `medicalRecord` or `prescriptions`.

### DB-Backed Integration Tests (`src/modules/visits/visit.flow.integration.test.ts`)
- **Scenario 1 — First-time student (search miss → register → add to waiting queue):**
  - `searchStudentByIdentifier` returns `{ ok: true, found: false }`.
  - `registerStudent` creates 1 `Student` with `JU-XXXXXX` `patientNumber` and 1 `STUDENT_CREATED` `AuditLog`.
  - `createVisit` creates 1 `WAITING` `Visit` linked to `student.id` and 1 `VISIT_CREATED` `AuditLog`.
  - `getTodayQueue("RECEPTIONIST")` includes the new visit in `items` and reflects updated `counts.waiting` and `counts.total`.
- **Scenario 3 — Returning student (search hit → add to waiting queue, no duplicate student):**
  - `searchStudentByIdentifier` (by `studentId` and by `patientNumber`) returns `{ ok: true, found: true, student }`.
  - `createVisit` creates a new `WAITING` `Visit` for the existing `student.id` and records `VISIT_CREATED` `AuditLog`.
  - Assert `prisma.student.count({ where: { studentId } }) === 1` (no duplicate student row).
- **Duplicate open visit guard:**
  - Attempting a second `createVisit` for the same student while the first visit is `WAITING` returns `{ ok: false, code: "DUPLICATE_OPEN_VISIT" }` and leaves `prisma.visit.count` unchanged.

### E2E / Playwright Note (`package.json`)
- `@playwright/test` is **not** currently installed in `package.json`, and no `playwright.config.ts` exists in the repository.
- **Implementer Note:** The full Scenario 1 & Scenario 3 behavioral flows are covered by `visit.flow.integration.test.ts` and `visit.flow.test.ts` using the existing Vitest harness (`pnpm validate` + `pnpm test:integration`). If a browser-level Playwright suite is desired as part of this PR, the implementer will need to install `@playwright/test` (`pnpm add -D @playwright/test`), add `playwright.config.ts`, and add `e2e/reception-visit-flow.spec.ts` with Clerk test-session handling; otherwise, keep `package.json` clean and rely on the Vitest unit + DB integration flow suite.
