# Implementation Plan — Issue #4: Student Registration and Patient Number

## 1. SRS & Spec Alignment
- **Functional Requirements:**
  - **FR-03:** Register a first-time student with university student ID, full name, sex, date of birth, faculty, department, academic year, and optional phone/email.
  - **FR-04:** Automatically generate a unique Clinic Patient Number (`JU-000001` format) backed by PostgreSQL sequence `patient_number_seq`.
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - `RECEPTIONIST`: **Allow**
  - `ADMIN`: **Allow**
  - `DOCTOR`: **Deny (403 `ForbiddenError`)**
  - Unauthenticated / unverified email: **Deny (401 `UnauthorizedError`)**
  - Unprovisioned or inactive (`User.isActive === false`): **Deny (403 `ForbiddenError`)**
- **Mandatory Specs Referenced:**
  - `docs/rbac-and-security.md` (RBAC matrix & zero clinical data leak)
  - `docs/visit-workflow.md` (atomic `prisma.$transaction` for student registration)
  - `docs/audit-contract.md` (`AuditAction.STUDENT_CREATED` with `resourceType: "Student"`)
  - `docs/ui-design.md` (card elevation, gradients, `min-h-11` touch targets, `src/components/ui/` primitives)
  - `docs/framework-gotchas.md` (Next.js 16 `<Suspense>` + `requireRole(...)` per-request dynamic rendering; Prisma 7 imports from `@/generated/prisma/client` and `@/lib/db`)

---

## 2. Data & Transaction Design

### 2.1 Zod Input Schema (`src/modules/students/student.schema.ts`)
Verified against `prisma/schema.prisma` (`model Student` & `enum Sex`):
- `studentId`: `string` — trimmed, required, min 2, max 64 chars (e.g. `RU1234/14`).
- `firstName`: `string` — trimmed, required, min 1, max 100 chars.
- `lastName`: `string` — trimmed, required, min 1, max 100 chars.
- `sex`: `z.enum(["MALE", "FEMALE"])` (matches Prisma `Sex` enum).
- `dateOfBirth`: `string` (`YYYY-MM-DD`) or `Date` — validated as a real calendar date, not in the future, and converted to a UTC midnight `Date` for `@db.Date`.
- `faculty`: `string` — trimmed, required, min 2, max 120 chars.
- `department`: `string` — trimmed, required, min 2, max 120 chars.
- `academicYear`: `z.coerce.number().int().min(1).max(8)` (maps to `Student.academicYear Int`).
- `phone`: optional `string` — trimmed; empty string `""` normalized to `null`; when present, max 30 chars and basic phone character validation.
- `email`: optional `string` — trimmed; empty string `""` normalized to `null`; when present, validated with `.email()`.

### 2.2 Safe Student Projection (`SAFE_STUDENT_SELECT`)
All queries in `src/modules/students/` MUST use an explicit `select` object containing only demographic fields:
`id`, `studentId`, `patientNumber`, `firstName`, `lastName`, `sex`, `dateOfBirth`, `faculty`, `department`, `academicYear`, `phone`, `email`, `createdAt`, `updatedAt`.
Never `include` or `select` `visits`, `medicalRecord`, or `prescriptions`.

### 2.3 Transactional Registration Service (`src/modules/students/student.service.ts`)
Function: `registerStudent(actorId: string, rawInput: unknown)`
1. **Validate:** Parse `rawInput` with `registerStudentSchema.safeParse(...)`. On failure, return structured field errors (`VALIDATION_ERROR`) without touching the DB.
2. **Pre-check Duplicate (Fast Path):** Query `prisma.student.findUnique({ where: { studentId: parsed.studentId }, select: SAFE_STUDENT_SELECT })`. If found, return `{ ok: false, code: "DUPLICATE_STUDENT_ID", error: "A student with this University ID is already registered.", existingStudent }` without consuming `patient_number_seq`.
3. **Atomic Transaction (`prisma.$transaction`):**
   - `tx.student.create({ data: { studentId, firstName, lastName, sex, dateOfBirth, faculty, department, academicYear, phone, email }, select: SAFE_STUDENT_SELECT })`
     - `patientNumber` is omitted so PostgreSQL atomically assigns `('JU-' || lpad(nextval('patient_number_seq')::text, 6, '0'))`. Two simultaneous registrations can never share a `patientNumber`.
   - `recordAuditLog(tx, { userId: actorId, action: AuditAction.STUDENT_CREATED, resourceType: "Student", resourceId: student.id })`
4. **Concurrent Duplicate Fallback (`P2002`):**
   - If two concurrent requests pass the pre-check simultaneously for the same `studentId`, PostgreSQL raises unique constraint violation `P2002` on `Student.studentId` and rolls back the transaction.
   - Catch `Prisma.PrismaClientKnownRequestError` with `code === "P2002"`, fetch the committed `existingStudent` via `prisma.student.findUnique({ where: { studentId }, select: SAFE_STUDENT_SELECT })`, and return `{ ok: false, code: "DUPLICATE_STUDENT_ID", error: "A student with this University ID is already registered.", existingStudent }`.

### 2.4 Server Action (`src/modules/students/student.actions.ts`)
Function: `registerStudentAction(prevState, formData: FormData)`
1. Call `const user = await requireRole(["RECEPTIONIST", "ADMIN"]);` **first** (throws `UnauthorizedError` 401 or `ForbiddenError` 403; catch and map to safe non-PII error response for client form state, or rethrow unexpected errors).
2. Extract fields from `FormData` and call `registerStudent(user.id, rawInput)`.
3. Return discriminated union state:
   - `{ status: "success", student }`
   - `{ status: "duplicate", message, existingStudent }`
   - `{ status: "validation_error", message, fieldErrors }`
   - `{ status: "error", message }` (401/403/unexpected; never leaks PII or stack traces).

---

## 3. Security & Privacy Checklist
- [x] **RBAC Guard:** `requireRole(["RECEPTIONIST", "ADMIN"])` called at the top of `registerStudentAction` and in the Server Component page `/reception/students/new`.
- [x] **Inactive/Unprovisioned Users:** Handled automatically by `getCurrentUser()` inside `requireRole(...)`.
- [x] **Zero Clinical Data Leak:** `SAFE_STUDENT_SELECT` never touches `Visit`, `MedicalRecord`, or `Prescription`.
- [x] **Server-Side Validation:** `registerStudentSchema` runs inside `registerStudent` on the server regardless of client validation.
- [x] **Atomic Audit Log:** `AuditAction.STUDENT_CREATED` (`resourceType: "Student"`, `resourceId: student.id`, `userId: user.id`) written inside the same `prisma.$transaction` as `tx.student.create`.
- [x] **No PII Logging / URLs:** Never `console.log` student names, `studentId`, `patientNumber`, `phone`, or `email`; never place student data in query strings or `localStorage`.

---

## 4. UI & Viewport Plan
- **Route:** `src/app/reception/students/new/page.tsx`
  - Wrapped in `<Suspense>` with an `AppShell` skeleton fallback (Next.js 16 `cacheComponents: true` compliance).
  - Server Component calls `getShellAuthState()` / `requireRole(["RECEPTIONIST", "ADMIN"])`:
    - Unauthenticated -> `<EmptyState>` prompting sign-in.
    - `DOCTOR` or inactive/unprovisioned -> `<ErrorState>` (403 forbidden message).
    - `RECEPTIONIST` or `ADMIN` -> `<AppShell>` + `<StudentRegistrationForm />`.
- **Shared Primitives Used (`src/components/ui/`):**
  - `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`
  - `Field`, `Input`, `Select`
  - `Button`
  - `Tag` (to display generated `JU-XXXXXX` Patient Number on success/duplicate)
  - `ErrorState` (for 403/unauthenticated page state)
- **Layout & Responsiveness:**
  - **Mobile (`375px`):** Single-column form (`grid-cols-1 gap-4`), full-width submit button (`w-full sm:w-auto`), all controls inherit `min-h-11` (`44px`) touch targets, no horizontal overflow.
  - **Desktop (`sm:` / `md:`):** Centered container inside `AppShell` (`max-w-3xl`), 2-column form grid (`sm:grid-cols-2`) for paired fields (`firstName`/`lastName`, `sex`/`dateOfBirth`, `faculty`/`department`, `academicYear`/`studentId`, `phone`/`email`).
  - **Feedback States:**
    - Inline per-field validation messages via `<Field error={...}>` and `hasError`.
    - Duplicate `studentId` alert card showing the existing student's name, `studentId`, and `patientNumber` badge so reception can verify and proceed without re-registering.
    - Success banner highlighting the newly assigned `patientNumber` (`JU-XXXXXX`) with a "Register Another Student" reset action.

---

## 5. File-by-File Plan

### Business Logic & Tests (`src/modules/students/`)
1. `src/modules/students/student.schema.ts`
   - `registerStudentSchema`, `RegisterStudentInput`, `normalizeOptionalString`.
2. `src/modules/students/student.service.ts`
   - `SAFE_STUDENT_SELECT`, `SafeStudent`, `RegisterStudentResult`, `registerStudent(actorId, rawInput)` with `prisma.$transaction`, `recordAuditLog`, and `P2002` duplicate handling.
3. `src/modules/students/student.actions.ts`
   - `"use server"` action `registerStudentAction(prevState, formData)` calling `requireRole(["RECEPTIONIST", "ADMIN"])` first.
4. `src/modules/students/components/StudentRegistrationForm.tsx`
   - `"use client"` form using `useActionState` and `src/components/ui/` primitives (`Card`, `Field`, `Input`, `Select`, `Button`, `Tag`).
5. `src/modules/students/student.test.ts`
   - Unit tests (Zod schema + RBAC/action guards with mocked auth & DB).
6. `src/modules/students/student.integration.test.ts`
   - DB-backed integration tests (`patient_number_seq` concurrency, `AuditLog` atomicity, `P2002` duplicate handling).

### Thin UI Route (`src/app/`)
7. `src/app/reception/students/new/page.tsx`
   - Thin Server Component wrapped in `<Suspense>`, enforcing `RECEPTIONIST` / `ADMIN` access via `getShellAuthState()`, rendering `AppShell` + `StudentRegistrationForm`.

---

## 6. Test Matrix

### Unit Tests (`src/modules/students/student.test.ts` — `pnpm test:unit`)
1. **Validation (positive & negative):**
   - Accepts valid student payload with optional `phone`/`email` omitted or empty string `""` (normalized to `null`).
   - Rejects missing required fields (`studentId`, `firstName`, `lastName`, `sex`, `dateOfBirth`, `faculty`, `department`, `academicYear`).
   - Rejects invalid `sex`, future `dateOfBirth`, non-integer or out-of-range `academicYear` (`0`, `9`), and malformed `email`.
2. **RBAC / Auth Enforcement on `registerStudentAction`:**
   - Unauthenticated (`UnauthorizedError`) -> denied, service/DB never called.
   - `DOCTOR` role (`ForbiddenError`) -> denied (403), service/DB never called.
   - Inactive / unprovisioned user (`ForbiddenError`) -> denied (403), service/DB never called.
   - `RECEPTIONIST` role -> allowed, delegates to `registerStudent`.
   - `ADMIN` role -> allowed, delegates to `registerStudent`.
3. **Duplicate & Error Mapping:**
   - Duplicate `studentId` returns `status: "duplicate"` with `existingStudent` and no clinical fields.

### Integration Tests (`src/modules/students/student.integration.test.ts` — `pnpm test:integration`)
1. **Atomic Creation & Sequence Format:**
   - `registerStudent` creates `Student` with `patientNumber` matching `/^JU-\d{6}$/` and an `AuditLog` row (`action: "STUDENT_CREATED"`, `resourceType: "Student"`, `resourceId: student.id`, `userId: actor.id`).
2. **Concurrent Registrations (`Promise.all`):**
   - Two simultaneous `registerStudent` calls with distinct `studentId` values both succeed and receive strictly distinct `patientNumber` values.
3. **Duplicate `studentId` Handling:**
   - Registering the same `studentId` twice returns `ok: false, code: "DUPLICATE_STUDENT_ID"` with the existing `Student` record, and does not create a second `Student` or extra `STUDENT_CREATED` audit log.
4. **Transaction Rollback:**
   - Simulated failure during `AuditLog` write rolls back `Student` creation so no orphan student row is persisted.

---

## Ready for Implementation
This plan is verified against `prisma/schema.prisma`, `docs/`, and `src/lib/` interfaces, and is ready for the **`implementer`** skill.
