-- 1. Unit.vacantSince
ALTER TABLE "Unit" ADD COLUMN IF NOT EXISTS "vacantSince" TIMESTAMP(3);

-- 2. VacancyClaim extensions & backfill
ALTER TABLE "VacancyClaim" ADD COLUMN IF NOT EXISTS "effectiveMonth" TIMESTAMP(3);
ALTER TABLE "VacancyClaim" ADD COLUMN IF NOT EXISTS "source" "VacancySource" NOT NULL DEFAULT 'RENT';
ALTER TABLE "VacancyClaim" ADD COLUMN IF NOT EXISTS "settledAt" TIMESTAMP(3);

UPDATE "VacancyClaim" SET "effectiveMonth" = "month" WHERE "effectiveMonth" IS NULL;
ALTER TABLE "VacancyClaim" ALTER COLUMN "effectiveMonth" SET NOT NULL;

-- Backfill units & open tenancies for existing ACTIVE VacancyClaim rows
WITH latest_active_claims AS (
    SELECT DISTINCT ON ("unitId") "unitId", "effectiveMonth"
    FROM "VacancyClaim"
    WHERE "status" = 'ACTIVE'
    ORDER BY "unitId", "effectiveMonth" DESC
)
UPDATE "Unit" u
SET "status" = 'VACANT',
    "vacantSince" = COALESCE(u."vacantSince", lac."effectiveMonth")
FROM latest_active_claims lac
WHERE u."id" = lac."unitId"
  AND u."status" <> 'SELF_OCCUPIED';

WITH latest_active_claims AS (
    SELECT DISTINCT ON ("unitId") "unitId", "effectiveMonth"
    FROM "VacancyClaim"
    WHERE "status" = 'ACTIVE'
    ORDER BY "unitId", "effectiveMonth" DESC
)
UPDATE "Tenancy" t
SET "status" = 'VACATED',
    "endDate" = COALESCE(t."endDate", lac."effectiveMonth")
FROM latest_active_claims lac
WHERE t."unitId" = lac."unitId"
  AND t."status" = 'ACTIVE';

-- 3. Bill deduplication (preserve receipts) & partial unique indexes (B1)
DROP INDEX IF EXISTS "Bill_unitId_month_kind_otherChargeId_key";

-- Deduplicate bills where otherChargeId IS NULL
WITH ranked_null_bills AS (
    SELECT
        b."id",
        b."unitId",
        b."month",
        b."kind",
        FIRST_VALUE(b."id") OVER (
            PARTITION BY b."unitId", b."month", b."kind"
            ORDER BY (SELECT COUNT(*) FROM "Receipt" r WHERE r."billId" = b."id") DESC, b."createdAt" ASC, b."id" ASC
        ) AS keep_id
    FROM "Bill" b
    WHERE b."otherChargeId" IS NULL
)
UPDATE "Receipt" r
SET "billId" = rnb.keep_id
FROM ranked_null_bills rnb
WHERE r."billId" = rnb."id"
  AND rnb."id" <> rnb.keep_id;

WITH ranked_null_bills AS (
    SELECT
        b."id",
        FIRST_VALUE(b."id") OVER (
            PARTITION BY b."unitId", b."month", b."kind"
            ORDER BY (SELECT COUNT(*) FROM "Receipt" r WHERE r."billId" = b."id") DESC, b."createdAt" ASC, b."id" ASC
        ) AS keep_id
    FROM "Bill" b
    WHERE b."otherChargeId" IS NULL
)
DELETE FROM "Bill" b
USING ranked_null_bills rnb
WHERE b."id" = rnb."id"
  AND rnb."id" <> rnb.keep_id;

-- Deduplicate bills where otherChargeId IS NOT NULL
WITH ranked_charge_bills AS (
    SELECT
        b."id",
        FIRST_VALUE(b."id") OVER (
            PARTITION BY b."unitId", b."month", b."kind", b."otherChargeId"
            ORDER BY (SELECT COUNT(*) FROM "Receipt" r WHERE r."billId" = b."id") DESC, b."createdAt" ASC, b."id" ASC
        ) AS keep_id
    FROM "Bill" b
    WHERE b."otherChargeId" IS NOT NULL
)
UPDATE "Receipt" r
SET "billId" = rcb.keep_id
FROM ranked_charge_bills rcb
WHERE r."billId" = rcb."id"
  AND rcb."id" <> rcb.keep_id;

WITH ranked_charge_bills AS (
    SELECT
        b."id",
        FIRST_VALUE(b."id") OVER (
            PARTITION BY b."unitId", b."month", b."kind", b."otherChargeId"
            ORDER BY (SELECT COUNT(*) FROM "Receipt" r WHERE r."billId" = b."id") DESC, b."createdAt" ASC, b."id" ASC
        ) AS keep_id
    FROM "Bill" b
    WHERE b."otherChargeId" IS NOT NULL
)
DELETE FROM "Bill" b
USING ranked_charge_bills rcb
WHERE b."id" = rcb."id"
  AND rcb."id" <> rcb.keep_id;

CREATE INDEX IF NOT EXISTS "Bill_unitId_month_kind_idx" ON "Bill"("unitId", "month", "kind");
CREATE UNIQUE INDEX IF NOT EXISTS "Bill_unit_month_kind_null_charge_key" ON "Bill"("unitId", "month", "kind") WHERE "otherChargeId" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Bill_unit_month_kind_charge_key" ON "Bill"("unitId", "month", "kind", "otherChargeId") WHERE "otherChargeId" IS NOT NULL;

-- 4. Expense recovery link
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "recoveredInSettlementId" TEXT;
CREATE INDEX IF NOT EXISTS "Expense_recoveredInSettlementId_idx" ON "Expense"("recoveredInSettlementId");
DO $$ BEGIN
    ALTER TABLE "Expense" ADD CONSTRAINT "Expense_recoveredInSettlementId_fkey"
        FOREIGN KEY ("recoveredInSettlementId") REFERENCES "Settlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 5. SettlementDue model & Receipt link
CREATE TABLE IF NOT EXISTS "SettlementDue" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidPaise" INTEGER NOT NULL DEFAULT 0,
    "status" "BillStatus" NOT NULL DEFAULT 'UNPAID',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SettlementDue_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SettlementDue_settlementId_key" ON "SettlementDue"("settlementId");
CREATE INDEX IF NOT EXISTS "SettlementDue_ownerId_idx" ON "SettlementDue"("ownerId");
CREATE INDEX IF NOT EXISTS "SettlementDue_unitId_idx" ON "SettlementDue"("unitId");
CREATE INDEX IF NOT EXISTS "SettlementDue_tenantId_idx" ON "SettlementDue"("tenantId");
CREATE INDEX IF NOT EXISTS "SettlementDue_status_idx" ON "SettlementDue"("status");

DO $$ BEGIN
    ALTER TABLE "SettlementDue" ADD CONSTRAINT "SettlementDue_settlementId_fkey"
        FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Receipt" ADD COLUMN IF NOT EXISTS "settlementDueId" TEXT;
CREATE INDEX IF NOT EXISTS "Receipt_settlementDueId_idx" ON "Receipt"("settlementDueId");
DO $$ BEGIN
    ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_settlementDueId_fkey"
        FOREIGN KEY ("settlementDueId") REFERENCES "SettlementDue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 6. Case-insensitive unique indexes on AssetCatalog & ExpenseCategoryCatalog
WITH ranked_assets AS (
    SELECT "id", FIRST_VALUE("id") OVER (PARTITION BY "ownerId", LOWER("name") ORDER BY "createdAt" ASC, "id" ASC) AS keep_id
    FROM "AssetCatalog"
)
DELETE FROM "AssetCatalog" a
USING ranked_assets ra
WHERE a."id" = ra."id" AND ra."id" <> ra.keep_id;

WITH ranked_cats AS (
    SELECT "id", FIRST_VALUE("id") OVER (PARTITION BY "ownerId", LOWER("name") ORDER BY "createdAt" ASC, "id" ASC) AS keep_id
    FROM "ExpenseCategoryCatalog"
)
DELETE FROM "ExpenseCategoryCatalog" c
USING ranked_cats rc
WHERE c."id" = rc."id" AND rc."id" <> rc.keep_id;

CREATE UNIQUE INDEX IF NOT EXISTS "AssetCatalog_ownerId_lower_name_key" ON "AssetCatalog"("ownerId", LOWER("name"));
CREATE UNIQUE INDEX IF NOT EXISTS "ExpenseCategoryCatalog_ownerId_lower_name_key" ON "ExpenseCategoryCatalog"("ownerId", LOWER("name"));
