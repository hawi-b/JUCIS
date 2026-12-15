# Clerk ↔ Prisma User Mapping Spec

`User` in `prisma/schema.prisma` uses `id` (`cuid()`) and `email` (no `clerkId` column).

1. **Identity Resolution (`getCurrentUser()`):**
   - Read authenticated user via `@clerk/nextjs/server` (`currentUser()`). If null → throw `UnauthorizedError` (401).
   - Extract primary verified email address from Clerk.
   - Look up `prisma.user.findUnique({ where: { email } })`.
   - If no matching `User` row exists in PostgreSQL → **Deny (403 Forbidden)** (only pre-provisioned clinic staff created by an `ADMIN` can access JUCIS; do NOT auto-provision self-signup accounts).
   - If `user.isActive === false` → **Deny (403 Forbidden)**.
2. **Session & Mobile UX:**
   - Doctors use smartphones (SRS §6.1/6.2). Keep layout responsive (`375px` mobile-first) with large touch targets (`min-h-11`).
