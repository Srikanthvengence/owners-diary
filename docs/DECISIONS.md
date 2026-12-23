# Architecture & Engineering Decisions (ADR)

## ADR-001: Integer Paise for Money
- **Decision:** All monetary values (rent, advance, lease, water rate, expenses, discounts, settlements) are stored as integer paise (1 INR = 100 paise).
- **Rationale:** Floating-point arithmetic introduces rounding and precision errors. Integer paise guarantees exact arithmetic.
- **Display:** Formatted in Indian numbering system (`₹1,23,456.50` or `₹1,23,456` if integer rupees) using tabular numerals.

## ADR-002: IST (Asia/Kolkata) Timezone Logic
- **Decision:** All due dates, month boundaries, and billing calculations are evaluated in IST (`Asia/Kolkata`, UTC+05:30).
- **Rationale:** Property operations in India run according to Indian Standard Time. Due date expiration on the 5th of a month means 23:59:59 IST on the 5th.
- **Database:** Timestamps are stored in UTC (`DateTime` in Prisma) and converted to IST for billing evaluation and display.

## ADR-003: Multi-Tenant Data Isolation in Service Layer
- **Decision:** Every owner-owned entity in the schema has `ownerId`. All queries pass through scoped services where `ownerId` is derived exclusively from the authenticated session, never accepted from user input.
- **Rationale:** Prevents horizontal privilege escalation (IDOR) attacks.
- **Admin Role:** Admins have access to user account management and approval workflows, but zero access to owner property, unit, tenant, or financial data.

## ADR-004: Centralized Business Rules in Service Layer
- **Decision:** All business logic lives in `/src/server/services`.
- **Rationale:** The Next.js web application, CSV import pipeline, and Telegram bot must execute identical validation and calculation logic (advance cap, partial payment rules, water formula, settlement calculations).

## ADR-005: Advance Cap Enforcement (3 Layers)
- **Decision:** Enforce `receivedAmount <= fixedAmount` at the UI layer, Service layer, and Database layer (`CHECK (received_amount <= fixed_amount)`).
- **Rationale:** Security in depth. No bug or race condition can cause excess advance to be recorded without deliberate balance tracking.

## ADR-006: Aadhaar Privacy and AES-256-GCM Encryption
- **Decision:** Store Aadhaar encrypted at rest using AES-256-GCM with an initialization vector and authentication tag. Store `aadhaarLast4` plaintext for display (`XXXX-XXXX-1234`).
- **Rationale:** Compliance with Indian privacy guidelines and DPDP Act. Aadhaar is never logged, never sent over Telegram, and revealing it requires explicit user click which creates an audit entry.

## ADR-007: Telegram Bot Architecture
- **Decision:** Use `grammY` webhook handler integrated into Next.js App Router (`/api/telegram/webhook`).
- **Linking:** 6-digit one-time code generated in the web app, expiring in 10 minutes. Bot commands `/start <code>` links the Telegram `chatId` to the `User`.
- **Security & Idempotency:** Only linked chat IDs can execute commands. All write operations require user confirmation and use idempotency tokens.

## ADR-008: Local Development & Docker Deployment
- **Decision:** Provide a production-ready `docker-compose.yml` (PostgreSQL 16, Web, Bot) and `Dockerfile`. For local developer workflows without Docker daemon, provide self-contained `.tools` scripts (portable Node.js and PostgreSQL 16) ensuring 100% database parity with production.

## Combined Fixes & Owner Requirements (2026-12)
- **Partial Unique Indexes on `Bill` (B1):** Replaced the nullable `@@unique([unitId, month, kind, otherChargeId])` with two PostgreSQL partial unique indexes (`WHERE "otherChargeId" IS NULL` and `WHERE "otherChargeId" IS NOT NULL`) so `RENT`/`WATER`/`ELECTRICITY` bills can never duplicate.
- **Amount-Preserving Vacancy Waiver (B3, G5):** `VACANT_WAIVED` bills retain `amountPaise`; `billBalancePaise` returns `0` for waived bills. Claiming vacancy transitions `ACTIVE` tenancy to `VACATED` and unit to `VACANT` (`vacantSince`); revoking is allowed only while `VACATED` and restores exact amounts/statuses.
- **Settlement Recovery & Deposit Adjustments (G4):** Finalizing settlement creates `DEPOSIT_ADJUSTMENT` receipts for deducted bills, links owner-paid unit repairs via `Expense.recoveredInSettlementId`, and creates `SettlementDue` when deductions exceed deposit.
- **Bundled PostgreSQL Location (D1):** Relocated outside the repository to `%LOCALAPPDATA%\OwnersDiary\pgsql` and added `npm run pack:source` (`dist/owners-diary-src.zip`) for clean source distribution.
