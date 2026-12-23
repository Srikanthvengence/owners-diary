# Owners Diary — Final Verification Report

**Date:** 2026-12-02  
**Workspace:** `C:\Users\DELL\Music\owners-diary`

---

## 1. Requirement Status Table (A1–G6)

| ID | Requirement | Status | Summary |
|---|---|---|---|
| **A1** | IDOR & `ownerId` scoping across APIs & services | **Fixed & Tested** | All entity-level service methods (`billing`, `water`, `electricity`, `vacancies`, `advances`, `expenses`, `assets`, `settlements`, `telegram`, `export-pdf`, `tenants/fields`) require `ownerId` from session/linked Telegram user and return generic `"Not found"` (404) on cross-owner access. Verified in `combined-integration.spec.ts`. |
| **A2** | Database port binding & random `POSTGRES_PASSWORD` | **Fixed** | `docker-compose.yml` binds `127.0.0.1:5432:5432`; `scripts/ensure-env.ps1` generates a random `POSTGRES_PASSWORD` on fresh `.env` without overwriting existing `.env` and warns on mismatch offering `reset-dev.bat`. |
| **A3** | Production seed credential guard | **Fixed** | `prisma/seed.ts` skips demo accounts in `NODE_ENV === "production"`, refuses to run without non-default `ADMIN_PASSWORD`, and prints local admin credentials only on first run. |
| **B1** | Idempotent monthly bill generation & partial unique indexes | **Fixed & Tested** | Replaced invalid `null` compound `findUnique` with `findFirst` + `P2002` catch in transaction; migration `0003_combined_fixes` deduplicates safely and adds partial unique indexes `Bill_unit_month_kind_null_charge_key` & `Bill_unit_month_kind_charge_key`. Verified in `combined-integration.spec.ts`. |
| **B2** | `VACANT_WAIVED` bills contribute 0 everywhere | **Fixed & Tested** | Added `billBalancePaise(bill)` returning `0` for `VACANT_WAIVED` and applied across Rent, Water, Electricity, Dashboard, Telegram, and Settlement. Verified in `combined-fixes.spec.ts`. |
| **B3** | Vacancy claim preserves amounts & revoke restores cleanly | **Fixed & Tested** | `claimVacancy` preserves original `amountPaise`; `revokeVacancy` restores `PAID`/`PARTIAL`/`UNPAID` from receipts and recomputes water, electricity, other charges, and rent. Verified in `combined-integration.spec.ts`. |
| **B4** | Vacancy & tenancy consistency | **Superseded by G5** | Implemented via full vacancy lifecycle in G5 (`deriveUnitStatus`, `repairUnitStatuses`, `TenancyStatus.VACATED`). |
| **B5** | Consistent 6-month IST edit window | **Fixed & Tested** | Added `getISTParts` and `isEditableMonth(month, now)` in `src/lib/date.ts`, used across Rent, Water, Electricity, Advances, and Vacancy. Verified in `combined-fixes.spec.ts`. |
| **B6** | Water reading when no earlier reading exists | **Fixed** | `water.service.ts` throws clear `"Enter the opening meter reading first"` when `previousReading === null`; `water/page.tsx` renders inline opening-reading input. |
| **B7** | Electricity rate clarity (`paise per meter unit`) | **Fixed** | Labelled `"paise per meter unit"` with worked example string in `electricity/page.tsx` and `properties/page.tsx`. |
| **B8** | Exact decimal-string `rupeesToPaise` | **Fixed & Tested** | Rewrote `rupeesToPaise` in `src/lib/currency.ts` using exact string parsing (rejects `>2` decimals, negative, non-numeric) + `safeRupeesToPaise` for live input previews. Verified in `combined-fixes.spec.ts`. |
| **C1–C2** | Schema, migrations & catalog uniqueness | **Fixed & Deployed** | Deployed `0002_enum_values` and `0003_combined_fixes` (`TenancyStatus.VACATED`, `PaymentMode.DEPOSIT_ADJUSTMENT`, `VacancySource`, `SettlementDue`, `Expense.recoveredInSettlementId`, case-insensitive unique indexes on `AssetCatalog` and `ExpenseCategoryCatalog`). |
| **D1–D3** | Docs (`BILLING_RULES.md`, `FIXLOG.md`, `DECISIONS.md`) | **Updated** | Recorded root causes, fixes, tests, and architectural decisions. |
| **E** | Playwright E2E regression sweep (desktop & 390px mobile) | **Passed** | All 10 E2E tests passed across all 15 owner modules, auth states, and `/admin` with zero console/page/HTTP errors. |
| **F** | Source archive (`npm run pack:source`) | **Built** | Created `dist/owners-diary-src.zip` (`446326 bytes / 0.43 MB`). |
| **G1** | Repairs & Maintenance totals, filters, edit, soft-delete + Undo | **Fixed & Tested** | Full FY/CY & filtered totals, period/category/paidBy filters, edit, soft-delete with 10s Undo, settlement recovery lock, Lucide icons. |
| **G2** | Unit floor terms enforced on tenant onboarding & edit | **Fixed & Tested** | `onboardTenant` and `updateTenancyTerms` enforce `agreedRent >= fixedRent`, `agreedAdvance >= fixedAdvance`, `agreedLease >= leaseAmount`; UI prefills & sets `min`. |
| **G3** | Tenants & Onboarding moved to #3 | **Fixed** | Moved directly after Properties & Units in `Sidebar.tsx`, mobile nav, and `README.md`/`AUDIT.md`. |
| **G4** | Settlement deductions, `DEPOSIT_ADJUSTMENT` & `SettlementDue` | **Fixed & Tested** | Deducts unpaid/partial bills + owner-paid unit repairs with checkboxes, creates `DEPOSIT_ADJUSTMENT` receipts & `SettlementDue` on negative balance, supports `ACTIVE` and `VACATED` tenancies. |
| **G5** | Full vacancy lifecycle & discharge sync | **Fixed & Tested** | `claimVacancy` transitions `OCCUPIED -> VACANT`, `revokeVacancy` restores `VACANT -> OCCUPIED`, onboarding blocked on `VACATED` units pending settlement. |
| **G6** | Seed data & docs refresh | **Fixed** | Updated `prisma/seed.ts` (occupied, vacated-pending-settlement `OD-GGR-103`, vacant `OD-GGR-202`, owner-paid & tenant-paid repairs), `README.md`, and `docs/AUDIT.md`. |

---

## 2. Observed Verification Outputs

### TypeScript (`npx tsc --noEmit`)
```text
Command exited with code 0.
```

### ESLint (`npm run lint`)
```text
> owners-diary@1.0.0 lint
> next lint
Command exited with code 0 (0 errors; only pre-existing react-hooks/exhaustive-deps and @next/next/no-img-element warnings).
```

### Production Build (`npm run build`)
```text
> owners-diary@1.0.0 build
> next build

  ▲ Next.js 14.2.35
  - Environments: .env

 ✓ Compiled successfully
 ✓ Generating static pages (51/51)
Command exited with code 0.
```

### Vitest Unit & Integration Suite (`npx vitest run`)
```text
 RUN  v2.1.9 C:/Users/DELL/Music/owners-diary

 ✓ src/server/services/__tests__/core-engine.spec.ts (14 tests) 27ms
 ✓ src/server/services/__tests__/combined-fixes.spec.ts (10 tests) 94ms
 ✓ src/server/services/__tests__/combined-integration.spec.ts (5 tests) 1044ms
 ✓ src/server/services/__tests__/stabilisation.spec.ts (9 tests) 1762ms
   ✓ Password & Legacy Hash Hardening > hashes and verifies passwords with bcryptjs and never crashes on legacy hashes 1748ms

 Test Files  4 passed (4)
      Tests  38 passed (38)
   Duration  5.55s
```

### Playwright E2E Suite (`npx playwright test --reporter=list`)
```text
Running 10 tests using 1 worker

  ok  1 tests\e2e\auth-and-modules.spec.ts:86:3 › Auth, Cookie Hardening & Routing › APPROVED owner signs in, reaches /dashboard, and total Cookie header < 2 KB with od_ prefix (4.3s)
  ok  2 tests\e2e\auth-and-modules.spec.ts:113:3 › Auth, Cookie Hardening & Routing › ADMIN signs in and can access /admin console (3.5s)
  ok  3 tests\e2e\auth-and-modules.spec.ts:120:3 › Auth, Cookie Hardening & Routing › PENDING user signs in and lands on /awaiting-approval without redirect loops (2.0s)
  ok  4 tests\e2e\auth-and-modules.spec.ts:131:3 › Auth, Cookie Hardening & Routing › DENIED and SUSPENDED users land on /access-denied (2.4s)
  ok  5 tests\e2e\auth-and-modules.spec.ts:142:3 › Auth, Cookie Hardening & Routing › Legacy non-bcrypt hash shows friendly reset password message instead of crashing (1.1s)
  ok  6 tests\e2e\auth-and-modules.spec.ts:148:3 › Auth, Cookie Hardening & Routing › Wrong password and unknown account show friendly errors (2.7s)
  ok  7 tests\e2e\auth-and-modules.spec.ts:156:3 › Auth, Cookie Hardening & Routing › Garbage cookie and 6KB chunked oversized cookie load /login cleanly and clear bad cookies (1.7s)
  ok  8 tests\e2e\auth-and-modules.spec.ts:178:3 › Auth, Cookie Hardening & Routing › New user can sign up with a new phone number or Gmail ID using Dev OTP (4.3s)
  ok  9 tests\e2e\auth-and-modules.spec.ts:223:3 › Auth, Cookie Hardening & Routing › /api/health returns ok:true and db:connected (59ms)
  ok 10 tests\e2e\auth-and-modules.spec.ts:251:3 › Full Module Sweep (Desktop & 390px Mobile, Light & Dark) › All 15 owner modules load with zero console/page/HTTP errors on desktop and 390px mobile (22.1s)

  10 passed (47.4s)
```

### Source Archive (`npm run pack:source`)
```text
> owners-diary@1.0.0 pack:source
> node scripts/pack-source.mjs

Created C:\Users\DELL\Music\owners-diary\dist\owners-diary-src.zip (446326 bytes / 0.43 MB)
```
