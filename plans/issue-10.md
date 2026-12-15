# Issue #10 Implementation Plan — Student Search and Patient Profile

## 1. SRS & Spec Alignment
- **Functional Requirements:**
  - **FR-02 (Fast Student Lookup):** Find any registered student by University ID (`Student.studentId`) or Patient Number (`Student.patientNumber`) in under 2 seconds using indexed `@unique` columns with case-insensitive exact matching.
  - **FR-05 (Role-Scoped Patient Profile):** Display student demographics (`SAFE_STUDENT_SELECT`) to authorized staff (`RECEPTIONIST`, `DOCTOR`, `ADMIN`). Restrict clinical visit history (`MedicalRecord` and `Prescription`) exclusively to `DOCTOR`, recording `AuditAction.MEDICAL_HISTORY_VIEWED` on access.
- **Allowed Roles (`docs/rbac-and-security.md`):**
  - **Student Search (`POST /api/students/search`, `searchStudentAction`):** `RECEPTIONIST`, `DOCTOR`, `ADMIN` (`401` unauthenticated; `403` unprovisioned or `isActive === false`).
  - **Patient Profile (`/students/[id]`, `GET /api/students/[id]`):**
    - `RECEPTIONIST`, `ADMIN`: Demographics only (`SAFE_STUDENT_SELECT`). Zero clinical fields.
    - `DOCTOR`: Demographics + clinical visit history (`getPatientHistory`), with atomic `MEDICAL_HISTORY_VIEWED` audit log.
  - **Not-Found Registration Handoff:** Direct link to `/reception/students/new` is shown only to `RECEPTIONIST` and `ADMIN` (doctors cannot register students), with **zero PII** in the URL.

---

## 2. Data & Transaction Design

### Zod Input Schemas (`src/modules/students/student.schema.ts`)
- `searchStudentSchema`:
  - `query`: `z.string({ message: "University ID or Patient Number is required" }).trim().min(2, "Enter at least 2 characters to search").max(64, "Search query must be at most 64 characters")`
- `studentRecordIdSchema`:
  - `z.string().trim().min(1, "Student record ID is required").max(64, "Student record ID is invalid")` (matches `src/modules/clinical/clinical.schema.ts`).

### Prisma Queries (`src/modules/students/student.service.ts`)
- **`searchStudentByIdentifier(rawInput: unknown)`**:
  - Parses input via `searchStudentSchema.safeParse(rawInput)`.
  - Executes indexed case-insensitive exact match on `Student.studentId` (`@unique`) and `Student.patientNumber` (`@unique`):
    ```ts
    const student = await prisma.student.findFirst({
      where: {
        OR: [
          { studentId: { equals: query, mode: "insensitive" } },
          { patientNumber: { equals: query, mode: "insensitive" } },
        ],
      },
      select: SAFE_STUDENT_SELECT,
    });
    ```
  - Returns `{ ok: true, found: true, student }` when matched, `{ ok: true, found: false, student: null }` when not found, or `{ ok: false, code: "VALIDATION_ERROR", error, fieldErrors }` on invalid input.
- **`getStudentProfileById(rawId: string)`**:
  - Validates `rawId` with `studentRecordIdSchema`.
  - Queries `prisma.student.findUnique({ where: { id }, select: SAFE_STUDENT_SELECT })`.
  - Used exclusively for `RECEPTIONIST` and `ADMIN` views/API responses. Never joins or selects `visits`, `medicalRecord`, or `prescriptions`.
- **Doctor Clinical Profile Delegation (`src/modules/clinical/clinical.service.ts`)**:
  - When `user.role === "DOCTOR"` accesses `/students/[id]` or `GET /api/students/[id]`, delegate to existing `getPatientHistory(id)` so clinical history (`CLINICAL_STUDENT_SELECT` + `CLINICAL_VISIT_HISTORY_SELECT`) and `AuditLog` (`AuditAction.MEDICAL_HISTORY_VIEWED`) execute atomically inside `prisma.$transaction`.

### Transaction Boundaries
- `searchStudentByIdentifier` and `getStudentProfileById` are single read-only queries using `SAFE_STUDENT_SELECT` (no transaction required).
- `DOCTOR` profile/history reads run inside `getPatientHistory`'s existing `prisma.$transaction` to guarantee atomic `AuditLog` recording.

---

## 3. Security & Privacy Checklist
- **Server-Side Authorization (`requireRole`):**
  - `POST /api/students/search`: `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` before parsing/querying; `Cache-Control: no-store`.
  - `searchStudentAction`: `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` before querying.
  - `GET /api/students/[id]`: `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])`; `Cache-Control: no-store`.
  - `/students/[id]` Server Component: `getShellAuthState()` inside `<Suspense>`, gating on `RECEPTIONIST | DOCTOR | ADMIN`.
- **Zero Clinical Data Leaks:**
  - `RECEPTIONIST` and `ADMIN` paths use `SAFE_STUDENT_SELECT` only (`id`, `studentId`, `patientNumber`, `firstName`, `lastName`, `sex`, `dateOfBirth`, `faculty`, `department`, `academicYear`, `phone`, `email`, `createdAt`, `updatedAt`).
  - `Visit`, `MedicalRecord` (`diagnosis`, `notes`), and `Prescription` (`medication`, `dosage`, `frequency`, `duration`, `instructions`) are **never** queried, serialized, or passed to client components for `RECEPTIONIST` or `ADMIN`.
- **No PII in URLs or Logs:**
  - Search uses `POST /api/students/search` (JSON body) and/or `searchStudentAction` (`FormData`) — never `GET` query parameters (`?q=...`), preventing `studentId` or `patientNumber` from appearing in URLs or access logs.
  - Profile URLs use the opaque CUID `/students/[id]` (`Student.id`), never `Student.studentId` or `Student.patientNumber`.
  - Not-found navigation to `/reception/students/new` never appends `studentId` or other PII to the URL.
  - Never log student names, `studentId`, `patientNumber`, or clinical data.
- **Audit Logging (`docs/audit-contract.md`):**
  - `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: student.id`) is recorded whenever a `DOCTOR` views `/students/[id]` or `GET /api/students/[id]` (via `getPatientHistory`).

---

## 4. UI & Viewport Plan
- **UI Primitives (`src/components/ui/`):** `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `Field`, `Input`, `Button`, `Tag`, `EmptyState`, `ErrorState`.
- **Reception Dashboard Search (`src/modules/visits/components/ReceptionDashboardClient.tsx`):**
  - Keep the 2-column workspace (`grid-cols-1 gap-6 lg:grid-cols-2`) per `docs/ui-design.md` §2.D.
  - Upgrade the **Find a student** card with a form (`University ID or Patient Number`, `Input` placeholder `RU1234/14 or JU-000001`, and primary `Search` `Button` with `min-h-11` touch target).
  - On submit, call `POST /api/students/search`:
    - **Found:** navigate to `/students/${student.id}`.
    - **Not found:** display an inline `EmptyState`/alert with a direct `Link` to `/reception/students/new` (no PII in URL).
  - Preserve live client-side filtering of the waiting queue while typing, or provide a clear reset.
- **Student Profile View (`src/modules/students/components/StudentProfileView.tsx` & `src/app/students/[id]/page.tsx`):**
  - Mobile-first (`375px` viewport): single-column stacked layout, `min-h-11` back/action buttons, `break-words` on long names/IDs/departments, responsive `grid-cols-1 gap-4 sm:grid-cols-2` for demographic fields.
  - Role-aware rendering:
    - `RECEPTIONIST` / `ADMIN`: `StudentProfileView` with demographic card only and role-appropriate back link (`/reception` or `/admin`).
    - `DOCTOR`: delegates to `PatientHistoryView` (from `src/modules/clinical/components/PatientHistoryView.tsx`) so doctors see demographics + full clinical visit history.
  - Next.js 16 `cacheComponents`: wrap `/students/[id]/page.tsx` in `<Suspense>` and read `getShellAuthState()` inside the async child component so patient data is never prerendered.

---

## 5. File-by-File Plan

| Layer | File Path | Purpose |
| :--- | :--- | :--- |
| Schema | `src/modules/students/student.schema.ts` | Add `searchStudentSchema` and `studentRecordIdSchema`. |
| Types | `src/modules/students/student.types.ts` | Add `SearchStudentResult`, `SearchStudentActionState`, `StudentProfileResult`. |
| Service | `src/modules/students/student.service.ts` | Add `searchStudentByIdentifier` and `getStudentProfileById` using `SAFE_STUDENT_SELECT`. |
| Actions | `src/modules/students/student.actions.ts` | Add `searchStudentAction` with `requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])`. |
| UI (Students) | `src/modules/students/components/StudentProfileView.tsx` | Mobile-first demographic-only profile view using `src/components/ui/` primitives. |
| UI (Reception) | `src/modules/visits/components/ReceptionDashboardClient.tsx` | Wire "Find a student" form to `POST /api/students/search`, `/students/[id]`, and `/reception/students/new`. |
| API Route | `src/app/api/students/search/route.ts` | `POST` search endpoint (`requireRole`, `Cache-Control: no-store`). |
| API Route | `src/app/api/students/[id]/route.ts` | `GET` profile endpoint (role-branched: `DOCTOR` -> `getPatientHistory`; `RECEPTIONIST`/`ADMIN` -> `getStudentProfileById`). |
| App Page | `src/app/students/[id]/page.tsx` | Thin Server Component (`<Suspense>` + `getShellAuthState()`) rendering role-scoped profile. |

---

## 6. Test Matrix

### Unit Tests (`src/modules/students/student.test.ts` & API route tests)
1. **Validation:** `searchStudentSchema` rejects empty, 1-char, and >64-char inputs; trims surrounding whitespace.
2. **`POST /api/students/search` RBAC:**
   - Unauthenticated -> `401`.
   - Inactive / unprovisioned user -> `403`.
   - `RECEPTIONIST`, `DOCTOR`, `ADMIN` -> `200` with `Cache-Control: no-store`.
   - Invalid JSON or invalid query -> `400`.
3. **`GET /api/students/[id]` RBAC & Data Leak Prevention:**
   - Unauthenticated -> `401`.
   - Inactive / unprovisioned user -> `403`.
   - `RECEPTIONIST` -> `200` with `student` only; response has **no** `visits`, `medicalRecord`, `prescriptions`, `diagnosis`, or `notes`.
   - `ADMIN` -> `200` with `student` only; response has **no** `visits`, `medicalRecord`, `prescriptions`, `diagnosis`, or `notes`.
   - `DOCTOR` -> `200` with `student` and `visits` (delegated to `getPatientHistory`).
4. **`searchStudentAction` RBAC:** Returns error state on `UnauthorizedError` / `ForbiddenError` without calling `searchStudentByIdentifier`.

### DB Integration Tests (`src/modules/students/student.integration.test.ts`)
1. `searchStudentByIdentifier` matches `studentId` case-insensitively (e.g., `ru1234/14` -> `RU1234/14`).
2. `searchStudentByIdentifier` matches `patientNumber` case-insensitively (e.g., `ju-000001` -> `JU-000001`).
3. `searchStudentByIdentifier` returns `{ ok: true, found: false, student: null }` for non-matching or partial substrings.
4. `searchStudentByIdentifier` and `getStudentProfileById` exclude `visits`, `medicalRecord`, and `prescriptions` even when the student has completed clinical records in PostgreSQL.
5. `getPatientHistory` for `DOCTOR` returns clinical history and inserts `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: student.id`) in `AuditLog`.
