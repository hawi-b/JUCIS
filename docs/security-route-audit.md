# Security Route Audit

**Date:** 2026-12-19  
**Branch:** `security/sec-hardening`  
**Scope:** All `src/app/api/**/route.ts` handlers and server actions (`"use server"`).  
**Stack context:** Next.js 16 App Router, Clerk auth, Zod validation, Prisma/Postgres.

## Summary

| Control | Status | Notes |
|---|---|---|
| Security headers (CSP, XCTO, XFO, Referrer-Policy, HSTS) | Implemented | `next.config.ts` `headers()` applies to `/:path*`. HSTS only in production. |
| HTTPS redirect (production) | Implemented | `src/proxy.ts` redirects `http -> https` (308) when `NODE_ENV=production` and proto is http. |
| Rate limiting (search + login) | Implemented (in-memory) | `src/lib/rate-limit.ts`. Search: per-IP + per-user in `POST /api/students/search`. Login: per-IP on `/sign-in(.*)` in `src/proxy.ts`. Returns 429 + `Retry-After`. **Not globally distributed** (see Limitations). |
| RBAC | Implemented | All API routes and the server action call `requireRole`/`requireAuth` before data access; `src/proxy.ts` enforces Clerk session for non-public pages/APIs. |
| Validation | Implemented | Zod schemas in modules; route handlers validate JSON parse + delegate to schema-validated service functions. |
| Audit logging | Implemented where required | Mutating domain actions write audit logs transactionally (see service layer). |
| `no-store` on sensitive API responses | Implemented | Auth-gated API routes return `Cache-Control: no-store`. |

## Limitations / deployment note (rate limiting store)

- **Store:** in-memory `Map` on `globalThis` (`src/lib/rate-limit.ts`), pruned opportunistically.
- **Works across multiple serverless instances?** **No.** Each serverless instance / cold start has its own memory, so limits are per-instance only and reset on redeploy/cold start. This provides basic abuse throttling but **not** a global guarantee.
- **Production recommendation:** replace with a shared store (Upstash Redis / Vercel KV / Redis) using the same `checkRateLimit` interface; keep the same 429 contract. Acceptable for single-node/self-hosted or as defense-in-depth behind an edge/WAF rate limit.

## Route & Server Action Audit

Legend: **Val** = input validation, **RBAC** = role/auth check, **RL** = rate limit, **Store** = no-store.

| Route / Action | Methods | Val | RBAC | RL | Notes |
|---|---|---|---|---|---|
| `src/app/api/auth/me/route.ts` | GET | n/a | `requireAuth()` (active provisioned user) | none | Returns own user identity only; `no-store`. |
| `src/app/api/students/search/route.ts` | POST | JSON parse + `searchStudentByIdentifier` (Zod) | `requireRole([RECEPTIONIST,DOCTOR,ADMIN])` | **Yes** (per-IP 30/min + per-user 60/min) | 429 on exceed; `no-store`; no clinical data. |
| `src/app/api/students/[id]/route.ts` | GET | id param validated by service/Zod path usage | `requireRole([RECEPTIONIST,DOCTOR,ADMIN])` | none | Student identity only (no clinical); `no-store`. |
| `src/app/api/visits/route.ts` | GET, POST | POST JSON + `createVisitSchema` | GET: `[RECEPTIONIST,DOCTOR,ADMIN]`; POST: `[RECEPTIONIST]` | none | Service enforces duplicate-open-visit + audit; `no-store`. |
| `src/app/api/visits/[id]/route.ts` | DELETE | id + service validation | `requireRole([RECEPTIONIST])` | none | Only WAITING removable; audit logged; `no-store`. |
| `src/app/api/visits/[id]/status/route.ts` | PATCH | JSON + `updateVisitStatusSchema` | `requireRole([DOCTOR])` (+ service ownership checks) | none | State machine enforced in service; `no-store`. |
| `src/app/api/doctor/patients/[studentId]/history/route.ts` | GET | param validated in service | `requireRole([DOCTOR])` | none | Clinical data; doctor-only; `no-store`. |
| `src/app/api/admin/users/route.ts` | GET, POST | POST Zod-validated in service | `requireRole([ADMIN])` | none | Admin-only; no clinical data; `no-store`. |
| `src/app/api/admin/users/[id]/route.ts` | PATCH | JSON + service validation | `requireRole([ADMIN])` | none | Admin-only; `no-store`. |
| `src/app/api/admin/audit-logs/route.ts` | GET | query params validated in service | `requireRole([ADMIN])` | none | Admin-only audit read; `no-store`. |
| `src/modules/students/student.actions.ts` (`registerStudentAction`) | server action | Zod via `registerStudent` service | `requireRole([RECEPTIONIST,ADMIN])` | none (form action; behind auth) | Returns typed state; no redirect with PII. |
| `src/modules/students/student.actions.ts` (`searchStudentAction`) | server action | Zod via `searchStudentByIdentifier` | `requireRole([RECEPTIONIST,DOCTOR,ADMIN])` | none (form action; behind auth) | No clinical data. |
| `src/proxy.ts` (middleware) | all matched routes | n/a | Clerk session for non-public; public `/sign-in` allowed | **Yes** login per-IP 20/min on `/sign-in(.*)` | HTTPS redirect in production; 401 JSON for unauthenticated API. |

## Pages (non-API, server-rendered)

All dashboard pages (`/reception`, `/doctor`, `/admin`, `/doctor/*`) resolve auth via `getShellAuthState()` and enforce role-specific access before rendering sensitive data; unauthenticated users see sign-in prompt / are protected by middleware. No clinical data rendered for receptionist/admin paths.

## Justified exception (SEC-08)

- **`src/modules/visits/visit.service.ts:125`** — `await tx.$executeRaw\`SELECT pg_advisory_xact_lock(hashtext('visit_open_' || ${studentId}))\`;`
  - **Why raw SQL:** Postgres advisory transaction lock is required to serialize concurrent visit-creation for the same student within the same clinic day, preventing a race that the app-level duplicate check cannot fully close under concurrency.
  - **Safety:** uses Prisma tagged-template `$executeRaw` (parameterized), not string interpolation; the only parameter is the internal `studentId` (DB id). No user-controlled SQL fragment, no PII in logs/URL, and it runs inside the same `$transaction` as the duplicate check + insert + audit log.
  - **Alternatives considered:** unique partial index (not expressive enough for "same Addis day" boundary without a generated column/migration change) and serializable isolation (higher abort/retry complexity). Advisory lock is minimal and scoped.

## Verification

- Unit tests added: `src/lib/rate-limit.test.ts`, `src/modules/visits/visit.counts.test.ts`, `src/lib/auth/auth.route.test.ts`, and rate-limit case in `src/app/api/students/search/route.test.ts`.
- Run: `pnpm test:unit` / `pnpm validate` (per AGENTS.md) before merge.
