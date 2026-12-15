# JUCIS Implementation Ledger

| Issue # | Title | Branch | PR # | Status | Verified Date | Key Contracts / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| — | Harness Baseline | `main` | — | Merged | 2026-12-15 | `AGENTS.md`, `docs/*`, `vitest.config.ts`, `src/lib/*` |
| #3 | Design system, app shell and role navigation | `feat/issue-3-design-system-shell` | #25 | Merged | 2026-12-15 | `src/components/ui/*`, `src/components/shell/*`, `src/modules/navigation/nav.ts`, `getShellAuthState()` |
| #4 | Student registration and Patient Number | `feat/issue-4-student-registration` | #26 | Merged | 2026-12-15 | `src/modules/students/*`, `patient_number_seq`, `STUDENT_CREATED`, `/reception/students/new` |
| #6 | Visit model, status transitions and visit API | `feat/issue-6-visit-api` | #27 | Merged | 2026-12-15 | `src/modules/visits/*`, `/api/visits`, `/api/visits/[id]/status`, FIFO queue, 409 guards |
| #7 | Doctor dashboard and patient history, mobile first | `feat/issue-7-doctor-dashboard-history` | #28 | Merged | 2026-12-15 | `src/modules/clinical/*`, `/doctor`, `/doctor/patients/[studentId]`, `MEDICAL_HISTORY_VIEWED` |
| #8 | Authentication, roles and server-side authorization | `feat/issue-8-auth-rbac` | #29 | Merged | 2026-12-15 | `src/lib/auth/*`, `src/proxy.ts`, `/api/auth/me`, `/sign-in`, 401/403 RBAC tests |
| #9 | Reception dashboard and waiting queue | `feat/issue-9-reception-dashboard` | #30 | Merged | 2026-12-15 | `/reception`, `DELETE /api/visits/[id]`, `VISIT_REMOVED`, live queue updates |
| #10 | Student search and patient profile | `feat/issue-10-student-search-profile` | #31 | Merged | 2026-12-15 | `POST /api/students/search`, `GET /api/students/[id]`, `/students/[id]`, role-scoped profile |
| #11 | Visit creation flow for reception | `feat/issue-11-visit-creation-flow` | #32 | Merged | 2026-12-15 | `AddToWaitingQueueForm`, first-time & returning flows, Scenario 1 & 3 tests |
| #12 | Audit logging and admin user management | `feat/issue-12-admin-audit` | #33 | Merged | 2026-12-15 | `src/modules/admin/*`, `/admin`, `/api/admin/*`, `USER_*` & `AuditLog` viewer |