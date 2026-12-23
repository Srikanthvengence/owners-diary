import { prisma } from '@/lib/prisma';
import { BillKind, BillStatus, ActionSource, TenancyStatus, VacancyStatus } from '@prisma/client';
import { normalizeMonth, clampDueDay, isEditableMonth } from '@/lib/date';
import { auditService } from './audit.service';

export function calculateElectricityBillPaise(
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
    throw new Error('Electricity rate cannot be negative');
  }
  const unitsConsumed = currentReading - previousReading;
  const amountPaise = Math.round(unitsConsumed * ratePaise);
  return { unitsConsumed, amountPaise };
}

export class ElectricityService {
  private assertWithin6Months(normalizedMonth: Date) {
    if (!isEditableMonth(normalizedMonth)) {
      throw new Error('Electricity bills older than 6 months are locked and read-only');
    }
  }

  private async upsertElectricityBill(
    tx: any,
    params: {
      unitId: string;
      tenancyId: string;
      month: Date;
      amountPaise: number;
      dueDate: Date;
      isVacant: boolean;
    }
  ) {
    const existing = await tx.bill.findFirst({
      where: {
        unitId: params.unitId,
        month: params.month,
        kind: BillKind.ELECTRICITY,
        otherChargeId: null,
      },
      include: { receipts: true },
    });

    const paidPaise = existing
      ? existing.receipts.reduce((s: number, r: any) => s + r.amountPaise, 0)
      : 0;

    let nextStatus: BillStatus = BillStatus.UNPAID;
    if (params.isVacant) {
      nextStatus = BillStatus.VACANT_WAIVED;
    } else if (existing) {
      const effectiveDue = Math.max(0, params.amountPaise - existing.discountPaise);
      if (paidPaise >= effectiveDue && params.amountPaise > 0) nextStatus = BillStatus.PAID;
      else if (paidPaise > 0) nextStatus = BillStatus.PARTIAL;
      else nextStatus = BillStatus.UNPAID;
    }

    if (existing) {
      return tx.bill.update({
        where: { id: existing.id },
        data: {
          amountPaise: params.amountPaise,
          dueDate: params.dueDate,
          status: nextStatus,
        },
      });
    }

    return tx.bill.create({
      data: {
        unitId: params.unitId,
        tenancyId: params.tenancyId,
        month: params.month,
        kind: BillKind.ELECTRICITY,
        amountPaise: params.amountPaise,
        dueDate: params.dueDate,
        status: nextStatus,
      },
    });
  }

  async updateUnitSettings(params: {
    ownerId: string;
    unitId: string;
    electricityBillingMethod?: 'MANUAL' | 'METER_READING';
    electricityRatePaise?: number;
    electricityDueDay?: number;
  }) {
    const unit = await prisma.unit.findFirst({
      where: { id: params.unitId, ownerId: params.ownerId, deletedAt: null },
    });
    if (!unit) throw new Error('Not found');

    return prisma.unit.update({
      where: { id: unit.id },
      data: {
        ...(params.electricityBillingMethod !== undefined
          ? { electricityBillingMethod: params.electricityBillingMethod }
          : {}),
        ...(params.electricityRatePaise !== undefined
          ? { electricityRatePaise: Math.max(0, params.electricityRatePaise) }
          : {}),
        ...(params.electricityDueDay !== undefined
          ? { electricityDueDay: Math.min(Math.max(1, params.electricityDueDay), 31) }
          : {}),
      },
    });
  }

  async getPreviousReading(unitId: string, forMonth: Date): Promise<number | null> {
    const normalized = normalizeMonth(forMonth);
    const latest = await prisma.electricityReading.findFirst({
      where: { unitId, month: { lt: normalized } },
      orderBy: { month: 'desc' },
    });
    if (latest) return latest.currentReading;

    const sameMonth = await prisma.electricityReading.findUnique({
      where: { unitId_month: { unitId, month: normalized } },
    });
    return sameMonth ? sameMonth.previousReading : null;
  }

  async recordBill(params: {
    ownerId: string;
    unitId: string;
    month: Date;
    amountPaise: number;
    dueDay?: number;
    enteredBy: string;
    source?: ActionSource;
  }) {
    const { ownerId, unitId, month, amountPaise, dueDay, enteredBy, source } = params;
    const normalizedMonth = normalizeMonth(month);

    if (amountPaise < 0) {
      throw new Error('Electricity bill amount cannot be negative');
    }
    this.assertWithin6Months(normalizedMonth);

    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
        include: {
          tenancies: { where: { status: TenancyStatus.ACTIVE }, take: 1 },
          vacancyClaims: { where: { month: normalizedMonth, status: VacancyStatus.ACTIVE } },
        },
      });

      if (!unit) throw new Error('Not found');
      const activeTenancy = unit.tenancies[0];
      if (!activeTenancy) {
        throw new Error('Cannot bill electricity for a vacant unit without an active tenancy');
      }

      const isVacant = unit.vacancyClaims.length > 0;
      const effectiveDueDay = dueDay || unit.electricityDueDay || 10;
      if (dueDay && dueDay !== unit.electricityDueDay) {
        await tx.unit.update({
          where: { id: unit.id },
          data: { electricityDueDay: Math.min(Math.max(1, dueDay), 31) },
        });
      }

      const dueDate = clampDueDay(
        normalizedMonth.getUTCFullYear(),
        normalizedMonth.getUTCMonth(),
        effectiveDueDay
      );

      const bill = await this.upsertElectricityBill(tx, {
        unitId: unit.id,
        tenancyId: activeTenancy.id,
        month: normalizedMonth,
        amountPaise,
        dueDate,
        isVacant,
      });

      await auditService.log({
        userId: unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'ENTER_ELECTRICITY_BILL',
        entity: 'Bill',
        entityId: bill.id,
        after: { amountPaise: bill.amountPaise, dueDate, enteredBy },
      });

      return { bill };
    });
  }

  async recordMeterReading(params: {
    ownerId: string;
    unitId: string;
    month: Date;
    currentReading: number;
    openingReading?: number;
    ratePaiseOverride?: number;
    dueDay?: number;
    enteredBy: string;
    source?: ActionSource;
  }) {
    const { ownerId, unitId, month, currentReading, openingReading, ratePaiseOverride, dueDay, enteredBy, source } = params;
    const normalizedMonth = normalizeMonth(month);
    this.assertWithin6Months(normalizedMonth);

    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
        include: {
          tenancies: { where: { status: TenancyStatus.ACTIVE }, take: 1 },
          vacancyClaims: { where: { month: normalizedMonth, status: VacancyStatus.ACTIVE } },
        },
      });

      if (!unit) throw new Error('Not found');
      const activeTenancy = unit.tenancies[0];
      if (!activeTenancy) {
        throw new Error('Cannot bill electricity for a vacant unit without an active tenancy');
      }

      const isVacant = unit.vacancyClaims.length > 0;
      const prevRecord = await tx.electricityReading.findFirst({
        where: { unitId, month: { lt: normalizedMonth } },
        orderBy: { month: 'desc' },
      });
      const existingSameMonth = await tx.electricityReading.findUnique({
        where: { unitId_month: { unitId: unit.id, month: normalizedMonth } },
      });

      let previousReading: number;
      if (prevRecord) {
        previousReading = prevRecord.currentReading;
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

      const ratePaiseUsed = ratePaiseOverride ?? unit.electricityRatePaise ?? 800;
      const calc = calculateElectricityBillPaise(previousReading, currentReading, ratePaiseUsed);
      const amountPaise = calc.amountPaise;

      const reading = await tx.electricityReading.upsert({
        where: { unitId_month: { unitId: unit.id, month: normalizedMonth } },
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

      const effectiveDueDay = dueDay || unit.electricityDueDay || 10;
      if (dueDay && dueDay !== unit.electricityDueDay) {
        await tx.unit.update({
          where: { id: unit.id },
          data: { electricityDueDay: Math.min(Math.max(1, dueDay), 31) },
        });
      }

      const dueDate = clampDueDay(
        normalizedMonth.getUTCFullYear(),
        normalizedMonth.getUTCMonth(),
        effectiveDueDay
      );

      const bill = await this.upsertElectricityBill(tx, {
        unitId: unit.id,
        tenancyId: activeTenancy.id,
        month: normalizedMonth,
        amountPaise,
        dueDate,
        isVacant,
      });

      // Cascade recalculate any later readings
      const laterReadings = await tx.electricityReading.findMany({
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
        await tx.electricityReading.update({
          where: { id: lr.id },
          data: {
            previousReading: runningPrev,
            unitsConsumed: laterUnits,
            amountPaise: laterAmount,
          },
        });
        await tx.bill.updateMany({
          where: {
            unitId: unit.id,
            month: lr.month,
            kind: BillKind.ELECTRICITY,
            status: { not: BillStatus.VACANT_WAIVED },
          },
          data: { amountPaise: laterAmount },
        });
        runningPrev = lr.currentReading;
      }

      await auditService.log({
        userId: unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'ENTER_ELECTRICITY_READING',
        entity: 'ElectricityReading',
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

export const electricityService = new ElectricityService();
