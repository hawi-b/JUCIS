# Adversarial Security & Quality Review — Issue #10 (PR #31)

**Branch:** `feat/issue-10-student-search-profile`  
**Plan:** `plans/issue-10.md`  
**Reviewer:** JUCIS Adversarial Security & Quality Reviewer

---

## 1. Gate-by-Gate Audit

### Gate 1 — RBAC & Data Leaks: PASS
- **`POST /api/students/search`** ([src/app/api/students/search/route.ts](file:///C:/Users/Family/Desktop/JIT/JUCIS/JUCIS/src/app/api/students/search/route.ts#L13-L48)): Calls `await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` before reading the request body or querying Prisma. Returns `401` on `UnauthorizedError` and `403` on `ForbiddenError` (including `isActive === false` / unprovisioned staff). Delegates to `searchStudentByIdentifier`, which projects `SAFE_STUDENT_SELECT` only.
- **`GET /api/students/[id]`** ([src/app/api/students/[id]/route.ts](file:///C:/Users/Family/Desktop/JIT/JUCIS/JUCIS/src/app/api/students/[id]/route.ts#L14-L64)): Calls `await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` first. Branches strictly on `user.role === "DOCTOR"`:
  - `DOCTOR`: delegates to `getPatientHistory(id)` (`src/modules/clinical/clinical.service.ts`), which re-enforces `requireRole(["DOCTOR"])` and returns `student` + `visits` (`MedicalRecord`, `Prescription`).
  - `RECEPTIONIST` / `ADMIN`: delegates to `getStudentProfileById(id)`, which queries `SAFE_STUDENT_SELECT` only and never selects or includes `visits`, `medicalRecord`, or `prescriptions`.
- **`searchStudentAction`** ([src/modules/students/student.actions.ts](file:///C:/Users/Family/Desktop/JIT/JUCIS/JUCIS/src/modules/students/student.actions.ts#L102-L157)): Calls `await requireRole(["RECEPTIONIST", "DOCTOR", "ADMIN"])` before calling `searchStudentByIdentifier`.
- **`/students/[id]` Page** ([src/app/students/[id]/page.tsx](file:///C:/Users/Family/Desktop/JIT/JUCIS/JUCIS/src/app/students/[id]/page.tsx#L23-L135)): Gates on `getShellAuthState()`, rendering `PatientHistoryView` only for `DOCTOR` and demographic-only `StudentProfileView` for `RECEPTIONIST` and `ADMIN`.

### Gate 2 — State Machine & Transactions: PASS
- Issue #10 adds read-only search and profile views (no visit state transitions).
- `DOCTOR` profile/history reads delegate to `getPatientHistory(id)` ([src/modules/clinical/clinical.service.ts](file:///C:/Users/Family/Desktop/JIT/JUCIS/JUCIS/src/modules/clinical/clinical.service.ts#L84-L117)), which executes the `Student` + `visits` query and `AuditLog` write inside a single `prisma.$transaction`.

### Gate 3 — Audit Contract: PASS
- `AuditAction.MEDICAL_HISTORY_VIEWED` (`resourceType: "Student"`, `resourceId: record.id`) is atomically recorded whenever a `DOCTOR` views `/students/[id]` or `GET /api/students/[id]` via `getPatientHistory`.

### Gate 4 — Next.js 16 & Performance: PASS
- `/students/[id]/page.tsx` wraps `StudentProfileContent` in `<Suspense fallback={<StudentProfileSkeleton />}>` and reads dynamic auth (`getShellAuthState()`) inside the async child so patient data is never statically prerendered under `cacheComponents: true`.
- Both API routes return `Cache-Control: no-store` on all responses (`200`, `400`, `401`, `403`, `404`), and `StudentSearchCard.tsx` fetches with `cache: "no-store"`.
- No N+1 queries: search uses a single `prisma.student.findFirst` on `@unique` indexed `studentId` and `patientNumber`; demographic profile uses a single `prisma.student.findUnique` on `id`.
- Zero Prisma imports in `src/app/` or Client Components.

### Gate 5 — UI & Mobile UX: PASS
- `StudentSearchCard.tsx` and `StudentProfileView.tsx` use `src/components/ui/` primitives (`Card`, `Field`, `Input`, `Button`, `Tag`, `EmptyState`, `ErrorState`).
- Mobile-first (`375px` viewport): `min-w-0`, responsive `flex-col sm:flex-row` and `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`, `break-words` on long identifiers/names/departments, and `min-h-11` touch targets on buttons and links.
- "Register New Student" CTA in `StudentSearchCard.tsx` is only enabled when `canRegisterNewStudent` is passed (`ReceptionDashboardClient.tsx`).

### Gate 6 — PII & Tests: PASS
- Zero `console.log`/`error`/`warn` or `localStorage` usage in `src/`.
- Search uses `POST /api/students/search` with a JSON body (no PII in URL query strings); profile URLs use opaque `Student.id` (`/students/[id]`); not-found link to `/reception/students/new` carries zero PII.
- Negative `401`/`403` RBAC tests and clinical-field exclusion assertions are present in:
  - `src/app/api/students/search/route.test.ts`
  - `src/app/api/students/[id]/route.test.ts`
  - `src/modules/students/student.test.ts`
- **Verification Results (sandbox):**
  - `pnpm typecheck`: **PASS** (`next typegen && tsc --noEmit`)
  - `pnpm lint`: **PASS** (`eslint .`)
  - `pnpm test:unit`: **PASS** (`9` test files, `102` tests passed)
  - Note: `pnpm test:integration` and `pnpm build` were not run in this sandboxed review pass.

---

VERDICT: PASS
