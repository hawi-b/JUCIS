# Issue #7 Implementation Plan: Doctor Dashboard & Patient History (Mobile First)

**Issue:** `#7` — `[Dev E] Doctor dashboard and patient history, mobile first`  
**Branch Target:** `feat/issue-7-doctor-dashboard-history`  
**Stage:** 1 (Plan) — Ready for `implementer` skill

---

## 1. SRS & Spec Alignment

- **Functional Requirements:**
  - **FR-09 (Doctor Dashboard & Queue):** Display today's clinic KPIs (`total`, `waiting`, `withDoctor`, `completed`) and active patients (`WAITING` FIFO queue and `WITH_DOCTOR` patients) on `/doctor`, optimized for mobile (`360px`/`375px`) with `min-h-11` (`44px`) touch targets.
  - **FR-10 (Patient Clinical History & Visit Start):** Opening a `WAITING` patient from the doctor's waiting list transitions the visit `WAITING` → `WITH_DOCTOR` (assigning `doctorId = currentUser.id` and logging `VISIT_STARTED` via `transitionVisitStatus`), and opening a patient's history page (`/doctor/patients/[studentId]`) displays demographics and prior visits (date, reason, diagnosis, prescriptions, notes, attending doctor) while logging `MEDICAL_HISTORY_VIEWED`.
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - `DOCTOR`: Full access to `/doctor`, `/doctor/patients/[studentId]`, and `GET /api/doctor/patients/[studentId]/history`.
  - `RECEPTIONIST`: **DENY (`403` on API, Access Denied UI on pages)** — zero clinical data (`MedicalRecord`, `Prescription`) may ever be queried or returned.
  - `ADMIN`: **DENY (`403` on API, Access Denied UI on pages)** — clinical history is restricted to `DOCTOR` per SRS §3.3.
  - Unauthenticated / Unprovisioned / Inactive: **DENY (`401` on API, Sign-in / Forbidden UI on pages)**.
- **Next.js 16 & Prisma 7 Compliance (`docs/framework-gotchas.md`):**
  - `cacheComponents: true`: Wrap dynamic authenticated Server Components in `<Suspense>` boundaries and invoke `getShellAuthState()` / `requireRole(["DOCTOR"])` per request so clinical data is never statically prerendered or cached.
  - API Route Handlers must return `Cache-Control: no-store`.
  - Import Prisma types/client only from `@/generated/prisma/client` and singleton `prisma` from `@/lib/db`.
  - Never place PII (`studentId` university ID, `patientNumber`, names, diagnoses) in URLs or `localStorage` — dynamic route segments use the opaque Prisma `Student.id` (cuid).

---

## 2. Data & Transaction Design

### 2.1 Zod Schemas (`src/modules/clinical/clinical.schema.ts`)
- `studentRecordIdSchema`: `z.string().trim().min(1, "Student record ID is required").max(64)` (validates the opaque `Student.id` cuid route parameter).
- `visitRecordIdSchema`: `z.string().trim().min(1, "Visit ID is required").max(64)` (validates `Visit.id` when starting a consultation).

### 2.2 Prisma Queries (`src/modules/clinical/clinical.service.ts`)
- **Explicit Projections (Verified against `prisma/schema.prisma`):**
  - `CLINICAL_STUDENT_SELECT`:
    - `id`, `studentId`, `patientNumber`, `firstName`, `lastName`, `sex`, `dateOfBirth`, `faculty`, `department`, `academicYear`, `phone`, `email`
  - `CLINICAL_VISIT_HISTORY_SELECT`:
    - `id`, `reason`, `status`, `createdAt`, `completedAt`
    - `doctor`: `{ select: { id: true, name: true } }`
    - `medicalRecord`: `{ select: { id: true, diagnosis: true, notes: true } }`
    - `prescriptions`: `{ select: { id: true, medication: true, dosage: true, frequency: true, duration: true, instructions: true }, orderBy: { id: "asc" } }`
- **Doctor Queue Query:**
  - Reuse `getTodayQueue("DOCTOR")` from `src/modules/visits/visit.service.ts` (returns `{ counts, items }` ordered FIFO by `createdAt: "asc"` for today's UTC bounds, without clinical fields).
- **Patient History Read + Audit (`getPatientHistory(rawStudentId: string)`):**
  1. Call `const doctor = await requireRole(["DOCTOR"]);` inside `getPatientHistory` so the clinical module itself enforces RBAC on every entry point.
  2. Validate `rawStudentId` with `studentRecordIdSchema`. On failure, return `{ ok: false, code: "VALIDATION_ERROR", error: "Invalid student identifier." }`.
  3. Execute inside `prisma.$transaction(async (tx) => { ... })`:
     - Query `tx.student.findUnique({ where: { id: studentId }, select: { ...CLINICAL_STUDENT_SELECT, visits: { orderBy: { createdAt: "desc" }, select: CLINICAL_VISIT_HISTORY_SELECT } } })`.
     - If `!student`, return `{ ok: false, code: "NOT_FOUND", error: "Student record was not found." }` (no audit log written for missing records).
     - Call `await recordAuditLog(tx, { userId: doctor.id, action: AuditAction.MEDICAL_HISTORY_VIEWED, resourceType: "Student", resourceId: student.id });`.
     - Return `{ ok: true, student, visits }`.
- **Visit Start Transition (`WAITING` → `WITH_DOCTOR`):**
  - Reuse `transitionVisitStatus(doctor.id, visitId, { status: "WITH_DOCTOR" })` from `src/modules/visits/visit.service.ts` (either via existing `PATCH /api/visits/[id]/status` or a thin `startVisitForDoctor(rawVisitId)` wrapper in `clinical.service.ts` that calls `requireRole(["DOCTOR"])` then delegates to `transitionVisitStatus`).
  - Atomically sets `Visit.status = "WITH_DOCTOR"`, `Visit.doctorId = doctor.id`, and records `AuditAction.VISIT_STARTED` (`resourceType: "Visit"`, `resourceId: visitId`) inside `prisma.$transaction`.
  - If the visit is already `WITH_DOCTOR` and assigned to the current doctor, the UI navigates directly to `/doctor/patients/[studentId]` without re-transitioning.

---

## 3. Security & Privacy Checklist

- [ ] `src/modules/clinical/clinical.service.ts` imports `"server-only"` and calls `requireRole(["DOCTOR"])` at the start of every exported service function (`getPatientHistory`, `startDoctorVisit`).
- [ ] `GET /api/doctor/patients/[studentId]/history` catches `UnauthorizedError` → `401` and `ForbiddenError` → `403`, with `Cache-Control: no-store`.
- [ ] `/doctor` and `/doctor/patients/[studentId]` check `getShellAuthState()` and render `ErrorState` ("Access denied") for `RECEPTIONIST` and `ADMIN` without executing any clinical Prisma queries.
- [ ] `RECEPTIONIST` and `ADMIN` queries (`src/modules/visits/visit.service.ts`) remain untouched and never `select` or `include` `medicalRecord` or `prescriptions`.
- [ ] Exact `AuditLog` actions:
  - `AuditAction.VISIT_STARTED` (`resourceType: "Visit"`, `resourceId: visit.id`) when opening a `WAITING` patient.
  - `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: student.id`) inside `prisma.$transaction` when clinical history is read.
- [ ] No PII or clinical data logged to console, placed in URLs (use `Student.id` cuid, not university `studentId` or `patientNumber`), or stored in `localStorage`.

---

## 4. UI & Viewport Plan (`docs/ui-design.md`)

- **Shared Primitives (`src/components/ui/`):**
  - `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` (with `accentColor="blue" | "amber" | "purple" | "emerald"` for KPI cards).
  - `Button` (default `min-h-11` / `44px` touch target, `variant="primary" | "secondary" | "outline"`).
  - `Tag` (`variant="WAITING" | "WITH_DOCTOR" | "COMPLETED" | "info" | "neutral"`).
  - `EmptyState`, `ErrorState`.
- **Mobile-First (`360px` / `375px`) & Desktop (`lg:`) Rules:**
  - Root containers use `min-w-0` and `break-words` on long text (`reason`, `diagnosis`, `notes`, `instructions`) so **zero horizontal scrolling** occurs at `360px`.
  - **Doctor Dashboard (`/doctor`):**
    - Welcome hero banner (`Welcome, {user.name}`, date pill, subtitle) matching `docs/ui-design.md` gradient (`#E6F0FF` → `#ECE8FF` → `#E3EAFF`).
    - KPI summary row: `grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4` (Visits today, Waiting, With doctor, Completed).
    - Filterable Queue Workspace (`DoctorQueueList` client component):
      - Segmented filter pills (`All Active`, `Waiting`, `With Doctor`) with `min-h-11` touch targets and `flex-wrap`.
      - Stacked mobile-first cards (no wide HTML tables on mobile): initials avatar, student name, `patientNumber`, faculty/department, chief complaint (`reason`), arrival time, status `Tag`, and full-width on mobile (`w-full sm:w-auto`) `min-h-11` action button:
        - `WAITING`: `"Start Consultation"` → calls `PATCH /api/visits/[id]/status` (`{ status: "WITH_DOCTOR" }`), then routes to `/doctor/patients/[studentId]`. Handles `409 Conflict` by displaying an inline alert and calling `router.refresh()`.
        - `WITH_DOCTOR` (assigned to current doctor): `"Open Patient"` → `<Link href="/doctor/patients/[studentId]">`.
        - `WITH_DOCTOR` (assigned to another doctor): shows `"With Dr. {name}"` badge and `"View History"` secondary link.
  - **Patient History Page (`/doctor/patients/[studentId]`):**
    - Back button (`← Doctor Dashboard`, `min-h-11`) at top.
    - Patient Demographics Card: Name, `patientNumber` (`Tag variant="info"`), university `studentId`, `sex`, `dateOfBirth`, `faculty`, `department`, `academicYear`, optional `phone`/`email` in a responsive `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` layout.
    - Previous Visits & Clinical History Section:
      - Ordered newest-first (`createdAt: "desc"`).
      - Each visit card displays: formatted visit date/time, status `Tag`, attending doctor (`doctor?.name ?? "Unassigned"`), chief complaint (`reason`), `MedicalRecord` (`diagnosis`, `notes` if present), and `Prescription` list (`medication`, `dosage`, `frequency`, `duration`, optional `instructions`) rendered as clean stacked sub-cards.
      - Uses `EmptyState` if the student has no visits yet.

---

## 5. File-by-File Plan

### Business Logic & Components (`src/modules/clinical/`)
1. `src/modules/clinical/clinical.schema.ts` — Zod schemas for `studentRecordIdSchema` and `visitRecordIdSchema`.
2. `src/modules/clinical/clinical.types.ts` — TypeScript interfaces and discriminated union result types (`PatientDemographics`, `ClinicalVisitHistoryItem`, `PatientHistoryResult`).
3. `src/modules/clinical/clinical.service.ts` — `"server-only"` service with `getPatientHistory(rawStudentId)` (enforcing `requireRole(["DOCTOR"])`, querying `Student` + `Visit` + `MedicalRecord` + `Prescription` + `doctor`, and logging `MEDICAL_HISTORY_VIEWED` inside `prisma.$transaction`) and `startDoctorVisit(rawVisitId)` (enforcing `requireRole(["DOCTOR"])` and delegating to `transitionVisitStatus`).
4. `src/modules/clinical/components/DoctorQueueList.tsx` — `"use client"` mobile-first waiting/active patient list with filter tabs, `min-h-11` buttons, `PATCH /api/visits/[id]/status` call on `WAITING` visit open, and `409` conflict handling.
5. `src/modules/clinical/components/PatientHistoryView.tsx` — Presentational component rendering patient demographics and clinical visit history timeline (zero horizontal overflow at `360px`).

### Thin Routes & Pages (`src/app/`)
6. `src/app/api/doctor/patients/[studentId]/history/route.ts` — `GET` handler calling `getPatientHistory(studentId)`, mapping `UnauthorizedError` → `401`, `ForbiddenError` → `403`, `VALIDATION_ERROR` → `400`, `NOT_FOUND` → `404`, `ok: true` → `200` (`Cache-Control: no-store`).
7. `src/app/doctor/page.tsx` — Server Component with `<Suspense>` skeleton, `getShellAuthState()`, `DOCTOR` role guard, `getTodayQueue("DOCTOR")`, KPI summary cards, and `<DoctorQueueList />`.
8. `src/app/doctor/patients/[studentId]/page.tsx` — Server Component with `<Suspense>` skeleton, `getShellAuthState()`, `DOCTOR` role guard, `getPatientHistory(studentId)`, and `<PatientHistoryView />`.

### Tests (`src/modules/clinical/`)
9. `src/modules/clinical/clinical.test.ts` — Unit & RBAC tests (mocking `@/lib/auth` and `@/lib/db`).
10. `src/modules/clinical/clinical.integration.test.ts` — DB-backed integration tests verifying clinical history projection, ordering, and `MEDICAL_HISTORY_VIEWED` / `VISIT_STARTED` audit logs.

---

## 6. Test Matrix

### Unit & RBAC Tests (`src/modules/clinical/clinical.test.ts`)
- **API Route `GET /api/doctor/patients/[studentId]/history`:**
  - Returns `401` when unauthenticated (`UnauthorizedError`).
  - Returns `403` when caller is `RECEPTIONIST` (`ForbiddenError`).
  - Returns `403` when caller is `ADMIN` (`ForbiddenError`).
  - Returns `400` when `studentId` param is invalid/empty.
  - Returns `404` when student does not exist.
  - Returns `200` with `student` + `visits` (`medicalRecord`, `prescriptions`, `doctor`) and `Cache-Control: no-store` when caller is `DOCTOR`.
- **Service `getPatientHistory`:**
  - Enforces `requireRole(["DOCTOR"])` directly (rejects `RECEPTIONIST` / `ADMIN` / unauthenticated even if called outside the route handler).
  - Records `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: student.id`) when student exists; does not record audit log on `404`.
- **Service `startDoctorVisit`:**
  - Enforces `requireRole(["DOCTOR"])` and delegates to `transitionVisitStatus(doctor.id, visitId, { status: "WITH_DOCTOR" })`.

### Integration Tests (`src/modules/clinical/clinical.integration.test.ts`)
- **Full History Read + Audit:**
  - Seeds a `DOCTOR` user, a `Student`, and 2 `Visit` records (one `COMPLETED` with `MedicalRecord` + `Prescription`, one `WAITING`).
  - Calls `getPatientHistory(student.id)` as `DOCTOR`.
  - Verifies visits are returned newest-first with `doctor.name`, `medicalRecord.diagnosis`, `medicalRecord.notes`, and `prescriptions[]`.
  - Verifies `AuditLog` contains `MEDICAL_HISTORY_VIEWED` with `userId: doctor.id`, `resourceType: "Student"`, `resourceId: student.id`.
- **Queue Open → `WITH_DOCTOR` + `VISIT_STARTED`:**
  - Calls `startDoctorVisit(waitingVisit.id)` as `DOCTOR`.
  - Verifies `Visit.status === "WITH_DOCTOR"`, `Visit.doctorId === doctor.id`, and `AuditLog` contains `VISIT_STARTED` for `Visit`.
