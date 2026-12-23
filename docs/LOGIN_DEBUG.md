# Owners Diary — Login, Cookie & Blank Screen Debug Report

**Date:** 2026-12-01  
**Environment:** Windows, Node.js v20.15.0, Next.js 14.2.35, NextAuth v4.24.11, PostgreSQL (bundled `.tools\pgsql` on port 5432)

---

## 1. Reproduction Evidence

### 1.1 Production Build (`npx tsc --noEmit` / `npm run build`)
- **Symptom:** `npm run build` and `npx tsc --noEmit` fail with 6 TypeScript errors in the Electricity module:
  - `src/app/(dashboard)/electricity/page.tsx(336,39)`: `Property 'months' does not exist on type 'IntrinsicAttributes & TwelveMonthTrackerProps'`
  - `src/app/(dashboard)/electricity/page.tsx(535,11)`: `Property 'unitLabel' does not exist on type 'IntrinsicAttributes & AmountReceivedModalProps'`
  - `src/app/api/electricity/route.ts(28,42)`: `Property 'getBills' does not exist on type 'ElectricityService'`
  - `src/app/api/electricity/route.ts(69,11)` & `(85,11)`: `ownerId` not in `ElectricityService` method parameter types
  - `src/app/api/electricity/route.ts(96,49)`: `Property 'updateUnitSettings' does not exist on type 'ElectricityService'`

### 1.2 Real Browser Sign-In Reproduction (Playwright Chromium on `http://localhost:3000`)
- **Action:** Navigated to `/`, redirected to `/login`. Entered seeded owner `+919888877777` / `Owner@1234` and clicked Sign in.
- **Observed:**
  - `POST /api/auth/callback/phone-password` returned `200`, `next-auth.session-token` (372B) was set.
  - Browser navigated to `/dashboard`.
  - `/api/dashboard?periodType=FY&yearValue=2026-27` returned **HTTP 403 Forbidden** (twice).
  - Browser console logged: `Failed to load resource: the server responded with a status of 403 (Forbidden)`.
  - **Root Cause:** In `src/lib/auth.ts`, `callbacks.jwt` and `callbacks.session` only copied `id`, `name`, and `email` onto the JWT/session, omitting `role` and `accessStatus` (and `phone`). All API routes check `user.accessStatus !== 'APPROVED'` and reject with 403. Likewise, `HomePage` (`src/app/page.tsx`) and `DashboardLayout` (`src/app/(dashboard)/layout.tsx`) could not route `PENDING`, `DENIED`, `SUSPENDED`, or `ADMIN` users properly.

### 1.3 Stale / Garbage / Oversized Cookie Reproduction
- **Action:** Injected garbage `next-auth.session-token` and two 3 KB chunked cookies (`next-auth.session-token.0` + `.1` = 6 KB total) and visited `/`.
- **Observed:**
  - Server logged `[next-auth][error][JWT_SESSION_ERROR] Invalid Compact JWE` with full stack traces on every request (`/`, `/api/auth/session`).
  - The bad cookie was **not cleared** in the HTTP response, causing repeated decryption failures on every subsequent request.
  - Default NextAuth cookie names (`next-auth.*`) were used without a unique `od_` prefix, risking collisions with other `localhost` apps.

### 1.4 Root Causes Checklist (A–I)
| Cause | Status in Codebase | Root Cause & Fix |
|-------|--------------------|------------------|
| **A. Secret changes / undecryptable cookies** | **Confirmed** | No automatic cookie clearing on JWT decryption failure; `start.bat` copied `.env.example` without generating unique secrets once. Fix: generate secrets once if blank; clear `od_*` session cookies on decode failure in middleware and treat as signed-out. |
| **B. Oversized cookies** | **Fixed / Hardened** | `jwt` callback previously risked bloating or omitting fields; must store **only** `userId`, `role`, `accessStatus`, `sessionEpoch` (keep total `Cookie` header < 2 KB). |
| **C. Cookie name/scope collisions** | **Confirmed** | Used default `next-auth.*` cookie names. Fix: prefix all auth cookies with `od_` (`od_session-token`, `od_csrf-token`, `od_callback-url`), `path: '/'`, `httpOnly: true`, `sameSite: 'lax'`, `secure` only when `https://`. |
| **D. Wrong URL / trust-host** | **Needs Hardening** | `AUTH_TRUST_HOST=true` and `NEXTAUTH_URL` / `PUBLIC_BASE_URL` need consistent handling. |
| **E. Redirect loops** | **Needs Hardening** | No centralized `src/middleware.ts` routing table; client-side `useEffect` redirects in `(dashboard)/layout.tsx` race with server redirects. Fix: single deterministic routing table in `src/middleware.ts` + server-side checks. |
| **F. Legacy password hashes** | **Confirmed** | `verifyPassword` in `src/lib/password.ts` calls `bcrypt.compare` on any string without checking `$2a$`/`$2b$`/`$2y$` prefix, and `auth.ts` doesn't return a "Please reset your password" prompt for non-bcrypt hashes. |
| **G. Client-side crashes / blank screens** | **Confirmed** | Missing `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`, `loading.tsx`, and 403 API errors cause empty/stuck UI states. |
| **H. Credentials provider issues** | **Confirmed** | `authorize()` only looked up by `phone` (not email if user enters email), threw raw errors instead of friendly messages, and `jwt`/`session` dropped `role`/`accessStatus`. |
| **I. Stale DB / migrations** | **Confirmed** | `prisma/migrations` folder was missing, so `npx prisma migrate deploy` had no migrations to apply. |
