import { prisma } from '@/lib/prisma';
import { BillKind, BillStatus, ActionSource, TenancyStatus, VacancyStatus } from '@prisma/client';
import { normalizeMonth, clampDueDay, isEditableMonth } from '@/lib/date';
import { auditService } from './audit.service';

export interface EnterWaterReadingParams {
  ownerId: string;
  unitId: string;
  month: Date;
  currentReading: number;
  openingReading?: number;
  enteredBy: string;
  source?: ActionSource;
}

export function calculateWaterBillPaise(
  previousReading: number,
  currentReading: number,
  ratePaise: number
): { unitsConsumed: number; amountPaise: number } {
  if (currentReading < previousReading) {
    throw new Error(
      `Current reading (${currentReading}) cannot be less than previous reading (${previousReading})`
    );
  }
  if (ratePaise < 0) {
    throw new Error('Water rate cannot be negative');
  }
  const unitsConsumed = currentReading - previousReading;
  const amountPaise = Math.round(unitsConsumed * ratePaise);
  return { unitsConsumed, amountPaise };
}

export class WaterService {
  /**
   * Fetches the latest recorded reading from an earlier month for a unit.
   * Returns null if no earlier reading exists (B6).
   */
  async getPreviousReading(unitId: string, forMonth: Date): Promise<number | null> {
    const normalized = normalizeMonth(forMonth);

    const latest = await prisma.waterReading.findFirst({
      where: {
        unitId,
        month: { lt: normalized },
      },
      orderBy: { month: 'desc' },
    });

    if (latest) return latest.currentReading;

    // Also check if an opening reading was seeded/saved on this month itself
    const sameMonth = await prisma.waterReading.findUnique({
      where: { unitId_month: { unitId, month: normalized } },
    });
    return sameMonth ? sameMonth.previousReading : null;
  }

  /**
   * Enters or edits a water meter reading (within 6 months), calculates consumption in paise,
   * creates/updates the water bill, and cascade-recomputes any subsequent months' readings & bills.
   */
  async recordWaterReading(params: EnterWaterReadingParams) {
    const { ownerId, unitId, month, currentReading, openingReading, enteredBy, source } = params;
    const normalizedMonth = normalizeMonth(month);

    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
        include: {
          tenancies: {
            where: { status: TenancyStatus.ACTIVE },
            take: 1,
          },
          vacancyClaims: {
            where: { month: normalizedMonth, status: VacancyStatus.ACTIVE },
          },
        },
      });

      if (!unit) throw new Error('Not found');
      if (!unit.waterApplicable) throw new Error('Water billing is not applicable for this unit');

      const activeTenancy = unit.tenancies[0];
      if (!activeTenancy) throw new Error('Cannot bill water for a vacant unit without an active tenancy');

      // B5: Shared IST 6-month edit window
      if (!isEditableMonth(normalizedMonth)) {
        throw new Error('Readings older than 6 months are locked and read-only');
      }

      const isVacant = unit.vacancyClaims.length > 0;

      // B6: Require earlier reading or explicit openingReading
      const latestEarlier = await tx.waterReading.findFirst({
        where: { unitId, month: { lt: normalizedMonth } },
        orderBy: { month: 'desc' },
      });
      const existingSameMonth = await tx.waterReading.findUnique({
        where: { unitId_month: { unitId: unit.id, month: normalizedMonth } },
      });

      let previousReading: number;
      if (latestEarlier) {
        previousReading = latestEarlier.currentReading;
      } else if (openingReading !== undefined && openingReading !== null && Number.isFinite(openingReading)) {
        if (openingReading < 0) {
          throw new Error('Opening meter reading cannot be negative');
        }
        previousReading = openingReading;
      } else if (existingSameMonth) {
        previousReading = existingSameMonth.previousReading;
      } else {
        throw new Error('Enter the opening meter reading first');
      }

      const ratePaiseUsed = unit.waterRatePaise; // Snapshot unit's rate
      const calc = calculateWaterBillPaise(previousReading, currentReading, ratePaiseUsed);
      const amountPaise = calc.amountPaise;

      const reading = await tx.waterReading.upsert({
        where: {
          unitId_month: {
            unitId: unit.id,
            month: normalizedMonth,
          },
        },
        update: {
          previousReading,
          currentReading,
          unitsConsumed: calc.unitsConsumed,
          ratePaiseUsed,
          amountPaise,
        },
        create: {
          unitId: unit.id,
          month: normalizedMonth,
          previousReading,
          currentReading,
          unitsConsumed: calc.unitsConsumed,
          ratePaiseUsed,
          amountPaise,
        },
      });

      const year = normalizedMonth.getUTCFullYear();
      const monthIndex0 = normalizedMonth.getUTCMonth();
      const dueDate = clampDueDay(year, monthIndex0, unit.dueDay);

      // Safe findFirst + update/create (avoids PostgreSQL NULL composite unique issue)
      const existingBill = await tx.bill.findFirst({
        where: {
          unitId: unit.id,
          month: normalizedMonth,
          kind: BillKind.WATER,
          otherChargeId: null,
        },
        include: { receipts: true },
      });

      let bill;
      if (existingBill) {
        const paidPaise = existingBill.receipts.reduce((s, r) => s + r.amountPaise, 0);
        let nextStatus: BillStatus = BillStatus.UNPAID;
        if (isVacant) {
          nextStatus = BillStatus.VACANT_WAIVED;
        } else {
          const eff = Math.max(0, amountPaise - existingBill.discountPaise);
          if (paidPaise >= eff && amountPaise > 0) nextStatus = BillStatus.PAID;
          else if (paidPaise > 0) nextStatus = BillStatus.PARTIAL;
        }

        bill = await tx.bill.update({
          where: { id: existingBill.id },
          data: {
            amountPaise,
            dueDate,
            status: nextStatus,
          },
        });
      } else {
        bill = await tx.bill.create({
          data: {
            unitId: unit.id,
            tenancyId: activeTenancy.id,
            month: normalizedMonth,
            kind: BillKind.WATER,
            amountPaise,
            dueDate,
            status: isVacant ? BillStatus.VACANT_WAIVED : BillStatus.UNPAID,
          },
        });
      }

      // Cascade recompute later months if a past reading was edited
      const laterReadings = await tx.waterReading.findMany({
        where: { unitId: unit.id, month: { gt: normalizedMonth } },
        orderBy: { month: 'asc' },
      });

      let runningPrev = currentReading;
      for (const lr of laterReadings) {
        if (lr.currentReading < runningPrev) {
          throw new Error(
            `Updated reading (${runningPrev}) exceeds later month's reading (${lr.currentReading} in ${lr.month.toISOString().slice(0, 7)}).`
          );
        }
        const laterUnits = lr.currentReading - runningPrev;
        const laterAmount = Math.round(laterUnits * lr.ratePaiseUsed);
        await tx.waterReading.update({
          where: { id: lr.id },
          data: {
            previousReading: runningPrev,
            unitsConsumed: laterUnits,
            amountPaise: laterAmount,
          },
        });

        const laterBill = await tx.bill.findFirst({
          where: {
            unitId: unit.id,
            month: lr.month,
            kind: BillKind.WATER,
            otherChargeId: null,
          },
          include: { receipts: true },
        });
        if (laterBill && laterBill.status !== BillStatus.VACANT_WAIVED) {
          const paid = laterBill.receipts.reduce((s, r) => s + r.amountPaise, 0);
          const eff = Math.max(0, laterAmount - laterBill.discountPaise);
          const st =
            paid >= eff && laterAmount > 0
              ? BillStatus.PAID
              : paid > 0
              ? BillStatus.PARTIAL
              : BillStatus.UNPAID;
          await tx.bill.update({
            where: { id: laterBill.id },
            data: { amountPaise: laterAmount, status: st },
          });
        }
        runningPrev = lr.currentReading;
      }

      await auditService.log({
        userId: unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'ENTER_WATER_READING',
        entity: 'WaterReading',
        entityId: reading.id,
        after: {
          previousReading,
          currentReading,
          unitsConsumed: calc.unitsConsumed,
          ratePaiseUsed,
          amountPaise,
          enteredBy,
        },
      });

      return { reading, bill };
    });
  }
}

export const waterService = new WaterService();
