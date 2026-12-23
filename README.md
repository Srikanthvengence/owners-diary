# Owners Diary — Black Dog's

**True to Reality. Loyal to Your Finances.**  
A production-grade property, tenancy, billing, and financial ledger application for Indian landlords (Bengaluru-first).

---

## How to Run on Windows (One-Click Start)

### Prerequisites
1. **Node.js v20+ (LTS):** Download from [nodejs.org](https://nodejs.org/), run the installer, and keep default PATH options checked.
2. **Database:** Either **Docker Desktop for Windows** (running) or the bundled portable PostgreSQL automatically managed in `%LOCALAPPDATA%\OwnersDiary\pgsql` when Docker is not active.

### Start the App
Double-click **`start.bat`** (or run it from Command Prompt):
- `start.bat` — Starts PostgreSQL (Docker or bundled), runs migrations (seeds on first run), builds production bundle if needed, starts the web server on `http://localhost:3000` (plus the Telegram bot if `TELEGRAM_BOT_TOKEN` is set), and opens your browser.
- `start.bat dev` — Starts in Next.js development mode (`npm run dev`).
- `start.bat rebuild` — Forces a fresh `npm run build` before starting.

### Stop the App
Double-click **`stop.bat`** to stop the web/bot Node processes and stop the Docker/bundled PostgreSQL instance.

### Module Order
1. Dashboard · 2. Properties & Units · 3. Tenants & Onboarding · 4. Advance & Deposits · 5. Rent Management · 6. Water Billing · 7. Electricity & Charges · 8. Vacancy Register · 9. Assets & Audit · 10. Repairs & Maintenance · 11. Tenant Discharge · 12. Tax Receipts · 13. Import / Export · 14. Profile / Account · 15. Telegram Bot

### Source Archive
```bash
npm run pack:source # Creates dist/owners-diary-src.zip excluding node_modules, .next, and .env
```

---

## Manual / Linux / macOS Development

```bash
cp .env.example .env
docker compose up -d db
npm install
npx prisma generate
npx prisma migrate deploy
npm run seed
npm run dev
```

## Testing

```bash
npm run test        # Vitest unit tests
npx playwright test # Playwright E2E tests
npm run lint        # ESLint
npx tsc --noEmit    # TypeScript typecheck
```

## Screenshots & Demo

- **Walkthrough Video:** [demo-walkthrough.webm](docs/media/demo-walkthrough.webm) *(4.3 MB — you can also drag-and-drop this file into GitHub's README editor to embed an inline player)*

### Desktop Views

| Dashboard | Properties & Units |
|---|---|
| ![Dashboard](docs/media/dashboard-desktop.png) | ![Properties](docs/media/properties-desktop.png) |

| Tenants & Onboarding | Rent Management |
|---|---|
| ![Tenants](docs/media/tenants-desktop.png) | ![Rent](docs/media/rent-desktop.png) |

| Water Billing | Electricity & Charges |
|---|---|
| ![Water](docs/media/water-desktop.png) | ![Electricity](docs/media/electricity-desktop.png) |

| Repairs & Maintenance | Tenant Discharge (Settlement) |
|---|---|
| ![Maintenance](docs/media/maintenance-desktop.png) | ![Settlement](docs/media/settlement-desktop.png) |

### Mobile Views (390px)

| Dashboard (Mobile) | Rent Management (Mobile) |
|---|---|
| <img src="docs/media/dashboard-mobile.png" width="320" alt="Dashboard Mobile" /> | <img src="docs/media/rent-mobile.png" width="320" alt="Rent Mobile" /> |
