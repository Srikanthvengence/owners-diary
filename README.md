

https://github.com/user-attachments/assets/a4be159b-8f01-4ef0-a4e6-b7da30be386f

# Owners Diary — Black Dog's

**True to Reality. Loyal to Your Finances.**  
A production-grade property, tenancy, billing, and financial ledger application for Indian landlords (Bengaluru-first).

---

## Tech Stack & Architecture

| Layer | Technologies Used |
|---|---|
| **Programming Language** | TypeScript (strict mode), Node.js v20+ |
| **Frontend** | Next.js 14 (App Router), React 18, Tailwind CSS, Radix UI, Lucide Icons, TanStack Table, Recharts, React Hook Form |
| **Backend & API** | Next.js Route Handlers (`src/app/api/`), Service Layer (`src/server/services/`), Zod runtime validation, `date-fns` / `date-fns-tz` (`Asia/Kolkata`) |
| **Database & ORM** | PostgreSQL, Prisma ORM (`prisma/schema.prisma`), versioned SQL migrations & ACID transactions |
| **Auth & Security** | NextAuth.js v4 (JWT), `bcryptjs` password hashing, `src/middleware.ts` route protection, OTP verification, `ownerId` IDOR isolation |
| **Integrations & Exports** | `grammy` (Telegram Bot), `pdfmake` (Settlement & Tax PDFs), `exceljs` & `papaparse` (Excel/CSV) |
| **Testing & Quality** | Vitest (unit & integration), Playwright (desktop & mobile E2E), ESLint, TypeScript |

---

## Key Engineering Highlights

- **Integer-Paise Financial Precision:** Stores all money as integer paise (`Int` in PostgreSQL) and parses inputs via exact decimal-string conversion (`rupeesToPaise`) to prevent floating-point rounding errors.
- **Multi-Owner Isolation (IDOR Protection):** Every service method and API route reads `ownerId` strictly from the authenticated server session (or linked Telegram user) and scopes every query to that owner.
- **Idempotent Monthly Billing:** Uses PostgreSQL **partial unique indexes** (`WHERE "otherChargeId" IS NULL` and `IS NOT NULL`) with transactional `P2002` handling so concurrent bill generation never creates duplicates.
- **Full Vacancy & Discharge Lifecycle:** Claiming a vacancy (`OCCUPIED → VACANT`) waives bills without overwriting original amounts; revoking restores exact statuses/amounts; tenant discharge (`VACATED → ENDED`) blocks re-onboarding until settlement is finalized.
- **Comprehensive Settlements:** Computes `Deposit/Advance Held − Unpaid Bills − Owner-Paid Unit Repairs`, creates `DEPOSIT_ADJUSTMENT` receipts, prevents double-deduction of recovered repairs, and tracks negative balances via `SettlementDue`.

---

## Application Modules

1. Dashboard · 2. Properties & Units · 3. Tenants & Onboarding · 4. Advance & Deposits · 5. Rent Management · 6. Water Billing · 7. Electricity & Charges · 8. Vacancy Register · 9. Assets & Audit · 10. Repairs & Maintenance · 11. Tenant Discharge · 12. Tax Receipts · 13. Import / Export · 14. Profile / Account · 15. Telegram Bot *(+ Admin Console)*

---

## Screenshots & Demo

- **Full Screen Recording (Demo Video):** [Watch / Download Demo Video (v1.0.0)](https://github.com/Srikanthvengence/owners-diary/releases/download/v1.0.0/deom.vid.mp4) · [View Releases Page](https://github.com/Srikanthvengence/owners-diary/releases)

### Desktop Views

| Login & Auth | Dashboard |
|---|---|
| ![Login](docs/media/login-desktop.png) | ![Dashboard](docs/media/dashboard-desktop.png) |

| Properties & Units | Tenants & Onboarding |
|---|---|
| ![Properties](docs/media/properties-desktop.png) | ![Tenants](docs/media/tenants-desktop.png) |

| Rent Management | Water Billing |
|---|---|
| ![Rent](docs/media/rent-desktop.png) | ![Water](docs/media/water-desktop.png) |

| Electricity & Charges | Repairs & Maintenance |
|---|---|
| ![Electricity](docs/media/electricity-desktop.png) | ![Maintenance](docs/media/maintenance-desktop.png) |

| Tenant Discharge (Settlement) | |
|---|---|
| ![Settlement](docs/media/settlement-desktop.png) | |

### Mobile Views (390px)

| Dashboard (Mobile) | Rent Management (Mobile) |
|---|---|
| <img src="docs/media/dashboard-mobile.png" width="320" alt="Dashboard Mobile" /> | <img src="docs/media/rent-mobile.png" width="320" alt="Rent Mobile" /> |
