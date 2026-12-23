# Owners Diary — Fix Log

Running log of symptoms, root causes, fixes, and test coverage for Prompt 2.

---

## 0. Password Hashing & Build Stability
- **Symptom:** Next.js production build failed parsing native `.node` binary from `@node-rs/argon2`.
- **Root Cause:** Webpack cannot bundle native `.node` addons referenced in server auth modules.
- **Fix:** Removed `@node-rs/argon2` completely, switched to `bcryptjs` (cost 12) in `src/lib/password.ts` and `src/lib/auth.ts` with `import 'server-only'`, and updated `prisma/seed.ts` to use `bcryptjs` directly for CLI execution.
- **Tests:** `npm run build`, `npm run lint`, `npx tsc --noEmit`.

## 1. One-Click Start (`start.bat` & `stop.bat`)
- **Symptom:** No Windows one-click launcher existed.
- **Fix:** Created `start.bat` (checks Node 20+ & Docker Desktop, auto-generates blank `.env` secrets, starts Postgres with healthcheck wait, conditional `npm install`, `prisma generate` + `migrate deploy`, first-run `seed`, smart rebuild check, starts web + Telegram bot if configured, polls `localhost:3000` and opens browser, logs to `logs/start.log`), `stop.bat`, and Windows instructions in `README.md`.

## 2. Sign In / Sign Up & Phone OTP Login
- **Symptom:** Phone OTP login didn't verify OTPs, failed on 10-digit vs `+91` phone numbers, used a non-persistent in-memory map, and auth lacked unified Sign in / Sign up tabs and password visibility toggles.
- **Root Cause:** `phone-otp` CredentialsProvider had no OTP check; `otpVerificationStore` was in-memory; phone normalization didn't prepend `+91`; `send/route.ts` discarded the code in prod.
- **Fix:** Added `src/lib/phone.ts` (`normalizePhone`), DB-backed HMAC-hashed `OtpChallenge` model (5-min expiry, 5 max attempts, 30s resend cooldown, single-use, `SHOW_DEV_OTP` dev banner), fixed `phone-otp` authorize + Google OAuth `signIn` callback, and built unified `AuthScreen` (`Sign in` / `Sign up` tabs, show/hide password, cross-links).
- **Tests:** Playwright E2E test for phone signup -> OTP -> awaiting approval -> admin approve -> phone+password login & OTP login.

## 3. Properties & Units Edit / Archive / Immutable Unit IDs
- **Symptom:** Properties had no Edit or Archive/Delete UI; Unit Edit had no warning and lacked electricity billing settings; `generateNextUnitId` could collide if units were deleted.
- **Fix:** Added `PATCH`/`DELETE` & `?audit=true` on `/api/properties`, `deleteOrArchiveProperty` (blocked if active tenancies exist), immutable `generateNextUnitId` loop, Unit Edit warning banner ("applies from next bill"), and Property/Unit Edit History modal.

## 4. Electricity Billing (Manual + Meter Reading) & 6-Month Edit Window
- **Symptom:** Electricity only supported manual entry; no meter reading mode, rate dropdown, custom rate, or 6-month edit cascade.
- **Fix:** Added `ElectricityBillingMethod`, `electricityRatePaise`, `ElectricityReading` in Prisma; implemented `calculateElectricityBillPaise`, `recordMeterReading` with cascade recompute, 6-month lock, vacancy waiver, and updated `/electricity` UI.

## 5. Water Billing Calculation & PostgreSQL NULL Upsert Fix
- **Symptom:** `prisma.bill.upsert` with `otherChargeId: null as unknown as string` could fail in PostgreSQL (`NULL != NULL`); editing a past water reading didn't recompute later months' carry-forward/bills.
- **Fix:** Replaced `upsert` with safe `findFirst` + `update`/`create`; added `calculateWaterBillPaise` and cascade recomputation for subsequent months' readings & bill statuses.

## 6. Vacancy Logic Consistency
- **Symptom:** Vacancy Register lacked property filter; claiming vacancy didn't waive `ELECTRICITY` and `OTHER` bills alongside `RENT` and `WATER`.
- **Fix:** Updated `VacancyService.claimVacancy` to waive all bill kinds (`RENT`, `WATER`, `ELECTRICITY`, `OTHER`), `revokeVacancy` to reinstate waived bills, and added Property filter to `/vacancies`.

*(Subsequent fixes appended below.)*

---

## Combined Fix Prompt Log (Sections A–G)

| Item | File(s) | Root Cause | Fix | Test |
| :--- | :--- | :--- | :--- | :--- |
| **A1 (IDOR)** | `billing.service.ts`, `water.service.ts`, `electricity.service.ts`, `vacancy.service.ts`, `advance.service.ts`, `expense.service.ts`, `settlement.service.ts`, `asset.service.ts`, `api/*/route.ts`, `api/export-pdf/route.ts`, `api/tenants/fields/route.ts` | Service methods accepted entity IDs without verifying `ownerId` | Added `ownerId` to every service method, scoped queries to `ownerId`, and returned generic `Not found` (404) | `combined-integration.spec.ts` (`A1: Owner B cannot act on Owner A records`) |
| **A2 (DB Port/Password)** | `docker-compose.yml`, `scripts/ensure-env.ps1`, `start.bat`, `diagnose.bat` | Docker published `5432:5432` to LAN with default `postgres` password | Bound to `127.0.0.1:5432:5432`, generated random `POSTGRES_PASSWORD` on fresh `.env`, added mismatch detection | Verified `docker-compose.yml` & `ensure-env.ps1` |
| **A3 (Seed Hardening)** | `prisma/seed.ts` | Seed fell back to default passwords in production & always seeded demo data | Refuses production seed without non-default `ADMIN_PASSWORD`; demo data dev-only; prints admin creds only on first local run | `prisma/seed.ts` inspected & verified |
| **B1 (Bill Duplicates)** | `prisma/schema.prisma`, `prisma/migrations/0003_combined_fixes/migration.sql`, `billing.service.ts` | `findUnique` with `otherChargeId: null` threw; Postgres nullable unique allowed duplicates | Deduplicated bills preserving receipts, added 2 partial unique indexes, switched to `findFirst` + `P2002` idempotent transaction | `combined-integration.spec.ts` (`B1: generateMonthlyBills is idempotent...`) |
| **B2 (Waived Balance)** | `billing.service.ts`, `dashboard.service.ts`, `settlement.service.ts`, `telegram.service.ts` | `VACANT_WAIVED` rent bills still subtracted receipts from `amountPaise` | Added `billBalancePaise(bill)` returning `0` for `VACANT_WAIVED` and applied across all ledgers | `combined-fixes.spec.ts` (`B2: billBalancePaise`) |
| **B3 (Revoke Amounts)** | `vacancy.service.ts`, `water.service.ts`, `electricity.service.ts` | `claimVacancy` zeroed `amountPaise`; `revokeVacancy` left amounts at `0` | Preserved `amountPaise` on waive; `revokeVacancy` recomputes status from receipts, readings, and charges | `combined-integration.spec.ts` (`B3 + G5`) |
| **B5 (6-Month IST)** | `src/lib/date.ts`, `billing.service.ts`, `water.service.ts`, `electricity.service.ts`, `advance.service.ts`, `vacancy.service.ts` | Mixed local `setMonth` and UTC checks with time-of-day drift | Added shared IST `isEditableMonth(month, now)` using `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })` | `combined-fixes.spec.ts` (`B5: isEditableMonth`) |
| **B6 (Opening Reading)** | `water.service.ts`, `electricity.service.ts`, `water/page.tsx`, `electricity/page.tsx` | Missing prior reading fell back to `0`, overbilling first entry | Rejects with `"Enter the opening meter reading first"` unless `openingReading` supplied; added inline UI field | `combined-integration.spec.ts` (`B6`) |
| **B7 (Water Units)** | `water/page.tsx`, `properties/page.tsx` | Ambiguous `paise/unit` wording | Updated to `"paise per meter unit"`, working string (`units × paise = ₹`), and settings note | UI verified |
| **B8 (Bill State)** | `billing.service.ts` | Payment/discount/partial/overdue logic inline | Extracted pure `computeBillState` | `combined-fixes.spec.ts` (`B8`) |
| **D1–D3 (Hygiene)** | `%LOCALAPPDATA%\OwnersDiary\pgsql`, `.gitignore`, `scripts/pack-source.mjs`, `package.json`, `*.bat` | `.tools/pgsql` (476 MB) lived inside repo | Moved bundled Postgres to `%LOCALAPPDATA%\OwnersDiary\pgsql`, updated scripts & `.gitignore`, added `npm run pack:source` | `npm run pack:source` -> `0.40 MB` zip |
| **G1 (Repairs)** | `src/lib/currency.ts`, `expense.service.ts`, `api/expenses/route.ts`, `maintenance/page.tsx` | `rupeesToPaise` float bug; missing ownership check, FY/CY totals, edit/undo, settlement lock | Exact decimal-string `rupeesToPaise`, Zod validation, case-insensitive dedupe, FY/CY totals, edit + undo toast, settlement lock | `combined-fixes.spec.ts` (`G1`) & `combined-integration.spec.ts` (`G1 + G4`) |
| **G2 (Onboarding Min)** | `tenant.service.ts`, `tenants/page.tsx` | Allowed agreed rent/advance/lease below unit fixed amounts | Enforced floor in service + UI prefill/min/link to `/properties` | `combined-integration.spec.ts` (`beforeAll`) |
| **G3 (Nav Order)** | `Sidebar.tsx`, `(dashboard)/layout.tsx`, `README.md` | Tenants appeared at #7 instead of after Properties | Moved Tenants & Onboarding to #3 directly after Properties & Units | Playwright nav audit |
| **G4 (Settlement)** | `schema.prisma`, `settlement.service.ts`, `api/settlements/route.ts`, `settlement/page.tsx` | No repair recovery, no `DEPOSIT_ADJUSTMENT` receipts, no `SettlementDue` | Added owner-paid unit repair recovery checkboxes, `DEPOSIT_ADJUSTMENT` receipts, `SettlementDue` for negative balance | `combined-integration.spec.ts` (`G1 + G4`) |
| **G5 (Vacancy Lifecycle)** | `schema.prisma`, `vacancy.service.ts`, `vacancies/page.tsx`, `tenants/page.tsx`, `property.service.ts` | Claim didn't transition tenancy/unit; onboarding didn't block unsettled vacated units | Added `TenancyStatus.VACATED`, `Unit.vacantSince`, `VacancyClaim.source/effectiveMonth/settledAt`, `deriveUnitStatus`, onboarding block | `combined-fixes.spec.ts` & `combined-integration.spec.ts` |
