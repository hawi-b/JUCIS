# Next.js 16 & Prisma 7 Rules

1. **Next.js 16 `cacheComponents: true` & `partialPrefetching: true`:**
   - NEVER cache patient records, waiting queues, or clinical history.
   - Any Server Component reading authenticated clinic data must read dynamic request headers/auth (`requireRole(...)`) so Next.js treats it as dynamic per-request rather than statically prerendering sensitive data.
2. **Prisma 7 Client Import:**
   - Always import types and client from `@/generated/prisma/client` (never `@prisma/client`).
   - Always import the singleton `prisma` instance from `@/lib/db`.
3. **Next.js 16 Proxy Convention:**
   - Use `src/proxy.ts` (not `src/middleware.ts`, which is deprecated in Next.js 16). Keep it lightweight (Clerk edge/proxy protection only); enforce RBAC and DB `User` checks in `requireRole(...)`.
