import { prisma } from '@/lib/prisma';
import {
  BillKind,
  BillStatus,
  PaymentMode,
  ActionSource,
  UnitStatus,
  IncomeType,
  TenancyStatus,
  Prisma,
} from '@prisma/client';
import { normalizeMonth, clampDueDay, isOverdueIST, isEditableMonth } from '@/lib/date';
import { auditService } from './audit.service';

export interface RecordPaymentParams {
  ownerId: string;
  billId?: string;
  advanceRecordId?: string;
  amountPaise: number;
  date?: Date;
  mode: PaymentMode;
  note?: string;
  enteredBy: string;
  source?: ActionSource;
  promisedDate?: Date; // Required if partial payment
  isDiscount?: boolean; // For water/other bills: write off remaining shortfall
  idempotencyKey?: string;
}

/**
 * B2: Returns remaining balance in paise for a bill.
 * A VACANT_WAIVED bill always contributes 0 to balances, previous dues, and totals.
 */
export function billBalancePaise(bill: {
  status: BillStatus;
  amountPaise: number;
  discountPaise?: number;
  receipts?: { amountPaise: number }[];
  receivedPaise?: number;
}): number {
  if (bill.status === BillStatus.VACANT_WAIVED) return 0;
  const received =
    bill.receivedPaise ??
    (bill.receipts ? bill.receipts.reduce((sum, r) => sum + r.amountPaise, 0) : 0);
  const discount = bill.discountPaise ?? 0;
  return Math.max(0, bill.amountPaise - received - discount);
}

/**
 * Recomputes bill status from receipts and discount (used on vacancy revoke or bill edit).
 */
export function recomputeBillStatus(
  amountPaise: number,
  receivedPaise: number,
  discountPaise: number = 0
): BillStatus {
  if (receivedPaise + discountPaise >= amountPaise) {
    return BillStatus.PAID;
  }
  if (receivedPaise > 0) {
    return BillStatus.PARTIAL;
  }
  return BillStatus.UNPAID;
}

export interface ComputeBillStateInput {
  billAmountPaise: number;
  alreadyReceivedPaise: number;
  existingDiscountPaise: number;
  paymentPaise: number;
  isDiscount?: boolean;
  promisedDate?: Date | null;
  dueDate: Date;
  status: BillStatus;
  now?: Date;
}

/**
 * B8: Pure state-machine for bill payment, discount, partial, overpayment, and overdue evaluation.
 */
export function computeBillState(input: ComputeBillStateInput) {
  if (input.status === BillStatus.VACANT_WAIVED) {
    throw new Error('Cannot record payment on a vacancy-waived bill');
  }
  if (!Number.isFinite(input.paymentPaise) || input.paymentPaise <= 0) {
    throw new Error('Payment amount must be greater than zero');
  }

  const receivable = Math.max(
    0,
    input.billAmountPaise - input.alreadyReceivedPaise - input.existingDiscountPaise
  );

  if (input.paymentPaise > receivable) {
    throw new Error(
      `Payment of ₹${(input.paymentPaise / 100).toFixed(2)} exceeds receivable balance of ₹${(receivable / 100).toFixed(2)}. Overpayment is not allowed.`
    );
  }

  const newTotalReceived = input.alreadyReceivedPaise + input.paymentPaise;
  let newDiscount = input.existingDiscountPaise;
  let newStatus: BillStatus;

  if (input.isDiscount && newTotalReceived < input.billAmountPaise) {
    newDiscount = input.billAmountPaise - newTotalReceived;
    newStatus = BillStatus.PAID;
  } else if (newTotalReceived >= input.billAmountPaise - newDiscount) {
    newStatus = BillStatus.PAID;
  } else {
    newStatus = BillStatus.PARTIAL;
    if (!input.promisedDate) {
      throw new Error('Next promised due date is required for partial payments');
    }
  }

  const balancePaise = Math.max(0, input.billAmountPaise - newTotalReceived - newDiscount);
  const effectiveDue =
    newStatus === BillStatus.PARTIAL && input.promisedDate ? input.promisedDate : input.dueDate;
  const isOverdue =
    newStatus !== BillStatus.PAID && (input.now ?? new Date()).getTime() > effectiveDue.getTime();

  return {
    newTotalReceived,
    newDiscount,
    newStatus,
    balancePaise,
    isOverdue,
  };
}

export class BillingService {
  /**
   * Generates monthly bills for a given month (YYYY-MM-01) for all active RENT tenancies of an owner.
   * Safe to run multiple times (idempotent - skips existing bill rows).
   */
  async generateMonthlyBills(ownerId: string, month: Date) {
    const normalizedMonth = normalizeMonth(month);
    const year = normalizedMonth.getUTCFullYear();
    const monthIndex0 = normalizedMonth.getUTCMonth();

    // 1. Fetch all active units of this owner
    const units = await prisma.unit.findMany({
      where: {
        ownerId,
        deletedAt: null,
        status: UnitStatus.OCCUPIED,
        incomeType: IncomeType.RENT,
      },
      include: {
        tenancies: {
          where: { status: TenancyStatus.ACTIVE },
          take: 1,
        },
        otherCharges: true,
        vacancyClaims: {
          where: {
            month: normalizedMonth,
            status: 'ACTIVE',
          },
        },
      },
    });

    const generatedBills = [];

    for (const unit of units) {
      const activeTenancy = unit.tenancies[0];
      if (!activeTenancy) continue; // No tenant currently allotted

      // If vacancy is claimed for this month, skip bill generation (income = 0)
      if (unit.vacancyClaims.length > 0) continue;

      const dueDate = clampDueDay(year, monthIndex0, unit.dueDay);

      // Rent Bill (B1: findFirst with otherChargeId: null + transaction + P2002 idempotent handling)
      const rentBill = await this.createBillIdempotent({
        unitId: unit.id,
        tenancyId: activeTenancy.id,
        month: normalizedMonth,
        kind: BillKind.RENT,
        otherChargeId: null,
        amountPaise: activeTenancy.agreedRentPaise || unit.fixedRent,
        dueDate,
      });
      if (rentBill) generatedBills.push(rentBill);

      // Other recurring fixed charges
      for (const charge of unit.otherCharges) {
        if (!charge.recurring) continue;

        const chargeBill = await this.createBillIdempotent({
          unitId: unit.id,
          tenancyId: activeTenancy.id,
          month: normalizedMonth,
          kind: BillKind.OTHER,
          otherChargeId: charge.id,
          amountPaise: charge.amountPaise,
          dueDate,
        });
        if (chargeBill) generatedBills.push(chargeBill);
      }
    }

    return generatedBills;
  }

  /**
   * Idempotently creates a bill inside a transaction, safely ignoring P2002 unique violations
   * from concurrent generation requests.
   */
  private async createBillIdempotent(input: {
    unitId: string;
    tenancyId: string;
    month: Date;
    kind: BillKind;
    otherChargeId: string | null;
    amountPaise: number;
    dueDate: Date;
  }) {
    try {
      return await prisma.$transaction(async (tx) => {
        const existing = await tx.bill.findFirst({
          where: {
            unitId: input.unitId,
            month: input.month,
            kind: input.kind,
            otherChargeId: input.otherChargeId,
          },
        });
        if (existing) return null;

        return tx.bill.create({
          data: {
            unitId: input.unitId,
            tenancyId: input.tenancyId,
            month: input.month,
            kind: input.kind,
            otherChargeId: input.otherChargeId,
            amountPaise: input.amountPaise,
            dueDate: input.dueDate,
            status: BillStatus.UNPAID,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Universal "Amount Received" handler for any Bill (Rent, Water, Electricity, Other).
   * Strict business rules:
   * 1. Reject overpayments (amount > receivable)
   * 2. Full payment -> PAID (green card)
   * 3. Partial payment -> PARTIAL (reddish card, requires next due date)
   * 4. Discount option -> shortfall written off as discountPaise, status becomes PAID
   */
  async recordBillPayment(params: RecordPaymentParams) {
    const {
      ownerId,
      billId,
      amountPaise,
      date = new Date(),
      mode,
      note,
      enteredBy,
      source,
      promisedDate,
      isDiscount,
      idempotencyKey,
    } = params;

    if (!billId) throw new Error('Not found');
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }

    return prisma.$transaction(async (tx) => {
      // Idempotency check for Telegram or duplicate network submissions
      if (idempotencyKey) {
        const existingReceipt = await tx.receipt.findUnique({
          where: { idempotencyKey },
        });
        if (existingReceipt) return existingReceipt;
      }

      const bill = await tx.bill.findFirst({
        where: {
          id: billId,
          unit: { ownerId },
        },
        include: {
          receipts: true,
          unit: true,
        },
      });

      if (!bill) throw new Error('Not found');

      // B5: Shared IST 6-month edit window check
      if (!isEditableMonth(bill.month)) {
        throw new Error('Billing records older than 6 months are locked and read-only');
      }

      const alreadyReceived = bill.receipts.reduce((sum, r) => sum + r.amountPaise, 0);
      const state = computeBillState({
        billAmountPaise: bill.amountPaise,
        alreadyReceivedPaise: alreadyReceived,
        existingDiscountPaise: bill.discountPaise,
        paymentPaise: amountPaise,
        isDiscount,
        promisedDate: promisedDate || bill.promisedDate,
        dueDate: bill.dueDate,
        status: bill.status,
      });

      // Create Receipt
      const receipt = await tx.receipt.create({
        data: {
          billId: bill.id,
          amountPaise,
          date,
          mode,
          note,
          enteredBy,
          source: source || ActionSource.WEB,
          idempotencyKey,
        },
      });

      // Update Bill
      await tx.bill.update({
        where: { id: bill.id },
        data: {
          status: state.newStatus,
          promisedDate: promisedDate || bill.promisedDate,
          discountPaise: state.newDiscount,
        },
      });

      // Audit Log
      await auditService.log({
        userId: bill.unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'RECORD_BILL_PAYMENT',
        entity: 'Bill',
        entityId: bill.id,
        before: { status: bill.status, alreadyReceived },
        after: { status: state.newStatus, amountPaid: amountPaise, totalReceived: state.newTotalReceived },
      });

      return receipt;
    });
  }

  /**
   * Calculates ledger breakdown for a unit for a given month:
   * - Previous unpaid dues (carried forward from earlier bill rows)
   * - This month's bill
   * - Total payable
   * - Received
   * - Balance
   */
  async getUnitLedgerForMonth(unitId: string, month: Date, kind: BillKind) {
    const normalizedMonth = normalizeMonth(month);

    // Current month bill
    const currentBill = await prisma.bill.findFirst({
      where: {
        unitId,
        month: normalizedMonth,
        kind,
      },
      include: { receipts: true },
    });

    // Previous unpaid bills (older months)
    const previousUnpaidBills = await prisma.bill.findMany({
      where: {
        unitId,
        month: { lt: normalizedMonth },
        kind,
        status: { in: [BillStatus.UNPAID, BillStatus.PARTIAL] },
      },
      include: { receipts: true },
    });

    let previousDuesPaise = 0;
    for (const pb of previousUnpaidBills) {
      previousDuesPaise += billBalancePaise(pb);
    }

    const isWaived = currentBill?.status === BillStatus.VACANT_WAIVED;
    const currentBillAmount = isWaived ? 0 : (currentBill?.amountPaise || 0);
    const currentReceived = currentBill?.receipts.reduce((sum, r) => sum + r.amountPaise, 0) || 0;
    const currentBalance = currentBill ? billBalancePaise(currentBill) : 0;

    const totalPayable = previousDuesPaise + currentBalance;

    return {
      currentBill,
      thisMonthBillPaise: currentBillAmount,
      previousDuesPaise,
      totalPayablePaise: totalPayable,
      receivedPaise: currentReceived,
      balancePaise: currentBalance,
      isOverdue: currentBill && !isWaived && currentBill.status !== BillStatus.PAID
        ? isOverdueIST(currentBill.dueDate, currentBill.promisedDate)
        : false,
    };
  }

  /**
   * 12-Month tracker for a unit:
   * Returns last 12 calendar months with payment status (tick/cross/yellow dot).
   */
  async get12MonthTracker(unitId: string, kind: BillKind = BillKind.RENT) {
    const now = new Date();
    const tracker = [];

    for (let i = 11; i >= 0; i--) {
      const targetMonth = normalizeMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)));

      const bill = await prisma.bill.findFirst({
        where: {
          unitId,
          month: targetMonth,
          kind,
        },
        include: { receipts: true },
      });

      const vacancy = await prisma.vacancyClaim.findUnique({
        where: {
          unitId_month: {
            unitId,
            month: targetMonth,
          },
        },
      });

      let statusMarker: 'PAID' | 'OVERDUE' | 'PARTIAL' | 'VACANT' | 'UNPAID' | 'EMPTY' = 'EMPTY';

      if (vacancy && vacancy.status === 'ACTIVE') {
        statusMarker = 'VACANT'; // Yellow dot
      } else if (bill) {
        if (bill.status === BillStatus.PAID) {
          statusMarker = 'PAID'; // Tick
        } else if (bill.status === BillStatus.PARTIAL) {
          statusMarker = 'PARTIAL'; // Reddish
        } else if (isOverdueIST(bill.dueDate, bill.promisedDate)) {
          statusMarker = 'OVERDUE'; // Cross
        } else {
          statusMarker = 'UNPAID';
        }
      }

      tracker.push({
        month: targetMonth,
        monthLabel: targetMonth.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        bill,
        statusMarker,
      });
    }

    return tracker;
  }
}

export const billingService = new BillingService();
