# Implementation Plan — Issue #3: `[Dev B] Design system, app shell and role navigation`

## 1. SRS & Spec Alignment
- **Specs Referenced:** `docs/ui-design.md`, `docs/rbac-and-security.md`, `docs/auth-mapping.md`, `docs/framework-gotchas.md`, `prisma/schema.prisma`
- **Allowed Roles:**
  - `RECEPTIONIST` — sees Reception navigation (`/reception`)
  - `DOCTOR` — sees Doctor navigation (`/doctor`)
  - `ADMIN` — sees Admin navigation (`/admin`)
  - Unauthenticated / unprovisioned / inactive users — see **zero** role-specific clinic links; rendered a graceful sign-in or access-status state.
- **Enums Verified Against `prisma/schema.prisma`:**
  - `Role`: `RECEPTIONIST`, `DOCTOR`, `ADMIN`
  - `VisitStatus`: `WAITING`, `WITH_DOCTOR`, `COMPLETED`
  - `User` fields used by shell: `id`, `name`, `role`, `isActive` (never `clerkId`, which does not exist).

---

## 2. Data & Transaction Design
Issue #3 introduces no new database models, mutations, or `prisma.$transaction` boundaries.
- **Navigation Domain Logic (`src/modules/navigation/nav.ts`):**
  - Pure, deterministic mapping `getNavItemsForRole(role: Role | null): NavItem[]` returning only routes permitted for the given `Role` (`[]` when `role === null`).
  - Route-active helper `isNavItemActive(pathname: string, href: string): boolean`.
- **Safe Session Resolution (`src/lib/auth/index.ts`):**
  - Keep existing `getCurrentUser()`, `requireAuth()`, and `requireRole(...)` unchanged.
  - Add `getShellAuthState()` (wrapping `getCurrentUser()`) returning a discriminated union:
    - `{ status: "authenticated"; user: Pick<User, "id" | "name" | "role"> }`
    - `{ status: "unauthenticated" }` (caught `UnauthorizedError`)
    - `{ status: "forbidden"; message: string }` (caught `ForbiddenError` — e.g., Clerk user not pre-provisioned or `isActive === false`)
- **Next.js 16 `cacheComponents: true` & `partialPrefetching: true` Compliance:**
  - Per `docs/framework-gotchas.md`, `getShellAuthState()` reads dynamic request auth (`currentUser()`). Any Server Component calling it MUST be rendered inside a `<Suspense>` boundary (e.g., in `src/app/page.tsx` or an async `ShellHeader` inside `AppShell`), never unguarded at the top level of `RootLayout`, so `pnpm build` succeeds without `Uncached data was accessed outside of <Suspense>`.

---

## 3. Security & Privacy Checklist
- [x] **Server-derived role navigation:** Navigation items are computed from the server-verified `User.role` returned by `getShellAuthState()` / `getCurrentUser()`. Client components (`RoleNav`) receive only the filtered `NavItem[]` or verified `role` — never read role from `localStorage`, URL query params, or unverified cookies.
- [x] **Zero clinical data leaks:** Shell and shared UI primitives never query, import, or render `MedicalRecord` or `Prescription` fields.
- [x] **No PII logging or URL exposure:** No `name`, `email`, `studentId`, or `patientNumber` in `console.log`, URLs, or `localStorage`.
- [x] **Graceful unauthenticated / unprovisioned handling:** Unauthenticated visitors see a clean Sign In CTA (`/sign-in`); Clerk users without an active `User` row in PostgreSQL see a clear "Staff account not provisioned or inactive" message with no clinic links.
- [x] **No `src/app/` DB logic:** `src/app/page.tsx` delegates auth resolution to `src/lib/auth/` and nav resolution to `src/modules/navigation/`.

---

## 4. UI & Viewport Plan (`docs/ui-design.md`)
### Theme & Tailwind v4 Tokens (`src/app/globals.css`)
- **Light Mode:**
  - Canvas background: `#F4F7FC` → `#EEF3FB` subtle gradient.
  - Card surface: `#FFFFFF` with border `#E2E8F0` and soft ambient shadow (`0 8px 24px rgba(15, 23, 42, 0.04)`).
  - Primary Brand Blue gradient: `#163E9C` → `#2563EB`.
  - Hero Banner gradient: `#E6F0FF` → `#ECE8FF` → `#E3EAFF` with `rgba(255, 255, 255, 0.8)` border.
  - Semantic Status Accents:
    - `Visits Today` / `info`: `#2563EB` accent, `#F0F6FF` tint
    - `WAITING`: `#D97706` accent, `#FFFBEB` tint, `#92400E` text
    - `WITH_DOCTOR`: `#7C3AED` accent, `#F5F3FF` tint, `#5B21B6` text
    - `COMPLETED`: `#059669` accent, `#ECFDF5` tint, `#065F46` text
    - `error` / `danger`: `#DC2626` accent, `#FEF2F2` tint, `#991B1B` text
- **Dark Mode (`@media (prefers-color-scheme: dark)`):**
  - Canvas background: `#0B1120` → `#0F172A` subtle gradient.
  - Card surface: `#111827` / `#1E293B` with border `#334155` and high-contrast `#F8FAFC` / `#CBD5E1` text.
  - Hero Banner gradient: `#172554` → `#1E1B4B` → `#1E293B` with `#334155` border.
  - Semantic Status Accents adapted for dark backgrounds (e.g., `amber-950/50` + `amber-300`, `violet-950/50` + `violet-300`, `emerald-950/50` + `emerald-300`, `red-950/50` + `red-300`).
- **Visible Focus:**
  - All interactive elements (`Button`, `Field` controls, nav links) use consistent `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400`.

### Shared UI Primitives (`src/components/ui/`)
1. **`Button.tsx`:** Variants (`primary` cobalt-royal gradient, `secondary`, `outline`, `ghost`, `danger`), sizes (`sm`, `md`, `lg`), `min-h-11` (`44px`) touch target for mobile usability, disabled & loading states, inline SVG icon slot.
2. **`Field.tsx`:** Accessible form field (`Field`, `Input`, `Select`, `Textarea`) with `label`, `htmlFor`, `hint`, `error` (`role="alert"` / `aria-invalid` / `aria-describedby`), optional leading icon, `min-h-11` (`44px`) control height, light/dark surface tokens.
3. **`Tag.tsx`:** Status pill supporting `VisitStatus` (`WAITING`, `WITH_DOCTOR`, `COMPLETED`) with exact semantic colors and human-readable labels (`Waiting`, `With Doctor`, `Completed`), plus `info`, `neutral`, and `danger` variants.
4. **`Card.tsx`:** `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` with `rounded-2xl` (`16px`), ambient shadow, and optional `accentColor` (`blue` | `amber` | `purple` | `emerald`) for `3px` top accent KPI cards.
5. **`Table.tsx`:** `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` wrapped in an `overflow-x-auto` container with `min-w-full` so tables scroll cleanly inside `360px`–`375px` viewports without page-level horizontal overflow.
6. **`StateMessage.tsx`:** `EmptyState` and `ErrorState` components with accessible status/alert semantics, inline SVG icon, title, description, and optional action slot.

### Responsive Shell (`360px` / `375px` Phone & Desktop)
- **Top Navigation Bar (`AppShell`):**
  - Full-width `#163E9C` → `#2563EB` gradient header.
  - Left: Jimma University clinic SVG crest + bold `JUCIS` title + `Jimma University Clinic` subtitle.
  - Right: Frosted translucent pill (`bg-white/15`) containing `RoleNav` links (only for the signed-in role) and user/auth action.
  - **Mobile (`360px`–`375px`):** Header stacks or wraps cleanly (`flex-wrap gap-3`), nav pill and buttons maintain `min-h-11` (`44px`) touch targets, main container uses `px-4` (`max-w-7xl mx-auto`), zero horizontal overflow (`overflow-x-hidden` on outer shell).
  - **Desktop (`>= 768px`):** Single-row header with left brand and right frosted pill nav; centered `max-w-7xl` content container with `px-6 lg:px-8`.

---

## 5. File-by-File Plan

### Business / Domain Logic (`src/modules/` & `src/lib/`)
- `src/modules/navigation/nav.ts` — `NavItem` type, `getNavItemsForRole(role)`, `isNavItemActive(pathname, href)`.
- `src/lib/auth/index.ts` — Add `getShellAuthState()` helper (safe wrapper around `getCurrentUser()` returning `authenticated | unauthenticated | forbidden` without throwing).

### Shared UI & Shell (`src/components/`)
- `src/components/ui/Button.tsx`
- `src/components/ui/Field.tsx`
- `src/components/ui/Tag.tsx`
- `src/components/ui/Card.tsx`
- `src/components/ui/Table.tsx`
- `src/components/ui/StateMessage.tsx`
- `src/components/ui/index.ts`
- `src/components/shell/RoleNav.tsx` (`"use client"` for `usePathname()` active tab styling; receives pre-filtered `NavItem[]` from server)
- `src/components/shell/AppShell.tsx` (Server/layout shell rendering top bar, `RoleNav`, auth status/sign-out or sign-in, and main content container)

### Thin App Router Layer (`src/app/`)
- `src/app/globals.css` — Tailwind v4 `@theme inline` tokens for light & dark themes, canvas/hero/brand gradients, semantic status colors.
- `src/app/layout.tsx` — Wrap with `ClerkProvider`, update `metadata` for JUCIS, set base `html`/`body` classes.
- `src/app/page.tsx` — Thin landing page wrapped in `<Suspense>` calling `getShellAuthState()`:
  - Authenticated & active: renders `AppShell` with Welcome Hero Banner (`docs/ui-design.md`) and role-specific entry card/CTA.
  - Unauthenticated: renders `AppShell` with Sign In prompt (`/sign-in`).
  - Forbidden (unprovisioned or inactive): renders `AppShell` with `ErrorState` explaining staff account is not provisioned or inactive.

---

## 6. Test Matrix
> Note: `package.json` uses Vitest in Node environment (`jsdom` is not installed). Component rendering tests can use `react-dom/server` (`renderToStaticMarkup`) without adding dependencies.

### Unit Tests (`*.test.ts` / `*.test.tsx`)
1. **`src/modules/navigation/nav.test.ts`:**
   - `getNavItemsForRole("RECEPTIONIST")` returns only `/reception` (excludes `/doctor` and `/admin`).
   - `getNavItemsForRole("DOCTOR")` returns only `/doctor` (excludes `/reception` and `/admin`).
   - `getNavItemsForRole("ADMIN")` returns only `/admin` (excludes `/reception` and `/doctor`).
   - `getNavItemsForRole(null)` returns `[]`.
   - `isNavItemActive` accurately matches exact and nested sub-routes without false positives.
2. **`src/components/ui/ui.test.tsx`:**
   - `Tag` renders `WAITING`, `WITH_DOCTOR`, and `COMPLETED` with distinct semantic classes and labels.
   - `Field` renders `label`, `htmlFor`, `aria-invalid="true"`, and `role="alert"` error message when `error` is passed.
   - `Button` renders `min-h-11` touch target, `focus-visible` ring classes, and `disabled` state.
   - `EmptyState` and `ErrorState` render title, description, and `role="alert"` on error.
3. **Validation Gate:**
   - `pnpm validate` (`typecheck`, `lint`, `test:unit`, `build`) passes with zero errors.

### Integration Tests (`*.integration.test.ts`)
- Not required for Issue #3 (no database queries or transactions added; `getCurrentUser()` DB mapping is covered by auth integration tests).

---

**Ready for Implementation:** This plan is complete and ready for the `implementer` skill on branch `feat/issue-3-design-system-shell`.
