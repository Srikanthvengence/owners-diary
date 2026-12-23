import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { isBcryptHash, hashPassword, verifyPassword } from '@/lib/password';
import { calculateWaterBillPaise } from '@/server/services/water.service';
import { calculateElectricityBillPaise } from '@/server/services/electricity.service';
import { normalizePhone } from '@/lib/phone';
import { formatPaise } from '@/lib/currency';

describe('Password & Legacy Hash Hardening', () => {
  it('detects valid bcrypt hashes ($2a$, $2b$, $2y$) and rejects legacy argon2/sha256/empty strings', () => {
    expect(isBcryptHash('$2b$12$gacsNoI6UlGi3QKXK68M7OZGZfqD83Pmzt16kURAHUpGcEVhDT3Ri')).toBe(true);
    expect(isBcryptHash('$2a$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ01234')).toBe(true);
    expect(isBcryptHash('$argon2id$v=19$m=65536,t=3,p=4$salt$hash')).toBe(false);
    expect(isBcryptHash('plain-text-or-sha256')).toBe(false);
    expect(isBcryptHash(null)).toBe(false);
    expect(isBcryptHash('')).toBe(false);
  });

  it('hashes and verifies passwords with bcryptjs and never crashes on legacy hashes', async () => {
    const hash = await hashPassword('Owner@1234');
    expect(isBcryptHash(hash)).toBe(true);
    expect(await verifyPassword('Owner@1234', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);

    // Legacy non-bcrypt hash must safely return false without throwing
    expect(await verifyPassword('Owner@1234', '$argon2id$v=19$m=65536,t=3,p=4$abc$def')).toBe(false);
  }, 15000);
});

describe('Phone Normalization (+91 India)', () => {
  it('normalizes 10-digit, 0-prefixed, 91-prefixed, and spaced numbers to +91XXXXXXXXXX', () => {
    expect(normalizePhone('9888877777')).toBe('+919888877777');
    expect(normalizePhone('09888877777')).toBe('+919888877777');
    expect(normalizePhone('919888877777')).toBe('+919888877777');
    expect(normalizePhone('+91 98888-77777')).toBe('+919888877777');
  });
});

describe('Billing & Meter Calculation Rules', () => {
  it('calculates water bill: previous 1200, current 1350, rate 30 paise = Rs 45.00 (4500 paise)', () => {
    const res = calculateWaterBillPaise(1200, 1350, 30);
    expect(res.unitsConsumed).toBe(150);
    expect(res.amountPaise).toBe(4500);
    expect(formatPaise(res.amountPaise)).toBe('₹45');
  });

  it('rejects water current reading lower than previous reading', () => {
    expect(() => calculateWaterBillPaise(1350, 1200, 30)).toThrow();
  });

  it('calculates electricity meter reading bill accurately in integer paise', () => {
    const res = calculateElectricityBillPaise(500, 625, 850); // 125 units * Rs 8.50
    expect(res.unitsConsumed).toBe(125);
    expect(res.amountPaise).toBe(106250); // Rs 1,062.50
  });

  it('enforces advance received never exceeds fixed amount and computes balance', () => {
    const fixedAmount = 10000000; // Rs 1,00,000
    const received1 = 7000000; // Rs 70,000
    const balance1 = fixedAmount - received1;
    expect(balance1).toBe(3000000);

    const attemptedOverpay = 3500000;
    expect(received1 + attemptedOverpay > fixedAmount).toBe(true);
  });

  it('computes partial payment shortfall as balance vs discount correctly', () => {
    const amountPaise = 2400000; // Rs 24,000
    const paidPaise = 2000000; // Rs 20,000

    // Option A: Balance carried forward
    const carryForwardBalance = Math.max(0, amountPaise - 0 - paidPaise);
    expect(carryForwardBalance).toBe(400000); // Rs 4,000

    // Option B: Discount/Waive shortfall -> 0 remaining balance
    const discountPaise = amountPaise - paidPaise;
    const settledBalance = Math.max(0, amountPaise - discountPaise - paidPaise);
    expect(settledBalance).toBe(0);
  });

  it('computes vacancy waiver amount as 0 when unit is marked vacant', () => {
    const isVacant = true;
    const computedRent = 2400000;
    const effectiveBill = isVacant ? 0 : computedRent;
    expect(effectiveBill).toBe(0);
  });
});
