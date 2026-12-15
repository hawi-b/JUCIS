# Adversarial Review — Issue #11 / PR #32 (`feat/issue-11-visit-creation-flow`)

## Scope Reviewed
- Diff audited against `main` (`git diff main...HEAD`)
- Plan & Specs: `plans/issue-11.md`, `docs/rbac-and-security.md`, `docs/visit-workflow.md`, `docs/audit-contract.md`, `docs/ui-design.md`, `docs/framework-gotchas.md`
- Files changed/added:
  - `src/modules/visits/components/AddToWaitingQueueForm.tsx`
  - `src/modules/students/components/StudentRegistrationForm.tsx`
  - `src/app/students/[id]/page.tsx`
  - `src/app/reception/students/new/page.tsx`
  - `src/modules/visits/visit.flow.test.ts`
  - `src/modules/visits/visit.flow.integration.test.ts`
  - `plans/issue-11.md`

---

## 6 Hard Gates Audit

### 1. RBAC & Data Leaks — PASS
- `POST /api/visits` (`src/app/api/visits/route.ts`) enforces `requireRole(["RECEPTIONIST"])` before parsing or mutating. Unauthenticated users receive `401`, and `DOCTOR` / `ADMIN` / inactive users (`isActive === false`) receive `403`.
- `src/app/students/[id]/page.tsx` gates `AddToWaitingQueueForm` strictly on `user.role === "RECEPTIONIST"`. `ADMIN` sees only `StudentProfileView` (read-only demographics via `getStudentProfileById` / `SAFE_STUDENT_SELECT`), and `DOCTOR` sees `PatientHistoryView`.
- `src/app/reception/students/new/page.tsx` passes `canCreateVisit={user.role === "RECEPTIONIST"}` to `StudentRegistrationForm`, ensuring `ADMIN` does not see the post-registration queue-creation form.
- `SAFE_VISIT_QUEUE_SELECT` and `SAFE_STUDENT_SELECT` never select `medicalRecord` or `prescriptions`.

### 2. State Machine & Transactions — PASS
- `createVisit` (`src/modules/visits/visit.service.ts`) runs inside `prisma.$transaction`, verifies student existence, acquires `pg_advisory_xact_lock(hashtext('visit_open_' || studentId))`, checks for an existing `WAITING` / `WITH_DOCTOR` visit on the same UTC day, inserts the new `Visit` with `status: "WAITING"`, and records the audit log atomically.
- Duplicate open visits return `409 Conflict` with `existingVisitId`, which `AddToWaitingQueueForm` surfaces cleanly with an inline alert and link to `/reception`.

### 3. Audit Contract — PASS
- `registerStudent` records `AuditAction.STUDENT_CREATED` (`resourceType: "Student"`) inside its transaction.
- `createVisit` records `AuditAction.VISIT_CREATED` (`resourceType: "Visit"`) inside its transaction.

### 4. Next.js 16 & Performance — PASS
- `/students/[id]` and `/reception/students/new` wrap dynamic server components in `<Suspense>` and call `getShellAuthState()` so authenticated student/queue pages are never statically cached.
- `AddToWaitingQueueForm` submits via `fetch("/api/visits", { method: "POST", cache: "no-store" })`, dispatches `jucis:visit-created`, and calls `router.push("/reception")` + `router.refresh()`.
- Zero Prisma imports in `src/app/` or Client Components.

### 5. UI & Mobile UX — PASS
- Uses `@/components/ui` primitives (`Card`, `Field`, `Textarea`, `Button`, `Tag`).
- `AddToWaitingQueueForm` and `StudentRegistrationForm` use `min-w-0`, `break-words`, `w-full sm:w-auto` buttons, and `min-h-11` touch targets on buttons and action links, compatible with `375px` mobile viewports.

### 6. PII & Tests — PASS
- Zero `console.log`, `localStorage`, or PII in URLs. Navigation uses static routes (`/reception`, `/reception/students/new`) or opaque internal `Student.id` (`/students/${id}`).
- Negative 401/403 RBAC tests, 400 validation tests, 409 duplicate-visit tests, 201 creation tests, and `SAFE_VISIT_QUEUE_SELECT` clinical-field exclusion assertions are present in `src/modules/visits/visit.flow.test.ts`.
- End-to-end DB transaction tests for Scenario 1 (first-time student) and Scenario 3 (returning student + duplicate open visit guard) are present in `src/modules/visits/visit.flow.integration.test.ts`.

---

## Verification Results (Sandbox)
- `pnpm typecheck`: PASS (`next typegen && tsc --noEmit` exited 0)
- `pnpm lint`: PASS (`eslint .` exited 0)
- `pnpm test:unit`: PASS (10 test files, 112 tests passed)
- `pnpm test:integration` / `pnpm build` / `gh pr review` / `gh pr merge`: Not run in this sandboxed reviewer session (delegated to parent).

VERDICT: PASS
