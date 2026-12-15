# JUCIS — Jimma University Clinic Information System

## Verification & Local Setup
- Database connection is controlled by `.env` (`DATABASE_URL` and `DIRECT_URL`; see `.env.example`).
- Default local development uses Docker Postgres (`postgresql://jucis:jucis_dev_password@localhost:5433/jucis_dev?schema=public`), though `.env` may also point to a native local PostgreSQL instance on `localhost:5432`.
- Before running DB commands, check if PostgreSQL is already reachable on the configured `.env` port; run `pnpm db:up` only if Docker Postgres is the configured target and is not yet running.
- Apply schema & seed data: `pnpm db:migrate && pnpm db:seed`
- Full validation gate (MUST pass before finishing any issue): `pnpm validate`
- DB-backed integration tests: `pnpm test:integration`

## 3-Role Skill Routing & Execution Pipeline
Every issue MUST progress through three isolated sessions using the dedicated skills in `.agents/skills/`:

| Stage | Trigger Condition | Required Skill | Output & Handoff |
| :--- | :--- | :--- | :--- |
| **1. Plan** | Starting a new issue or when `plans/issue-N.md` does not exist yet | `.agents/skills/planner/SKILL.md` (`planner`) | Writes `plans/issue-N.md` (never modifies `src/`). |
| **2. Implement** | `plans/issue-N.md` is approved, or `reviews/issue-N.md` returned `VERDICT: FAIL` | `.agents/skills/implementer/SKILL.md` (`implementer`) | Builds on `feat/issue-N-*`, passes `pnpm validate`, opens PR via `.github/pull_request_template.md`. |
| **3. Review & Merge** | PR is open for `feat/issue-N-*` and ready for audit | `.agents/skills/reviewer/SKILL.md` (`reviewer`) | Audits diff, posts `gh pr review`, merges on `VERDICT: PASS`, updates `PROGRESS.md`. |

- **Credit-Safe Checkpointing:** At the start of any session, read `PROGRESS.md` and run `git status` / `git branch` to see which stage an issue is in and resume cleanly if a prior session ran out of credits.
- **Completion Announcement:** Whenever a PR merges in Stage 3, always end with: `✅ ISSUE #<number> COMPLETED | PR #<pr-number> OPENED, REVIEWED & MERGED`.

## Architecture & Directory Map
- `src/app/` — Next.js 16 App Router pages, layouts, and Route Handlers (thin UI/HTTP layer only).
- `src/components/ui/` — Shared Tailwind UI primitives matching `docs/ui-design.md` (mobile-first touch targets, status badges, form controls).
- `src/modules/` — Domain business logic, Zod schemas, and Prisma queries (`students/`, `visits/`, `clinical/`, `admin/`).
- `src/lib/` — Core infrastructure (`env.ts`, `db.ts`, `auth/`, `audit.ts`).
- `src/generated/prisma/` — Prisma 7 generated client (do NOT edit manually; never import in Client Components).
- `docs/` — Authoritative domain and UI specifications. Read the relevant spec before coding.
- `plans/` & `reviews/` — Stage 1 blueprints and Stage 3 audit reports per issue.
- `PROGRESS.md` — Living ledger of completed issues, PR numbers, and merged branches.

## Mandatory Specs (Read Before Implementing)
- RBAC & Data Visibility Matrix: `docs/rbac-and-security.md`
- Visit State Machine & Transactions: `docs/visit-workflow.md`
- Clerk ↔ Prisma User Auth Mapping: `docs/auth-mapping.md`
- Audit Logging Contract: `docs/audit-contract.md`
- UI & Design System Spec: `docs/ui-design.md`
- Next.js 16 & Prisma 7 Gotchas: `docs/framework-gotchas.md`

## Non-Negotiable Invariants
1. **No business logic or Prisma calls in `src/app/`** — delegate to `src/modules/*`.
2. **Every server action / route handler** must call `requireRole(...)` first and validate inputs with Zod.
3. **Zero clinical data leaks** — queries and UI views for `RECEPTIONIST` or `ADMIN` must never include `MedicalRecord` or `Prescription` fields.
4. **Atomic transactions & audit logs** — multi-table writes (student registration, visit completion) and their `AuditLog` entries must run inside `prisma.$transaction`.
5. **Never log PII or clinical data** (names, `studentId`, `patientNumber`, diagnoses, prescriptions, notes) or place them in URLs/`localStorage`.
6. **Follow `docs/ui-design.md` strictly** — reuse `src/components/ui/` primitives, keep doctor screens mobile-first (`375px` viewport, `min-h-11` touch targets), and keep reception/admin layouts clean and responsive.
7. **Every feature requires tests** (`*.test.ts` for RBAC/validation, `*.integration.test.ts` for DB transactions/sequences). Remove `--passWithNoTests` from `package.json` once Issue #1 adds `*.test.ts` files.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
