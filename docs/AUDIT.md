# Owners Diary — Module Audit Status (Combined Fixes A1–G6)

**Date:** 2026-12-02  
**Verified via:** `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx vitest run`, `npx playwright test` (real Chromium browser sweep on desktop 1280x800 and mobile 390x844, light & dark themes), and `npm run pack:source`.

| # | Module | Status | Notes |
|---|--------|--------|-------|
| Auth | Login / Sign up / OTP / Routing | **Fixed** | Minimal JWT (`id`, `role`, `accessStatus`, `sessionEpoch`), `od_*` cookies (< 2 KB), `src/middleware.ts`, strict `ownerId` scoping (A1) across all API/service routes, production seed guard (A3). |
| 1 | Dashboard | **Working** | Excludes `VACANT_WAIVED` bills from billed/overdue totals (B2), includes `VACATED` advance liabilities and `SettlementDue` receipts. |
| 2 | Properties & Units | **Working** | Consistent `deriveUnitStatus` (`OCCUPIED`, `VACATED`, `VACANT`), electricity rate clarity (`paise per meter unit`), opening reading support. |
| 3 | Tenants & Onboarding | **Fixed** | Moved to #3 directly after Properties & Units (G3); enforces unit floor terms (`agreedRent >= fixedRent`, `agreedAdvance >= fixedAdvance`, `agreedLease >= leaseAmount`) (G2); blocks onboarding onto `VACATED` units pending settlement (G5). |
| 4 | Advance & Deposits | **Working** | IDOR-protected (`ownerId`), shared `isEditableMonth` 6-month window (B5), exact decimal-string `rupeesToPaise` (B8). |
| 5 | Rent Management | **Fixed** | Idempotent monthly bill generation (`findFirst` + partial unique indexes + `P2002` handling) (B1), `billBalancePaise` excludes `VACANT_WAIVED` (B2), `ownerId` scoped (A1). |
| 6 | Water Billing | **Fixed** | Prompts for opening reading when `previousReading === null` (B6), `ownerId` scoped (A1), shared 6-month window (B5). |
| 7 | Electricity & Charges | **Fixed** | Clear `paise per meter unit` rate labelling & working string (B7), `ownerId` scoped (A1), idempotent bill creation (B1). |
| 8 | Vacancy Register | **Fixed** | Full lifecycle: `claimVacancy` transitions unit to `VACANT` & preserves original bill amounts; `revokeVacancy` restores `VACANT` -> `OCCUPIED` and recomputes bill statuses/amounts; 3 vacancy sources (`RENT`, `WATER`, `DISCHARGE`) (B3, G5). |
| 9 | Assets & Audit Register | **Working** | `ownerId` scoped (A1), case-insensitive unique index on `AssetCatalog`. |
| 10 | Repairs & Maintenance | **Fixed** | Full FY/CY & filtered totals, period/category/paidBy filters, inline edit, soft-delete with 10s Undo, settlement recovery lock, Lucide icons (G1, A1). |
| 11 | Tenant Discharge (Settlement) | **Fixed** | Deducts unpaid/partial bills + owner-paid unit repairs with checkboxes, creates `DEPOSIT_ADJUSTMENT` & `SettlementDue` on negative balance, supports `ACTIVE` and `VACATED` tenancies (G4, A1). |
| 12 | Tax Receipts | **Working** | Loads cleanly on desktop & 390px mobile; PDF export `ownerId`-scoped (A1). |
| 13 | Import / Export Center | **Working** | Loads cleanly on desktop & 390px mobile, zero console/HTTP errors. |
| 14 | Profile / Account | **Working** | Loads cleanly on desktop & 390px mobile, zero console/HTTP errors. |
| 15 | Telegram Bot | **Working** | `ownerId` scoped (A1), uses `billBalancePaise` (B2). |
| Admin | Admin Console | **Working** | Admin login & `/admin` access verified in Playwright; increments `sessionEpoch` on `DENIED`/`SUSPENDED`. |
| Ops | `start.bat` / `stop.bat` / `docker-compose.yml` / `ensure-env.ps1` | **Fixed** | Postgres bound to `127.0.0.1:5432` with generated `POSTGRES_PASSWORD` (A2); supports Docker or bundled `%LOCALAPPDATA%\OwnersDiary\pgsql`; `npm run pack:source` creates `dist/owners-diary-src.zip` (F). |
