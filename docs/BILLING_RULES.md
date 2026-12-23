# Billing, Settlement & Vacancy Rules — Owners Diary

All monetary amounts are stored as **integer paise** (`1 INR = 100 paise`). All due dates, billing months, and 6-month edit windows are evaluated in **Asia/Kolkata (IST, UTC+05:30)**.

## 1. Monthly Bill Generation (B1)
- Bills are generated per `unitId`, `month` (`YYYY-MM-01` UTC), `kind`, and optional `otherChargeId`.
- Two PostgreSQL partial unique indexes enforce uniqueness:
  - `(unitId, month, kind) WHERE otherChargeId IS NULL`
  - `(unitId, month, kind, otherChargeId) WHERE otherChargeId IS NOT NULL`
- Bill generation runs idempotently inside transactions and treats `P2002` unique violations as "already exists".

## 2. Bill Balance & Payment State Machine (B2, B8)
- `billBalancePaise(bill)` returns `0` for `VACANT_WAIVED` bills everywhere (Rent, Water, Electricity, Dashboard overdue, Settlement).
- `computeBillState` enforces:
  - Rejects payments on `VACANT_WAIVED` bills and non-positive or overpaying amounts.
  - Full payment -> `PAID`.
  - Partial payment -> `PARTIAL` (requires `promisedDate`).
  - Discount write-off (`isDiscount = true`) -> records `discountPaise` and transitions to `PAID`.
  - Overdue is evaluated in IST against `promisedDate ?? dueDate`.

## 3. Six-Month Edit Window (B5)
- `isEditableMonth(month, now = IST now)` in `src/lib/date.ts` allows edits for the current IST calendar month and the 5 preceding calendar months (6 calendar months total). Older months are locked read-only across Rent, Water, Electricity, Advances, and Vacancy.

## 4. Water & Electricity Meter Readings (B6, B7)
- When no prior reading exists for a unit, Water and Electricity reject the first entry with `"Enter the opening meter reading first"` unless `openingReading` is provided in the same request.
- Water rate is always displayed and configured in **paise per meter unit** (e.g., `25 paise = ₹0.25 per meter unit`; `150 units × 30 paise = ₹45.00`).

## 5. Tenant Onboarding Minimums (G2)
- `agreedRentPaise >= unit.fixedRent`
- `agreedAdvancePaise >= unit.fixedAdvance`
- `agreedLeasePaise >= unit.leaseAmount`
- Enforced in `tenantService.onboardTenant`, `updateTenancyTerms`, CSV/Excel import, and onboarding UI.

## 6. Full Vacancy Lifecycle (B3, G5)
- Claiming vacancy (`claimVacancy`) records `VacancyClaim` with `effectiveMonth` and `source` (`RENT | WATER | DISCHARGE`), marks that month's bills `VACANT_WAIVED` **without zeroing `amountPaise`**, transitions `ACTIVE` tenancy to `VACATED` (awaiting settlement), and marks the unit `VACANT` with `vacantSince`.
- Onboarding onto a unit with a `VACATED` tenancy is blocked (`"Settlement pending"`) until settlement is finalized.
- Revoking a vacancy (`revokeVacancy`) is allowed only while the tenancy is still `VACATED` (before settlement or re-allotment) and restores tenancy `ACTIVE`, unit `OCCUPIED`, and recomputes bill statuses from receipts, readings, and recurring charges.

## 7. Settlement & Income Accounting (G4)
- **Deposits (`AdvanceRecord`):** Refundable liabilities, never counted as income when received.
- **Settlement Deductions:** Unpaid/partial bills (`billBalancePaise > 0`), owner-paid unit-level repairs (`paidBy = OWNER`, `unitId = unit.id`, `recoveredInSettlementId IS NULL`, `deletedAt IS NULL`), and editable paint/misc lines. Tenant-paid and property-level expenses are excluded.
- **Finalization:**
  - Creates `DEPOSIT_ADJUSTMENT` receipts on settled bills and updates bill statuses (`PAID`/`PARTIAL`).
  - Links recovered repairs via `Expense.recoveredInSettlementId`.
  - If `finalAmount < 0` (tenant owes balance beyond deposit), creates a `SettlementDue` record.
  - Marks tenancy `ENDED`, unit `VACANT`, and any active `VacancyClaim.settledAt`.
- **Income:** Only `Receipt` rows linked to `Bill` or `SettlementDue` count as income on the Dashboard.
