import { prisma } from '@/lib/prisma';
import {
  IncomeType,
  TenancyStatus,
  UnitStatus,
  PaymentMode,
  ActionSource,
} from '@prisma/client';
import { encryptSensitive, decryptSensitive, maskAadhaar } from '@/lib/encryption';
import { auditService } from './audit.service';
import { normalizeMonth } from '@/lib/date';
import { formatPaise } from '@/lib/currency';

export interface OnboardTenantParams {
  ownerId: string;
  unitId: string;
  name: string;
  phone: string;
  aadhaar?: string;
  fatherName?: string;
  emergencyContact?: string;
  occupantsCount?: number;
  occupants?: { name: string; relationship: string }[];
  customFields?: Record<string, unknown>;
  incomeType?: IncomeType;
  startDate: Date;
  agreedRentPaise?: number;
  agreedAdvancePaise?: number;
  agreedLeasePaise?: number;
  openingWaterReading?: number;
  advanceReceivedPaise?: number;
  advancePaymentMode?: PaymentMode;
  advanceNextDueDate?: Date;
  advanceNotes?: string;
  enteredBy: string;
  source?: ActionSource;
}

export class TenantService {
  /**
   * Onboards a new tenant and allots an available vacant unit:
   * 1. Creates Tenant record with AES-256-GCM encrypted Aadhaar and masked last 4.
   * 2. Creates Occupants records.
   * 3. Creates Tenancy record.
   * 4. Creates AdvanceRecord and initial Receipt if payment made.
   * 5. Initializes opening water meter reading if water applicable.
   * 6. Updates unit status to OCCUPIED.
   */
  async onboardTenant(params: OnboardTenantParams) {
    const {
      ownerId,
      unitId,
      name,
      phone,
      aadhaar,
      fatherName,
      emergencyContact,
      occupantsCount = 1,
      occupants = [],
      customFields,
      incomeType = IncomeType.RENT,
      startDate,
      agreedRentPaise,
      agreedAdvancePaise,
      agreedLeasePaise,
      openingWaterReading = 0,
      advanceReceivedPaise = 0,
      advancePaymentMode = PaymentMode.UPI,
      advanceNextDueDate,
      advanceNotes,
      enteredBy,
      source,
    } = params;

    const normalizedPhone = phone.trim().replace(/\s+/g, '');

    return prisma.$transaction(async (tx) => {
      // 1. Verify unit is available and vacant (and has no unsettled VACATED tenancy)
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
        include: {
          tenancies: {
            where: { status: { in: [TenancyStatus.ACTIVE, TenancyStatus.VACATED] } },
            select: { id: true, status: true },
          },
        },
      });

      if (!unit) throw new Error('Not found');
      if (unit.tenancies.some((t) => t.status === TenancyStatus.VACATED)) {
        throw new Error(`Settlement pending for unit ${unit.unitId}. Finalize settlement before onboarding a new tenant.`);
      }
      if (unit.status !== UnitStatus.VACANT || unit.tenancies.some((t) => t.status === TenancyStatus.ACTIVE)) {
        throw new Error(`Unit ${unit.unitId} is not vacant (Current status: ${unit.status}).`);
      }

      // G2: Enforce agreed rent / advance / lease >= unit fixed minimums
      const rentAmount = agreedRentPaise ?? unit.fixedRent;
      const advanceAmount =
        incomeType === IncomeType.LEASE
          ? (agreedLeasePaise ?? unit.leaseAmount)
          : (agreedAdvancePaise ?? unit.fixedAdvance);

      if (incomeType === IncomeType.RENT) {
        if (rentAmount < unit.fixedRent) {
          throw new Error(
            `Agreed rent (${formatPaise(rentAmount)}) cannot be less than unit fixed rent (${formatPaise(unit.fixedRent)})`
          );
        }
        if (advanceAmount < unit.fixedAdvance) {
          throw new Error(
            `Agreed advance (${formatPaise(advanceAmount)}) cannot be less than unit fixed advance (${formatPaise(unit.fixedAdvance)})`
          );
        }
      } else if (incomeType === IncomeType.LEASE) {
        if (advanceAmount < unit.leaseAmount) {
          throw new Error(
            `Agreed lease amount (${formatPaise(advanceAmount)}) cannot be less than unit lease amount (${formatPaise(unit.leaseAmount)})`
          );
        }
      }

      // 2. Aadhaar encryption
      let aadhaarEncrypted: string | null = null;
      let aadhaarLast4: string | null = null;
      if (aadhaar && aadhaar.trim()) {
        const cleanAadhaar = aadhaar.trim().replace(/\s+/g, '');
        aadhaarEncrypted = encryptSensitive(cleanAadhaar);
        aadhaarLast4 = cleanAadhaar.slice(-4);
      }

      // 3. Create Tenant
      const tenant = await tx.tenant.create({
        data: {
          ownerId,
          name: name.trim(),
          phone: normalizedPhone,
          aadhaarEncrypted,
          aadhaarLast4,
          fatherName: fatherName?.trim() || null,
          emergencyContact: emergencyContact?.trim() || null,
          occupantsCount,
          customFields: customFields ? JSON.parse(JSON.stringify(customFields)) : undefined,
        },
      });

      // 4. Create Occupants
      for (const occ of occupants) {
        if (!occ.name) continue;
        await tx.occupant.create({
          data: {
            tenantId: tenant.id,
            name: occ.name.trim(),
            relationship: occ.relationship.trim(),
          },
        });
      }

      // 5. Create Tenancy
      const tenancy = await tx.tenancy.create({
        data: {
          unitId: unit.id,
          tenantId: tenant.id,
          incomeType,
          startDate: new Date(startDate),
          agreedRentPaise: incomeType === IncomeType.RENT ? rentAmount : 0,
          agreedAdvancePaise: incomeType === IncomeType.RENT ? advanceAmount : 0,
          agreedLeasePaise: incomeType === IncomeType.LEASE ? advanceAmount : 0,
          status: TenancyStatus.ACTIVE,
        },
      });

      // 6. Create Advance / Lease Deposit Record
      const advanceBal = Math.max(0, advanceAmount - advanceReceivedPaise);
      const advanceRecord = await tx.advanceRecord.create({
        data: {
          tenancyId: tenancy.id,
          kind: incomeType === IncomeType.LEASE ? 'LEASE_AMOUNT' : 'ADVANCE',
          fixedAmount: advanceAmount,
          receivedAmount: advanceReceivedPaise,
          receivedDate: advanceReceivedPaise > 0 ? new Date(startDate) : null,
          mode: advanceReceivedPaise > 0 ? advancePaymentMode : null,
          balance: advanceBal,
          nextDueDate: advanceBal > 0 ? advanceNextDueDate : null,
          notes: advanceNotes || null,
        },
      });

      // If initial receipt was paid during onboarding, record Receipt row
      if (advanceReceivedPaise > 0) {
        await tx.receipt.create({
          data: {
            advanceRecordId: advanceRecord.id,
            amountPaise: advanceReceivedPaise,
            date: new Date(startDate),
            mode: advancePaymentMode,
            note: 'Advance received at onboarding',
            enteredBy,
            source: source || ActionSource.WEB,
          },
        });
      }

      // 7. Initialize Opening Water Meter Reading
      if (unit.waterApplicable && openingWaterReading >= 0) {
        const startMonth = normalizeMonth(startDate);
        await tx.waterReading.upsert({
          where: {
            unitId_month: {
              unitId: unit.id,
              month: startMonth,
            },
          },
          update: {
            previousReading: openingWaterReading,
            currentReading: openingWaterReading,
            unitsConsumed: 0,
            ratePaiseUsed: unit.waterRatePaise,
            amountPaise: 0,
          },
          create: {
            unitId: unit.id,
            month: startMonth,
            previousReading: openingWaterReading,
            currentReading: openingWaterReading,
            unitsConsumed: 0,
            ratePaiseUsed: unit.waterRatePaise,
            amountPaise: 0,
          },
        });
      }

      // 8. Mark Unit as OCCUPIED and clear vacantSince
      await tx.unit.update({
        where: { id: unit.id },
        data: { status: UnitStatus.OCCUPIED, vacantSince: null },
      });

      // Audit Log
      await auditService.log({
        userId: ownerId,
        source: source || ActionSource.WEB,
        action: 'ONBOARD_TENANT',
        entity: 'Tenancy',
        entityId: tenancy.id,
        after: {
          tenantName: tenant.name,
          phone: tenant.phone,
          unitId: unit.unitId,
          incomeType,
        },
      });

      return { tenant, tenancy, advanceRecord };
    });
  }

  /**
   * Updates agreed tenancy terms (G2: enforces >= unit fixed minimums).
   */
  async updateTenancyTerms(
    ownerId: string,
    tenancyId: string,
    terms: { agreedRentPaise?: number; agreedAdvancePaise?: number; agreedLeasePaise?: number }
  ) {
    const tenancy = await prisma.tenancy.findFirst({
      where: { id: tenancyId, unit: { ownerId } },
      include: { unit: true },
    });
    if (!tenancy) throw new Error('Not found');

    if (tenancy.incomeType === IncomeType.RENT) {
      if (terms.agreedRentPaise !== undefined && terms.agreedRentPaise < tenancy.unit.fixedRent) {
        throw new Error(
          `Agreed rent (${formatPaise(terms.agreedRentPaise)}) cannot be less than unit fixed rent (${formatPaise(tenancy.unit.fixedRent)})`
        );
      }
      if (terms.agreedAdvancePaise !== undefined && terms.agreedAdvancePaise < tenancy.unit.fixedAdvance) {
        throw new Error(
          `Agreed advance (${formatPaise(terms.agreedAdvancePaise)}) cannot be less than unit fixed advance (${formatPaise(tenancy.unit.fixedAdvance)})`
        );
      }
    } else if (tenancy.incomeType === IncomeType.LEASE) {
      if (terms.agreedLeasePaise !== undefined && terms.agreedLeasePaise < tenancy.unit.leaseAmount) {
        throw new Error(
          `Agreed lease amount (${formatPaise(terms.agreedLeasePaise)}) cannot be less than unit lease amount (${formatPaise(tenancy.unit.leaseAmount)})`
        );
      }
    }

    return prisma.tenancy.update({
      where: { id: tenancy.id },
      data: {
        agreedRentPaise: terms.agreedRentPaise ?? tenancy.agreedRentPaise,
        agreedAdvancePaise: terms.agreedAdvancePaise ?? tenancy.agreedAdvancePaise,
        agreedLeasePaise: terms.agreedLeasePaise ?? tenancy.agreedLeasePaise,
      },
    });
  }

  /**
   * Explicitly reveals masked Aadhaar for an owner.
   * Strict security requirement: logs an audit entry every time Aadhaar is unmasked.
   */
  async revealAadhaar(ownerId: string, tenantId: string): Promise<string> {
    const tenant = await prisma.tenant.findFirst({
      where: { id: tenantId, ownerId, deletedAt: null },
    });

    if (!tenant) {
      throw new Error('Not found');
    }
    if (!tenant.aadhaarEncrypted) {
      throw new Error('Aadhaar not found for this tenant');
    }

    const decrypted = decryptSensitive(tenant.aadhaarEncrypted);

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'REVEAL_AADHAAR',
      entity: 'Tenant',
      entityId: tenant.id,
    });

    return decrypted;
  }
}

export const tenantService = new TenantService();
