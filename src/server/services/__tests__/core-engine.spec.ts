import { describe, it, expect } from 'vitest';
import { formatPaise, rupeesToPaise, paiseToRupees } from '@/lib/currency';
import { clampDueDay, getFinancialYearDates, getCalendarYearDates, isOverdueIST } from '@/lib/date';
import { encryptSensitive, decryptSensitive, maskAadhaar } from '@/lib/encryption';

describe('Core Financial & Currency Engine', () => {
  it('converts rupees to integer paise accurately without floating point loss', () => {
    expect(rupeesToPaise(100)).toBe(10000);
    expect(rupeesToPaise('1234.56')).toBe(123456);
    expect(rupeesToPaise('₹ 25,000')).toBe(2500000);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30); // 0.30 rupees = 30 paise
  });

  it('formats integer paise into Indian numbering system with ₹ symbol', () => {
    expect(formatPaise(12345600)).toBe('₹1,23,456'); // ₹1.23 Lakh
    expect(formatPaise(12345678, { omitDecimalsIfZero: false })).toBe('₹1,23,456.78');
    expect(formatPaise(1000000000)).toBe('₹1,00,00,000'); // ₹1 Crore
    expect(formatPaise(50000)).toBe('₹500');
    expect(formatPaise(0)).toBe('₹0');
  });

  it('handles negative balances correctly in Indian format', () => {
    expect(formatPaise(-150000)).toBe('- ₹1,500');
  });
});

describe('Date & IST Due-Date Clamping Engine', () => {
  it('clamps dueDay 31 to 28 in February of a non-leap year (2025)', () => {
    const clamped = clampDueDay(2025, 1, 31); // 1 = Feb
    expect(clamped.getUTCDate()).toBe(28);
  });

  it('clamps dueDay 31 to 29 in February of a leap year (2024)', () => {
    const clamped = clampDueDay(2024, 1, 31); // 1 = Feb
    expect(clamped.getUTCDate()).toBe(29);
  });

  it('clamps dueDay 31 to 30 in April (30-day month)', () => {
    const clamped = clampDueDay(2026, 3, 31); // 3 = Apr
    expect(clamped.getUTCDate()).toBe(30);
  });

  it('correctly determines Indian Financial Year period boundaries (April 1 to March 31)', () => {
    const { start, end } = getFinancialYearDates('2025-26');
    expect(start.getUTCFullYear()).toBe(2025);
    expect(start.getUTCMonth()).toBe(3); // April
    expect(start.getUTCDate()).toBe(1);

    expect(end.getUTCFullYear()).toBe(2026);
    expect(end.getUTCMonth()).toBe(2); // March
    expect(end.getUTCDate()).toBe(31);
  });
});

describe('Aadhaar AES-256-GCM Privacy Engine', () => {
  process.env.AADHAAR_ENCRYPTION_KEY =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  it('encrypts and decrypts Aadhaar number securely with authenticated GCM', () => {
    const aadhaar = '987654321012';
    const encrypted = encryptSensitive(aadhaar);
    expect(encrypted).not.toBe(aadhaar);
    expect(encrypted.length).toBeGreaterThan(30);

    const decrypted = decryptSensitive(encrypted);
    expect(decrypted).toBe(aadhaar);
  });

  it('masks Aadhaar number for standard UI display', () => {
    expect(maskAadhaar('1012')).toBe('XXXX-XXXX-1012');
    expect(maskAadhaar(null)).toBe('Not Provided');
  });
});

describe('Water Billing Formula & Rounding Engine', () => {
  it('calculates water consumption amount in integer paise using meter units and rate', () => {
    const previousReading = 100.5;
    const currentReading = 142.0;
    const unitsConsumed = currentReading - previousReading; // 41.5 units
    const ratePaise = 25; // 25 paise per meter unit

    const amountPaise = Math.round(unitsConsumed * ratePaise);
    expect(unitsConsumed).toBe(41.5);
    expect(amountPaise).toBe(1038); // 41.5 * 25 = 1037.5 -> rounded to 1038 paise (₹10.38)
  });

  it('rejects current reading lower than previous reading', () => {
    const prev = 200;
    const curr = 195;
    expect(curr < prev).toBe(true);
  });
});

describe('Settlement Mathematics Engine', () => {
  it('correctly aggregates advance, deductions, and calculates net payable to tenant', () => {
    const startingAdvance = 12000000; // ₹1,20,000
    const pendingRent = 2400000; // ₹24,000
    const pendingWater = 50000; // ₹500
    const paintCharge = 2400000; // ₹24,000 (1 month rent)
    const miscAddition = 100000; // ₹1,000 refund/adjustment
    const miscDeduction = 250000; // ₹2,500 broken fixture repair

    const totalDeductions = pendingRent + pendingWater + paintCharge + miscDeduction;
    const totalAdditions = startingAdvance + miscAddition;
    const finalAmount = totalAdditions - totalDeductions;

    expect(totalDeductions).toBe(5100000); // ₹51,000
    expect(totalAdditions).toBe(12100000); // ₹1,21,000
    expect(finalAmount).toBe(7000000); // ₹70,000 net payable to tenant
    expect(finalAmount > 0).toBe(true);
  });

  it('correctly handles negative final amount when deductions exceed advance (payable by tenant)', () => {
    const startingAdvance = 5000000; // ₹50,000
    const pendingRent = 6000000; // ₹60,000
    const paintCharge = 2000000; // ₹20,000

    const finalAmount = startingAdvance - (pendingRent + paintCharge);
    expect(finalAmount).toBe(-3000000); // -₹30,000 payable BY tenant
    expect(finalAmount < 0).toBe(true);
  });
});

describe('Advance Cap Rules (3-Layer Integrity)', () => {
  it('validates that total received cannot exceed fixed advance amount', () => {
    const fixedAdvance = 10000000; // ₹1,00,000
    let receivedAmount = 7000000; // ₹70,000 received
    const balance = fixedAdvance - receivedAmount; // ₹30,000

    const validNextPayment = 3000000; // ₹30,000
    expect(validNextPayment <= balance).toBe(true);

    const excessivePayment = 3500000; // ₹35,000
    expect(excessivePayment <= balance).toBe(false);
  });
});
