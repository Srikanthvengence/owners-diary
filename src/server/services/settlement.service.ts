import { prisma } from '@/lib/prisma';
import {
  SettlementStatus,
  TenancyStatus,
  UnitStatus,
  ActionSource,
  BillStatus,
  PaidBy,
  PaymentMode,
  VacancyStatus,
} from '@prisma/client';
import { auditService } from './audit.service';
import { billBalancePaise, recomputeBillStatus } from './billing.service';

export interface SettlementLineItem {
  id: string;
  category:
    | 'STARTING_ADVANCE'
    | 'PENDING_DUES'
    | 'REPAIR_RECOVERY'
    | 'PAINT_CHARGE'
    | 'MISC_DEDUCTION'
    | 'MISC_ADDITION';
  description: string;
  amountPaise: number;
  isDeduction: boolean;
  billId?: string;
  expenseId?: string;
}

export interface CalculateSettlementResult {
  tenancyId: string;
  tenantName: string;
  unitCode: string;
  startDate: Date;
  tenancy: unknown;
  unit: unknown;
  tenant: unknown;
  startingAdvancePaise: number;
  lineItems: SettlementLineItem[];
  totalAdvanceReceived: number;
  totalDeductions: number;
  finalAmount: number; // positive = payable to tenant; negative = payable by tenant
  isPayableToTenant: boolean;
}

export class SettlementService {
  /**
   * Calculates settlement draft by aggregating active or vacated tenancy advance,
   * unpaid/partial bills (excluding VACANT_WAIVED), and recoverable owner-paid unit repairs.
   */
  async calculateSettlement(ownerId: string, unitId: string): Promise<CalculateSettlementResult> {
    if (!unitId) throw new Error('Not found');

    const unit = await prisma.unit.findFirst({
      where: { id: unitId, ownerId, deletedAt: null },
      include: {
        property: true,
        tenancies: {
          where: { status: { in: [TenancyStatus.ACTIVE, TenancyStatus.VACATED] } },
          orderBy: { createdAt: 'desc' },
          include: {
            tenant: true,
            advanceRecords: {
              include: { receipts: true },
            },
            bills: {
              where: {
                status: { in: [BillStatus.UNPAID, BillStatus.PARTIAL] },
              },
              include: { receipts: true },
              orderBy: { month: 'asc' },
            },
          },
          take: 1,
        },
      },
    });

    if (!unit) throw new Error('Not found');
    const tenancy = unit.tenancies[0];
    if (!tenancy) throw new Error('No active or vacated tenancy found on this unit to settle');

    // 1. Starting amount: Advance / Lease deposit received
    const totalAdvanceReceived = tenancy.advanceRecords.reduce(
      (sum, ar) => sum + ar.receipts.reduce((s, r) => s + r.amountPaise, 0),
      0
    );
    const depositKind = tenancy.advanceRecords[0]?.kind || 'ADVANCE';

    const lineItems: SettlementLineItem[] = [
      {
        id: 'start-advance',
        category: 'STARTING_ADVANCE',
        description: `Refundable Security Deposit / Advance Received (${depositKind})`,
        amountPaise: totalAdvanceReceived,
        isDeduction: false,
      },
    ];

    let totalDeductions = 0;

    // 2. Subtract all pending rent, water, electricity, and other charges (B2: billBalancePaise ignores VACANT_WAIVED)
    for (const b of tenancy.bills) {
      const balance = billBalancePaise(b);
      if (balance > 0) {
        const monthStr = b.month.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
        lineItems.push({
          id: `due-${b.id}`,
          category: 'PENDING_DUES',
          description: `Unpaid ${b.kind} Dues (${monthStr})`,
          amountPaise: balance,
          isDeduction: true,
          billId: b.id,
        });
        totalDeductions += balance;
      }
    }

    // 3. G4: Recoverable owner-paid unit-level repairs during tenancy (excludes tenant-paid & property-level)
    const recoverableRepairs = await prisma.expense.findMany({
      where: {
        ownerId,
        unitId: unit.id,
        deletedAt: null,
        paidBy: PaidBy.OWNER,
        recoveredInSettlementId: null,
        date: { gte: tenancy.startDate },
      },
      orderBy: { date: 'asc' },
    });

    for (const rep of recoverableRepairs) {
      lineItems.push({
        id: `repair-${rep.id}`,
        category: 'REPAIR_RECOVERY',
        description: `Unit Repair (${rep.category}): ${rep.description}`,
        amountPaise: rep.amountPaise,
        isDeduction: true,
        expenseId: rep.id,
      });
      totalDeductions += rep.amountPaise;
    }

    // 4. Default Painting charge = 1 month's fixed rent (or 0 if lease/no fixed rent)
    const defaultPaintCharge = unit.fixedRent || 0;
    if (defaultPaintCharge > 0) {
      lineItems.push({
        id: 'paint-charge',
        category: 'PAINT_CHARGE',
        description: 'Repainting & Deep Cleaning Deduction (Standard 1 Month)',
        amountPaise: defaultPaintCharge,
        isDeduction: true,
      });
      totalDeductions += defaultPaintCharge;
    }

    const finalAmount = totalAdvanceReceived - totalDeductions;
    const isPayableToTenant = finalAmount >= 0;

    return {
      tenancyId: tenancy.id,
      tenantName: tenancy.tenant.name,
      unitCode: unit.unitId,
      startDate: tenancy.startDate,
      tenancy,
      unit,
      tenant: tenancy.tenant,
      startingAdvancePaise: totalAdvanceReceived,
      lineItems,
      totalAdvanceReceived,
      totalDeductions,
      finalAmount,
      isPayableToTenant,
    };
  }

  /**
   * Finalizes the settlement (G4 + G5):
   * - Verifies tenancy ownership (A1)
   * - Creates DEPOSIT_ADJUSTMENT receipts for deducted bills & marks bills PAID/PARTIAL
   * - Marks recovered expenses with recoveredInSettlementId
   * - Creates SettlementDue if finalAmount < 0 (tenant owes owner)
   * - Ends tenancy (ENDED), marks unit VACANT, marks active VacancyClaim settledAt
   */
  async finalizeSettlement(params: {
    ownerId: string;
    tenancyId: string;
    lineItems: SettlementLineItem[];
    enteredBy: string;
    source?: ActionSource;
  }) {
    const { ownerId, tenancyId, lineItems, enteredBy, source } = params;
    if (!tenancyId) throw new Error('Not found');

    return prisma.$transaction(async (tx) => {
      const tenancy = await tx.tenancy.findFirst({
        where: {
          id: tenancyId,
          unit: { ownerId },
        },
        include: {
          unit: true,
          bills: { include: { receipts: true } },
        },
      });

      if (!tenancy) throw new Error('Not found');
      if (tenancy.status === TenancyStatus.ENDED) {
        throw new Error('This tenancy has already been ended');
      }

      let totalAdvance = 0;
      let totalDeductions = 0;

      for (const item of lineItems) {
        const amt = Math.max(0, Math.round(Number(item.amountPaise) || 0));
        if (!item.isDeduction) {
          totalAdvance += amt;
        } else {
          totalDeductions += amt;
        }
      }

      const finalAmount = totalAdvance - totalDeductions;
      const isPayableToTenant = finalAmount >= 0;
      const now = new Date();

      // 1. Create or update Settlement
      const settlement = await tx.settlement.upsert({
        where: { tenancyId: tenancy.id },
        update: {
          lines: JSON.parse(JSON.stringify(lineItems)),
          totalAdvanceReceived: totalAdvance,
          totalDeductions,
          finalAmount,
          isPayableToTenant,
          status: SettlementStatus.FINAL,
          finalizedAt: now,
        },
        create: {
          tenancyId: tenancy.id,
          lines: JSON.parse(JSON.stringify(lineItems)),
          totalAdvanceReceived: totalAdvance,
          totalDeductions,
          finalAmount,
          isPayableToTenant,
          status: SettlementStatus.FINAL,
          finalizedAt: now,
        },
      });

      // 2. G4: Settle deducted bills via DEPOSIT_ADJUSTMENT receipts (up to available deposit)
      let remainingDeposit = totalAdvance;
      for (const item of lineItems) {
        if (!item.isDeduction || !item.billId || remainingDeposit <= 0) continue;
        const bill = tenancy.bills.find((b) => b.id === item.billId);
        if (!bill) continue;
        const bal = billBalancePaise(bill);
        if (bal <= 0) continue;

        const adjustPaise = Math.min(bal, item.amountPaise, remainingDeposit);
        if (adjustPaise > 0) {
          await tx.receipt.create({
            data: {
              billId: bill.id,
              amountPaise: adjustPaise,
              date: now,
              mode: PaymentMode.DEPOSIT_ADJUSTMENT,
              note: 'Adjusted from security deposit at settlement',
              enteredBy,
              source: source || ActionSource.WEB,
            },
          });
          const alreadyReceived = bill.receipts.reduce((s, r) => s + r.amountPaise, 0);
          const newStatus = recomputeBillStatus(bill.amountPaise, alreadyReceived + adjustPaise, bill.discountPaise);
          await tx.bill.update({
            where: { id: bill.id },
            data: { status: newStatus },
          });
          remainingDeposit -= adjustPaise;
        }
      }

      // 3. G4: Mark included owner-paid unit repairs as recovered in this settlement
      const recoveredIds = lineItems
        .filter((i) => i.isDeduction && i.category === 'REPAIR_RECOVERY' && i.expenseId)
        .map((i) => i.expenseId as string);

      if (recoveredIds.length > 0) {
        await tx.expense.updateMany({
          where: {
            id: { in: recoveredIds },
            ownerId,
            unitId: tenancy.unitId,
            paidBy: PaidBy.OWNER,
            deletedAt: null,
            recoveredInSettlementId: null,
          },
          data: {
            recoveredInSettlementId: settlement.id,
          },
        });
      }

      // 4. G4: Create SettlementDue if finalAmount < 0 (tenant owes balance to owner)
      if (finalAmount < 0) {
        await tx.settlementDue.upsert({
          where: { settlementId: settlement.id },
          update: {
            amountPaise: Math.abs(finalAmount),
            status: BillStatus.UNPAID,
          },
          create: {
            ownerId,
            settlementId: settlement.id,
            tenancyId: tenancy.id,
            unitId: tenancy.unitId,
            tenantId: tenancy.tenantId,
            amountPaise: Math.abs(finalAmount),
            paidPaise: 0,
            status: BillStatus.UNPAID,
            dueDate: now,
          },
        });
      }

      // 5. End tenancy
      await tx.tenancy.update({
        where: { id: tenancy.id },
        data: {
          status: TenancyStatus.ENDED,
          endDate: tenancy.endDate ?? now,
        },
      });

      // 6. Mark Unit as VACANT
      await tx.unit.update({
        where: { id: tenancy.unitId },
        data: {
          status: UnitStatus.VACANT,
          vacantSince: tenancy.unit.vacantSince ?? now,
        },
      });

      // 7. G5: Mark any active VacancyClaim on this unit as settled
      await tx.vacancyClaim.updateMany({
        where: {
          unitId: tenancy.unitId,
          status: VacancyStatus.ACTIVE,
          settledAt: null,
        },
        data: {
          settledAt: now,
        },
      });

      // Audit Log
      await auditService.log({
        userId: ownerId,
        source: source || ActionSource.WEB,
        action: 'FINALIZE_SETTLEMENT',
        entity: 'Settlement',
        entityId: settlement.id,
        after: {
          tenancyId: tenancy.id,
          unitId: tenancy.unitId,
          finalAmount,
          isPayableToTenant,
          recoveredExpenseCount: recoveredIds.length,
        },
      });

      return settlement;
    });
  }

  /**
   * Records collection of an outstanding SettlementDue (when tenant owed money after deposit adjustment).
   */
  async recordSettlementDuePayment(params: {
    ownerId: string;
    settlementDueId: string;
    amountPaise: number;
    mode: PaymentMode;
    enteredBy: string;
    note?: string;
    source?: ActionSource;
  }) {
    const { ownerId, settlementDueId, amountPaise, mode, enteredBy, note, source } = params;
    if (!settlementDueId) throw new Error('Not found');
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }

    return prisma.$transaction(async (tx) => {
      const due = await tx.settlementDue.findFirst({
        where: { id: settlementDueId, ownerId },
      });
      if (!due) throw new Error('Not found');

      const remaining = due.amountPaise - due.paidPaise;
      if (amountPaise > remaining) {
        throw new Error(`Payment exceeds remaining settlement due of ₹${(remaining / 100).toFixed(2)}`);
      }

      const receipt = await tx.receipt.create({
        data: {
          settlementDueId: due.id,
          amountPaise,
          date: new Date(),
          mode,
          note: note || 'Settlement balance payment',
          enteredBy,
          source: source || ActionSource.WEB,
        },
      });

      const newPaid = due.paidPaise + amountPaise;
      const newStatus = newPaid >= due.amountPaise ? BillStatus.PAID : BillStatus.PARTIAL;
      await tx.settlementDue.update({
        where: { id: due.id },
        data: { paidPaise: newPaid, status: newStatus },
      });

      return receipt;
    });
  }

  async listSettlementDues(ownerId: string) {
    return prisma.settlementDue.findMany({
      where: { ownerId, status: { in: [BillStatus.UNPAID, BillStatus.PARTIAL] } },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const settlementService = new SettlementService();
