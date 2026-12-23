import { describe, it, expect } from 'vitest';
import { BillStatus, IncomeType, TenancyStatus, UnitStatus } from '@prisma/client';
import { rupeesToPaise } from '@/lib/currency';
import { isEditableMonth } from '@/lib/date';
import { billBalancePaise, computeBillState } from '@/server/services/billing.service';
import { deriveUnitStatus } from '@/server/services/vacancy.service';

describe('G1: Exact decimal-string rupeesToPaise', () => {
  it('converts exact decimal strings without IEEE-754 drift', () => {
    expect(rupeesToPaise('1.1')).toBe(110);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('0.07')).toBe(7);
    expect(rupeesToPaise('₹ 25,000')).toBe(2500000);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
  });

  it('rejects >2 decimals, empty, negative, and non-numeric values', () => {
    expect(() => rupeesToPaise('1.234')).toThrow();
    expect(() => rupeesToPaise('')).toThrow();
    expect(() => rupeesToPaise('   ')).toThrow();
    expect(() => rupeesToPaise('-10')).toThrow();
    expect(() => rupeesToPaise(-5)).toThrow();
    expect(() => rupeesToPaise('abc')).toThrow();
  });
});

describe('B2: billBalancePaise ignores VACANT_WAIVED', () => {
  it('returns 0 for VACANT_WAIVED even when amountPaise is preserved', () => {
    expect(
      billBalancePaise({
        status: BillStatus.VACANT_WAIVED,
        amountPaise: 2400000,
        discountPaise: 0,
        receipts: [],
      })
    ).toBe(0);
  });

  it('computes remaining balance for UNPAID and PARTIAL bills', () => {
    expect(
      billBalancePaise({
        status: BillStatus.PARTIAL,
        amountPaise: 2400000,
        discountPaise: 100000,
        receipts: [{ amountPaise: 1000000 }],
      })
    ).toBe(1300000);
  });
});

describe('B5: isEditableMonth IST 6-month window', () => {
  it('handles 1 April, first/last day of month, and 31-day month boundaries', () => {
    // 2026-04-01 00:05 IST = 2026-03-31 18:35 UTC
    const apr1IST = new Date('2026-03-31T18:35:00.000Z');
    // Current month (Apr 2026) and 5 prior months (Nov 2025..Mar 2026) = 6 calendar months
    expect(isEditableMonth('2026-04-01', apr1IST)).toBe(true);
    expect(isEditableMonth('2025-11-01', apr1IST)).toBe(true);
    expect(isEditableMonth('2025-10-01', apr1IST)).toBe(false);

    // 31-day month: 2026-03-31 23:50 IST = 2026-03-31 18:20 UTC
    const mar31IST = new Date('2026-03-31T18:20:00.000Z');
    expect(isEditableMonth('2026-03-01', mar31IST)).toBe(true);
    expect(isEditableMonth('2025-10-01', mar31IST)).toBe(true);
    expect(isEditableMonth('2025-09-01', mar31IST)).toBe(false);
  });
});

describe('B8: computeBillState pure payment/discount/partial/overdue state', () => {
  const dueDate = new Date('2026-11-05T18:29:59.999Z');

  it('handles full payment -> PAID', () => {
    const res = computeBillState({
      billAmountPaise: 200000,
      alreadyReceivedPaise: 0,
      existingDiscountPaise: 0,
      paymentPaise: 200000,
      dueDate,
      status: BillStatus.UNPAID,
      now: new Date('2026-11-10T00:00:00.000Z'),
    });
    expect(res.newStatus).toBe(BillStatus.PAID);
    expect(res.balancePaise).toBe(0);
    expect(res.isOverdue).toBe(false);
  });

  it('handles partial payment -> PARTIAL and requires promisedDate', () => {
    expect(() =>
      computeBillState({
        billAmountPaise: 200000,
        alreadyReceivedPaise: 0,
        existingDiscountPaise: 0,
        paymentPaise: 50000,
        dueDate,
        status: BillStatus.UNPAID,
      })
    ).toThrow();

    const res = computeBillState({
      billAmountPaise: 200000,
      alreadyReceivedPaise: 0,
      existingDiscountPaise: 0,
      paymentPaise: 50000,
      promisedDate: new Date('2026-11-20T18:29:59.999Z'),
      dueDate,
      status: BillStatus.UNPAID,
      now: new Date('2026-11-15T00:00:00.000Z'),
    });
    expect(res.newStatus).toBe(BillStatus.PARTIAL);
    expect(res.balancePaise).toBe(150000);
    expect(res.isOverdue).toBe(false);
  });

  it('writes off shortfall when isDiscount=true -> PAID', () => {
    const res = computeBillState({
      billAmountPaise: 200000,
      alreadyReceivedPaise: 0,
      existingDiscountPaise: 0,
      paymentPaise: 180000,
      isDiscount: true,
      dueDate,
      status: BillStatus.UNPAID,
    });
    expect(res.newStatus).toBe(BillStatus.PAID);
    expect(res.newDiscount).toBe(20000);
    expect(res.balancePaise).toBe(0);
  });

  it('rejects overpayment', () => {
    expect(() =>
      computeBillState({
        billAmountPaise: 200000,
        alreadyReceivedPaise: 150000,
        existingDiscountPaise: 0,
        paymentPaise: 60000,
        dueDate,
        status: BillStatus.PARTIAL,
      })
    ).toThrow(/exceeds receivable/);
  });
});

describe('G5: deriveUnitStatus', () => {
  it('derives OCCUPIED, VACANT, and SELF_OCCUPIED deterministically', () => {
    expect(
      deriveUnitStatus(
        { status: UnitStatus.SELF_OCCUPIED, incomeType: IncomeType.SELF_OCCUPIED },
        []
      )
    ).toBe(UnitStatus.SELF_OCCUPIED);

    expect(
      deriveUnitStatus(
        { status: UnitStatus.VACANT, incomeType: IncomeType.RENT },
        [{ status: TenancyStatus.ACTIVE }]
      )
    ).toBe(UnitStatus.OCCUPIED);

    expect(
      deriveUnitStatus(
        { status: UnitStatus.OCCUPIED, incomeType: IncomeType.RENT },
        [{ status: TenancyStatus.VACATED }]
      )
    ).toBe(UnitStatus.VACANT);
  });
});
