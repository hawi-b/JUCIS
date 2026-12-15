# Issue #13 Implementation Plan — Doctor Consultation Interface (Mobile First)

## 1. SRS & Spec Alignment

- **GitHub Issue:** `#13` — `[Dev B] Doctor consultation interface, mobile first`
- **Functional Requirements Covered:**
  - **FR-11:** Record diagnosis and clinical notes as free text (`MedicalRecord.diagnosis`, `MedicalRecord.notes`).
  - **FR-12:** Add and remove 0..N prescription rows (`Prescription.medication`, `dosage`, `frequency`, `duration`, `instructions`).
  - **FR-13:** View patient demographics and previous clinical visits alongside or above the consultation form on one screen with minimal steps.
  - **Unsaved-changes protection:** `beforeunload` browser prompt + in-app navigation guard when the consultation form has unsaved edits.
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - `DOCTOR` **only** (401 Unauthenticated, 403 Forbidden for `RECEPTIONIST`, `ADMIN`, or inactive/unprovisioned staff).
  - For active `WITH_DOCTOR` visits, **only the assigned doctor** (`Visit.doctorId === currentUser.id`) may open and conduct the consultation.
- **Scope Boundary with Issue #14:**
  - Issue #13 delivers the consultation route (`/doctor/visits/[visitId]`), server-side consultation context loader (`getConsultationContext`), Zod input validation (`consultationInputSchema`, `prescriptionInputSchema`), mobile-first `ConsultationForm` + prescription row builder, `PreviousVisitsPanel`, `useUnsavedChangesGuard`, and `DoctorQueueList` navigation updates.
  - Issue #14 (`[Dev C] Complete visit and medical record transaction`) will implement the backend completion endpoint (`POST /api/visits/[id]/complete`) that atomically saves `MedicalRecord` + `Prescription[]` + `Visit.status = COMPLETED` + `AuditLog(VISIT_COMPLETED)`. `ConsultationForm` will target `POST /api/visits/[visitId]/complete` by default and also accept an optional `onSubmitConsultation` prop so it is cleanly decoupled and testable immediately.

---

## 2. Data & Transaction Design

### 2.1 Zod Schemas (`src/modules/clinical/clinical.schema.ts`)

Add client-and-server-safe Zod schemas (no `server-only` import):

```ts
export const prescriptionInputSchema = z.object({
  medication: z
    .string()
    .trim()
    .min(1, "Medication name is required")
    .max(200, "Medication name must be at most 200 characters"),
  dosage: z
    .string()
    .trim()
    .min(1, "Dosage is required")
    .max(100, "Dosage must be at most 100 characters"),
  frequency: z
    .string()
    .trim()
    .min(1, "Frequency is required")
    .max(100, "Frequency must be at most 100 characters"),
  duration: z
    .string()
    .trim()
    .min(1, "Duration is required")
    .max(100, "Duration must be at most 100 characters"),
  instructions: z
    .string()
    .trim()
    .max(500, "Instructions must be at most 500 characters")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export const consultationInputSchema = z.object({
  diagnosis: z
    .string()
    .trim()
    .min(1, "Diagnosis is required")
    .max(5000, "Diagnosis must be at most 5000 characters"),
  notes: z
    .string()
    .trim()
    .max(5000, "Clinical notes must be at most 5000 characters")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  prescriptions: z
    .array(prescriptionInputSchema)
    .max(20, "Maximum 20 prescriptions per consultation")
    .default([]),
});
```

### 2.2 Types (`src/modules/clinical/clinical.types.ts`)

Add typed consultation structures aligned with `prisma/schema.prisma`:

- `ActiveConsultationVisit`:
  - `id: string`
  - `studentId: string`
  - `doctorId: string`
  - `reason: string`
  - `status: "WITH_DOCTOR"`
  - `createdAt: Date`
- `ConsultationContextResult`:
  - `{ ok: true; visit: ActiveConsultationVisit; student: PatientDemographics; previousVisits: ClinicalVisitHistoryItem[] }`
  - `{ ok: false; code: "VALIDATION_ERROR" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "ALREADY_COMPLETED"; error: string; studentId?: string }`
- `ConsultationSubmitResult`:
  - `{ ok: true }`
  - `{ ok: false; error: string; fieldErrors?: Record<string, string> }`

### 2.3 Service & Transaction Boundary (`src/modules/clinical/clinical.service.ts`)

Add `getConsultationContext(rawVisitId: string): Promise<ConsultationContextResult>`:

1. Call `const doctor = await requireRole(["DOCTOR"]);` as the first operation.
2. Validate `rawVisitId` with `visitRecordIdSchema`. On failure, return `VALIDATION_ERROR`.
3. Execute inside `prisma.$transaction(async (tx) => { ... })`:
   - Fetch visit metadata: `tx.visit.findUnique({ where: { id: visitId }, select: { id: true, studentId: true, doctorId: true, reason: true, status: true, createdAt: true } })`.
   - If `!visit` → return `{ ok: false, code: "NOT_FOUND", error: "Visit was not found." }`.
   - If `visit.status === "COMPLETED"` → return `{ ok: false, code: "ALREADY_COMPLETED", error: "This visit has already been completed.", studentId: visit.studentId }`.
   - If `visit.status === "WAITING"`:
     - Atomically claim the visit using `tx.visit.updateMany({ where: { id: visitId, status: "WAITING" }, data: { status: "WITH_DOCTOR", doctorId: doctor.id } })`.
     - If `count === 0` → return `{ ok: false, code: "CONFLICT", error: "This visit was claimed or updated concurrently. Please refresh the queue." }`.
     - Record `AuditAction.VISIT_STARTED` (`resourceType: "Visit"`, `resourceId: visitId`, `userId: doctor.id`) via `recordAuditLog(tx, ...)`.
   - Else if `visit.status === "WITH_DOCTOR"` and `visit.doctorId !== doctor.id`:
     - Return `{ ok: false, code: "FORBIDDEN", error: "This visit is currently assigned to another doctor." }`.
   - Fetch student demographics + previous visits (excluding the current `visitId`, newest first):
     - `tx.student.findUniqueOrThrow({ where: { id: visit.studentId }, select: { ...CLINICAL_STUDENT_SELECT, visits: { where: { id: { not: visit.id } }, orderBy: { createdAt: "desc" }, select: CLINICAL_VISIT_HISTORY_SELECT } } })`.
   - Record `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: studentRecord.id`, `userId: doctor.id`) via `recordAuditLog(tx, ...)` inside the same transaction.
   - Return `{ ok: true, visit: { id: visit.id, studentId: visit.studentId, doctorId: doctor.id, reason: visit.reason, status: "WITH_DOCTOR", createdAt: visit.createdAt }, student, previousVisits }`.

---

## 3. Security & Privacy Checklist

- [x] **Authentication & Role Enforcement:**
  - `/doctor/visits/[visitId]` calls `getShellAuthState()` and verifies `user.role === "DOCTOR"` before calling `getConsultationContext(visitId)`.
  - `getConsultationContext(visitId)` independently calls `requireRole(["DOCTOR"])` as its first line.
- [x] **Ownership Check:**
  - `WITH_DOCTOR` visits where `visit.doctorId !== doctor.id` are rejected with `FORBIDDEN`.
- [x] **Zero Clinical Data Leaks:**
  - `RECEPTIONIST` and `ADMIN` are denied access to `/doctor/visits/[visitId]` and never receive `MedicalRecord` or `Prescription` fields.
  - No PII or clinical data (`diagnosis`, `notes`, `prescriptions`, `studentId`, `patientNumber`) is logged to console, placed in URL query strings, or stored in `localStorage`.
- [x] **No Caching of Clinical Data (`docs/framework-gotchas.md`):**
  - `/doctor/visits/[visitId]` wraps dynamic content in `<Suspense>` and reads `getShellAuthState()` / `requireRole(["DOCTOR"])` per request.
- [x] **Audit Logging (`docs/audit-contract.md`):**
  - `VISIT_STARTED` (`resourceType: "Visit"`) logged when `getConsultationContext` transitions a `WAITING` visit to `WITH_DOCTOR`.
  - `MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`) logged whenever a doctor loads the patient's previous visits in `getConsultationContext`.
  - `VISIT_COMPLETED` (`resourceType: "Visit"`) will be logged by Issue #14's completion transaction.

---

## 4. UI & Viewport Plan (`docs/ui-design.md` & Mobile-First `360px`)

### 4.1 Primitives Reused (`src/components/ui/`)
- `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`
- `Field`, `Input`, `Textarea`
- `Button`
- `Tag`
- `EmptyState`, `ErrorState`
- `AppShell` (`src/components/shell/AppShell`)

### 4.2 Mobile (`360px`–`1023px`) vs. Desktop (`>= 1024px`) Layout
- **Viewport Safety (`360px`):**
  - Root wrappers use `min-w-0` and `break-words` to guarantee zero horizontal overflow.
  - All interactive controls (buttons, links, inputs, textareas, collapse toggle) use `min-h-11` (`44px`) or `min-h-12` (`48px`).
  - No horizontal tables; prescription rows stack vertically on mobile.
- **Page Hierarchy (`/doctor/visits/[visitId]`):**
  1. **Top Action Bar:** `Back to Doctor Dashboard` link (`min-h-11`) + optional `Full Patient History` link to `/doctor/patients/[studentId]` (`min-h-11`).
  2. **Patient & Chief Complaint Header (`Card accentColor="blue"`):**
     - Student full name, `patientNumber` (`Tag variant="info"`), `sex` (`Tag variant="neutral"`), `WITH_DOCTOR` (`Tag variant="WITH_DOCTOR"`).
     - Compact demographics line (University ID, Faculty, Department, Year).
     - Highlighted **Chief Complaint** (`visit.reason`) + arrival time.
  3. **Two-Column Desktop / Stacked Mobile Workspace (`grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start`):**
     - **Previous Visits Panel (`PreviousVisitsPanel.tsx`, `lg:col-span-5`):**
       - Placed **above** the form on mobile (`order-1 lg:order-2`) with a `min-h-11` collapsible toggle header (`aria-expanded`) showing visit count badge and latest visit summary so the doctor can inspect history with 1 tap or jump straight into diagnosis with minimal scrolling. On `lg:` desktop, stays expanded beside the form.
       - Renders prior visits (diagnosis, clinical notes, prescriptions, doctor, date) using the same semantic card styling as `PatientHistoryView.tsx`.
     - **Consultation Form (`ConsultationForm.tsx`, `lg:col-span-7`, `order-2 lg:order-1`):**
       - Wrapped in `Card accentColor="purple"` (matching `With Doctor` semantic accent).
       - **Diagnosis** (`Field required` + `Textarea`, `min-h-24`, inline validation error).
       - **Clinical Notes** (`Field` + `Textarea`, optional, `min-h-24`).
       - **Prescriptions Section:**
         - Header with count badge + `+ Add Prescription` `Button` (`variant="secondary"`, `min-h-11`).
         - Each prescription row is a bordered sub-card (`rounded-xl border p-3.5 space-y-3`) with:
           - Header (`Prescription #N`) + `Remove` `Button` (`variant="outline"`, `min-h-11`, `aria-label="Remove prescription N"`).
           - `grid grid-cols-1 gap-3 sm:grid-cols-2`:
             - `Medication` (`Input`, required)
             - `Dosage` (`Input`, required, e.g. `500mg`)
             - `Frequency` (`Input`, required, e.g. `Every 8 hours`)
             - `Duration` (`Input`, required, e.g. `7 days`)
             - `Instructions` (`Input`, optional, `sm:col-span-2`)
       - **Form Footer:**
         - Dirty-state indicator text ("Unsaved changes" when `isDirty`).
         - `Complete Consultation` `Button` (`type="submit"`, `variant="primary"`, `size="lg"`, `className="w-full sm:w-auto"`).
         - Accessible `role="alert"` banner for submission or validation errors; preserves all entered data on failure.

### 4.3 Unsaved-Changes Guard (`useUnsavedChangesGuard.ts`)
- Tracks `isDirty` (true if `diagnosis.trim()`, `notes.trim()`, or `prescriptions.length > 0` when not yet submitted).
- Registers `window.addEventListener("beforeunload", ...)` when `isDirty && !isSubmitting`.
- Intercepts capture-phase `document` `click` events on internal `<a>` links (e.g., `AppShell` nav tabs, Back link) and `popstate` events, prompting `window.confirm("You have unsaved consultation changes. Leave without saving?")` before allowing navigation.
- Exposes `allowNextNavigation()` to bypass the guard immediately after a successful submit before `router.push("/doctor")`.

---

## 5. File-by-File Plan

### Business Logic & Components (`src/modules/clinical/`)
1. `src/modules/clinical/clinical.schema.ts`
   - Add `prescriptionInputSchema`, `consultationInputSchema`, and inferred `PrescriptionInput` / `ConsultationInput` types.
2. `src/modules/clinical/clinical.types.ts`
   - Add `ActiveConsultationVisit`, `ConsultationContextResult`, and `ConsultationSubmitResult`.
3. `src/modules/clinical/clinical.service.ts`
   - Add `getConsultationContext(rawVisitId: string)` enforcing `DOCTOR` role, `WAITING` → `WITH_DOCTOR` atomic transition (`VISIT_STARTED`), `doctorId` ownership check, and `MEDICAL_HISTORY_VIEWED` audit log.
4. `src/modules/clinical/components/useUnsavedChangesGuard.ts` *(new)*
   - Client hook implementing `beforeunload`, internal `<a>` click capture, and `popstate` navigation guard.
5. `src/modules/clinical/components/PreviousVisitsPanel.tsx` *(new)*
   - Client/presentational panel displaying serialized previous visits with mobile-friendly collapsible toggle (`min-h-11`) and `lg:` side-by-side layout.
6. `src/modules/clinical/components/ConsultationForm.tsx` *(new)*
   - Client form for Diagnosis, Clinical Notes, dynamic Prescription row builder (add/remove), Zod client validation, `useUnsavedChangesGuard`, and `POST /api/visits/[visitId]/complete` submission (with optional `onSubmitConsultation` prop for Issue #14/testing).
7. `src/modules/clinical/components/DoctorQueueList.tsx`
   - Update `handleStartConsultation` redirect from `/doctor/patients/${item.student.id}` to `/doctor/visits/${item.id}`.
   - Update `isMine` ("Open Consultation") link from `/doctor/patients/${item.student.id}` to `/doctor/visits/${item.id}`.

### Thin Routes (`src/app/`)
8. `src/app/doctor/visits/[visitId]/page.tsx` *(new)*
   - Dynamic `<Suspense>` Server Component checking `getShellAuthState()`, enforcing `user.role === "DOCTOR"`, calling `getConsultationContext(visitId)`, handling `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, and `ALREADY_COMPLETED` states cleanly, and rendering `PreviousVisitsPanel` + `ConsultationForm` inside `AppShell`.

---

## 6. Test Matrix

### 6.1 Unit & Component Tests (`src/modules/clinical/clinical.test.ts` & `ConsultationForm.test.tsx`)
- **Schema Validation (`clinical.schema.test.ts` or in `clinical.test.ts`):**
  - Rejects empty/whitespace `diagnosis`.
  - Accepts `diagnosis` with optional `notes` and `0` prescriptions.
  - Rejects prescription row missing `medication`, `dosage`, `frequency`, or `duration`.
  - Trims fields and normalizes empty `notes` / `instructions` to `undefined`.
- **RBAC & Service Guards (`clinical.test.ts`):**
  - `getConsultationContext`: throws `UnauthorizedError` (401) when unauthenticated.
  - `getConsultationContext`: throws `ForbiddenError` (403) for `RECEPTIONIST` and `ADMIN`.
  - `getConsultationContext`: returns `VALIDATION_ERROR` for invalid `visitId`.
  - `getConsultationContext`: returns `FORBIDDEN` when `WITH_DOCTOR` visit belongs to a different doctor.
  - `getConsultationContext`: returns `ALREADY_COMPLETED` with `studentId` when visit is `COMPLETED`.
  - `getConsultationContext`: transitions `WAITING` → `WITH_DOCTOR` and logs both `VISIT_STARTED` and `MEDICAL_HISTORY_VIEWED`.
- **UI & Unsaved Changes (`ConsultationForm.test.tsx`, if jsdom/testing-library is configured, or hook/schema unit tests):**
  - Adding and removing prescription rows updates form state cleanly.
  - Submitting with empty diagnosis displays inline validation error without calling submit handler.
  - `useUnsavedChangesGuard` attaches `beforeunload` when `isDirty` is true and detaches when clean.

### 6.2 DB Integration Tests (`src/modules/clinical/clinical.integration.test.ts`)
- `getConsultationContext` on a `WAITING` visit atomically transitions it to `WITH_DOCTOR` with `doctorId = doctor.id`, excludes the active visit from `previousVisits`, and writes both `VISIT_STARTED` and `MEDICAL_HISTORY_VIEWED` rows to `AuditLog`.
- `getConsultationContext` on a `WITH_DOCTOR` visit owned by another doctor returns `FORBIDDEN` without leaking clinical history or writing `MEDICAL_HISTORY_VIEWED`.
- `getConsultationContext` on a `COMPLETED` visit returns `ALREADY_COMPLETED` with `studentId`.

---

**Ready for Implementation:** This plan is complete and verified against `prisma/schema.prisma` and all `docs/` specifications. Issue `#13` is ready for the `implementer` skill.
