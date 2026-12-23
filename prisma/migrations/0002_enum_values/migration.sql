-- Add new enum values in their own transaction before using them in DML
ALTER TYPE "TenancyStatus" ADD VALUE IF NOT EXISTS 'VACATED';
ALTER TYPE "PaymentMode" ADD VALUE IF NOT EXISTS 'DEPOSIT_ADJUSTMENT';

DO $$ BEGIN
    CREATE TYPE "VacancySource" AS ENUM ('RENT', 'WATER', 'DISCHARGE');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
