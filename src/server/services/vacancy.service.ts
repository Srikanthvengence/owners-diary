import { prisma } from '@/lib/prisma';
import {
  BillKind,
  BillStatus,
  VacancyStatus,
  VacancySource,
  UnitStatus,
  IncomeType,
  TenancyStatus,
  ActionSource,
} from '@prisma/client';
import { normalizeMonth, clampDueDay, isEditableMonth } from '@/lib/date';
import { recomputeBillStatus } from './billing.service';
import { auditService } from './audit.service';

export interface ClaimVacancyParams {
  ownerId: string;
  unitId: string;
  month: Date;
  effectiveMonth?: Date;
  vacancySource?: VacancySource;
  reason?: string;
  enteredBy: string;
  source?: ActionSource;
}

/**
 * G5: Pure status derivation from unit type and active tenancies.
 */
export function deriveUnitStatus(
  unit: { status: UnitStatus; incomeType: IncomeType },
  tenancies: { status: TenancyStatus }[]
): UnitStatus {
  if (unit.incomeType === IncomeType.SELF_OCCUPIED || unit.status === UnitStatus.SELF_OCCUPIED) {
    return UnitStatus.SELF_OCCUPIED;
  }
  if (tenancies.some((t) => t.status === TenancyStatus.ACTIVE)) {
    return UnitStatus.OCCUPIED;
  }
  return UnitStatus.VACANT;
}

export class VacancyService {
  /**
   * Claims vacancy for a unit (G5 full lifecycle + B3 amount-preserving waiver):
   * 1. Verifies ownership (A1) and 6-month edit window (B5).
   * 2. Blocks if any bill for effectiveMonth already has receipts.
   * 3. Creates/activates VacancyClaim with effectiveMonth & source.
   * 4. Sets Rent, Water, Electricity & Other bills for effectiveMonth to VACANT_WAIVED
   *    WITHOUT zeroing out amountPaise (B3).
   * 5. Transitions ACTIVE tenancy -> VACATED (pending settlement) and Unit -> VACANT.
   */
  async claimVacancy(params: ClaimVacancyParams) {
    const {
      ownerId,
      unitId,
      month,
      effectiveMonth,
      vacancySource = VacancySource.RENT,
      reason,
      enteredBy,
      source,
    } = params;
    if (!unitId) throw new Error('Not found');

    const normalizedMonth = normalizeMonth(month);
    const normalizedEffectiveMonth = normalizeMonth(effectiveMonth ?? month);

    if (!isEditableMonth(normalizedEffectiveMonth)) {
      throw new Error('Cannot claim vacancy for a month older than 6 months');
    }

    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
        include: {
          property: true,
          tenancies: {
            where: { status: { in: [TenancyStatus.ACTIVE, TenancyStatus.VACATED] } },
            orderBy: { startDate: 'desc' },
          },
        },
      });

      if (!unit) throw new Error('Not found');
      if (unit.incomeType === IncomeType.SELF_OCCUPIED || unit.status === UnitStatus.SELF_OCCUPIED) {
        throw new Error('Self-occupied units cannot be claimed vacant');
      }

      // Check existing bills for effectiveMonth to prevent claiming vacancy after receiving payments
      const existingBills = await tx.bill.findMany({
        where: {
          unitId: unit.id,
          month: normalizedEffectiveMonth,
        },
        include: { receipts: true },
      });

      for (const b of existingBills) {
        if (b.receipts.length > 0) {
          throw new Error(
            `Cannot claim vacancy for ${normalizedEffectiveMonth.toISOString().slice(0, 7)}: A payment has already been recorded on this unit's ${b.kind} bill. Reverse the payment before claiming vacancy.`
          );
        }
      }

      const activeTenancy = unit.tenancies.find((t) => t.status === TenancyStatus.ACTIVE);
      const rentForMonth = activeTenancy?.agreedRentPaise || unit.fixedRent;

      // 1. Create or activate VacancyClaim
      const claim = await tx.vacancyClaim.upsert({
        where: {
          unitId_month: {
            unitId: unit.id,
            month: normalizedEffectiveMonth,
          },
        },
        update: {
          status: VacancyStatus.ACTIVE,
          effectiveMonth: normalizedEffectiveMonth,
          source: vacancySource,
          settledAt: null,
          reason,
          rentAmountThatMonth: rentForMonth,
          receivableThatMonth: 0,
        },
        create: {
          unitId: unit.id,
          month: normalizedEffectiveMonth,
          effectiveMonth: normalizedEffectiveMonth,
          source: vacancySource,
          status: VacancyStatus.ACTIVE,
          reason,
          rentAmountThatMonth: rentForMonth,
          receivableThatMonth: 0,
        },
      });

      // 2. Cascade waive Rent, Water, Electricity & Other charges WITHOUT overwriting amountPaise (B3)
      await tx.bill.updateMany({
        where: {
          unitId: unit.id,
          month: normalizedEffectiveMonth,
          kind: { in: [BillKind.RENT, BillKind.WATER, BillKind.ELECTRICITY, BillKind.OTHER] },
        },
        data: {
          status: BillStatus.VACANT_WAIVED,
        },
      });

      // 3. Transition ACTIVE tenancy -> VACATED (awaiting settlement)
      if (activeTenancy) {
        await tx.tenancy.update({
          where: { id: activeTenancy.id },
          data: {
            status: TenancyStatus.VACATED,
            endDate: normalizedEffectiveMonth,
          },
        });
      }

      // 4. Mark Unit VACANT with vacantSince
      await tx.unit.update({
        where: { id: unit.id },
        data: {
          status: UnitStatus.VACANT,
          vacantSince: normalizedEffectiveMonth,
        },
      });

      // Audit Log
      await auditService.log({
        userId: unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'CLAIM_VACANCY',
        entity: 'VacancyClaim',
        entityId: claim.id,
        after: {
          unitId: unit.unitId,
          month: normalizedEffectiveMonth,
          source: vacancySource,
          reason,
          enteredBy,
        },
      });

      return claim;
    });
  }

  /**
   * Revokes a vacancy claim (G5 + B3):
   * - Only allowed while tenancy is still VACATED (before settlement finalized or new tenant onboarded).
   * - Restores Tenancy -> ACTIVE and Unit -> OCCUPIED.
   * - Reinstates waived bills with recomputed status from receipts and stored meter readings/charges,
   *   and regenerates the rent bill if it was skipped.
   */
  async revokeVacancy(ownerId: string, claimId: string, enteredBy: string, source?: ActionSource) {
    if (!claimId) throw new Error('Not found');

    return prisma.$transaction(async (tx) => {
      const claim = await tx.vacancyClaim.findFirst({
        where: {
          id: claimId,
          unit: { ownerId },
        },
        include: {
          unit: {
            include: {
              otherCharges: true,
              tenancies: {
                orderBy: { createdAt: 'desc' },
              },
            },
          },
        },
      });

      if (!claim) throw new Error('Not found');
      if (claim.status !== VacancyStatus.ACTIVE) {
        throw new Error('Vacancy claim is already revoked');
      }
      if (!isEditableMonth(claim.effectiveMonth)) {
        throw new Error('Cannot revoke vacancy for a month older than 6 months');
      }
      if (claim.settledAt) {
        throw new Error('Cannot revoke vacancy after settlement is finalized');
      }

      const activeNewTenancy = claim.unit.tenancies.find((t) => t.status === TenancyStatus.ACTIVE);
      if (activeNewTenancy) {
        throw new Error('Cannot revoke vacancy after a new tenant has been onboarded to this unit');
      }

      const vacatedTenancy = claim.unit.tenancies.find((t) => t.status === TenancyStatus.VACATED);
      if (!vacatedTenancy) {
        throw new Error('Cannot revoke vacancy: tenancy has already been settled and ended');
      }

      const updatedClaim = await tx.vacancyClaim.update({
        where: { id: claim.id },
        data: { status: VacancyStatus.REVOKED },
      });

      // Restore Tenancy -> ACTIVE and Unit -> OCCUPIED
      await tx.tenancy.update({
        where: { id: vacatedTenancy.id },
        data: {
          status: TenancyStatus.ACTIVE,
          endDate: null,
        },
      });

      await tx.unit.update({
        where: { id: claim.unitId },
        data: {
          status: UnitStatus.OCCUPIED,
          vacantSince: null,
        },
      });

      // B3: Reinstate waived bills for effectiveMonth & recompute from stored readings/charges
      const waivedBills = await tx.bill.findMany({
        where: {
          unitId: claim.unitId,
          month: claim.effectiveMonth,
          status: BillStatus.VACANT_WAIVED,
        },
        include: { receipts: true },
      });

      for (const wb of waivedBills) {
        let restoredAmount = wb.amountPaise;

        if (wb.kind === BillKind.WATER) {
          const wr = await tx.waterReading.findUnique({
            where: { unitId_month: { unitId: claim.unitId, month: wb.month } },
          });
          if (wr) {
            restoredAmount = Math.round(wr.unitsConsumed * wr.ratePaiseUsed);
            if (wr.amountPaise !== restoredAmount) {
              await tx.waterReading.update({
                where: { id: wr.id },
                data: { amountPaise: restoredAmount },
              });
            }
          }
        } else if (wb.kind === BillKind.ELECTRICITY) {
          const er = await tx.electricityReading.findUnique({
            where: { unitId_month: { unitId: claim.unitId, month: wb.month } },
          });
          if (er) {
            restoredAmount = Math.round(er.unitsConsumed * er.ratePaiseUsed);
            if (er.amountPaise !== restoredAmount) {
              await tx.electricityReading.update({
                where: { id: er.id },
                data: { amountPaise: restoredAmount },
              });
            }
          }
        } else if (wb.kind === BillKind.OTHER && wb.otherChargeId) {
          const oc = claim.unit.otherCharges.find((c) => c.id === wb.otherChargeId);
          if (oc && restoredAmount === 0) {
            restoredAmount = oc.amountPaise;
          }
        } else if (wb.kind === BillKind.RENT && restoredAmount === 0) {
          restoredAmount = vacatedTenancy.agreedRentPaise || claim.unit.fixedRent;
        }

        const received = wb.receipts.reduce((s, r) => s + r.amountPaise, 0);
        const restoredStatus = recomputeBillStatus(restoredAmount, received, wb.discountPaise);

        await tx.bill.update({
          where: { id: wb.id },
          data: {
            amountPaise: restoredAmount,
            status: restoredStatus,
          },
        });
      }

      // Regenerate Rent bill if it was skipped while vacant
      const existingRent = await tx.bill.findFirst({
        where: {
          unitId: claim.unitId,
          month: claim.effectiveMonth,
          kind: BillKind.RENT,
          otherChargeId: null,
        },
      });
      if (!existingRent && claim.unit.incomeType === IncomeType.RENT) {
        const y = claim.effectiveMonth.getUTCFullYear();
        const m0 = claim.effectiveMonth.getUTCMonth();
        await tx.bill.create({
          data: {
            unitId: claim.unitId,
            tenancyId: vacatedTenancy.id,
            month: claim.effectiveMonth,
            kind: BillKind.RENT,
            amountPaise: vacatedTenancy.agreedRentPaise || claim.unit.fixedRent,
            dueDate: clampDueDay(y, m0, claim.unit.dueDay),
            status: BillStatus.UNPAID,
          },
        });
      }

      // Audit Log
      await auditService.log({
        userId: claim.unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'REVOKE_VACANCY',
        entity: 'VacancyClaim',
        entityId: claim.id,
        before: { status: VacancyStatus.ACTIVE },
        after: { status: VacancyStatus.REVOKED, enteredBy },
      });

      return updatedClaim;
    });
  }

  /**
   * Lists all vacancy claims for an owner with property and tenancy status details.
   */
  async listVacancyClaims(ownerId: string) {
    return prisma.vacancyClaim.findMany({
      where: {
        unit: { ownerId },
      },
      include: {
        unit: {
          include: {
            property: true,
            tenancies: {
              where: { status: { in: [TenancyStatus.ACTIVE, TenancyStatus.VACATED] } },
              include: { tenant: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { effectiveMonth: 'desc' },
    });
  }

  /**
   * G5: Repairs any drifted unit status against deriveUnitStatus(unit, tenancies).
   */
  async repairUnitStatuses(ownerId?: string): Promise<number> {
    const units = await prisma.unit.findMany({
      where: {
        ...(ownerId ? { ownerId } : {}),
        deletedAt: null,
      },
      include: {
        tenancies: {
          where: { status: TenancyStatus.ACTIVE },
          select: { status: true },
        },
      },
    });

    let repaired = 0;
    for (const u of units) {
      const expected = deriveUnitStatus(u, u.tenancies);
      if (u.status !== expected) {
        await prisma.unit.update({
          where: { id: u.id },
          data: {
            status: expected,
            vacantSince: expected === UnitStatus.OCCUPIED ? null : u.vacantSince ?? new Date(),
          },
        });
        repaired++;
      }
    }
    return repaired;
  }
}

export const vacancyService = new VacancyService();
