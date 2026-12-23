import { prisma } from '@/lib/prisma';
import {
  UnitType,
  IncomeType,
  UnitStatus,
  ActionSource,
  ElectricityBillingMethod,
} from '@prisma/client';
import { auditService } from './audit.service';

export interface CreatePropertyParams {
  ownerId: string;
  name: string;
  code: string;
  address: string;
  notes?: string;
  enteredBy: string;
  source?: ActionSource;
}

export interface CreateUnitParams {
  ownerId: string;
  propertyId: string;
  label: string;
  unitType?: UnitType;
  sqft?: number;
  incomeType?: IncomeType;
  fixedRent?: number;
  fixedAdvance?: number;
  leaseAmount?: number;
  leaseTenureMonths?: number;
  leaseEndDate?: Date;
  waterApplicable?: boolean;
  waterRatePaise?: number;
  dueDay?: number;
  electricityDueDay?: number;
  electricityBillingMethod?: ElectricityBillingMethod;
  electricityRatePaise?: number;
  otherCharges?: { name: string; amountPaise: number; recurring: boolean }[];
  assetsIssued?: { name: string; quantity: number }[];
  enteredBy: string;
  source?: ActionSource;
}

export class PropertyService {
  /**
   * Generates a 3-4 letter uppercase property code from name.
   */
  generatePropertyCode(name: string): string {
    const words = name.trim().split(/\s+/);
    if (words.length >= 3) {
      return (words[0][0] + words[1][0] + words[2][0]).toUpperCase();
    }
    const clean = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return (clean.slice(0, 3) || 'PRP').padEnd(3, 'X');
  }

  async listProperties(ownerId: string) {
    return prisma.property.findMany({
      where: { ownerId, deletedAt: null },
      include: {
        units: {
          where: { deletedAt: null },
          include: {
            tenancies: {
              where: { status: { in: ['ACTIVE', 'VACATED'] } },
              include: { tenant: true },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createProperty(params: CreatePropertyParams) {
    const { ownerId, name, code, address, notes, enteredBy, source } = params;
    const cleanCode = code.trim().toUpperCase();

    // Check duplicate code for this owner
    const existing = await prisma.property.findUnique({
      where: { ownerId_code: { ownerId, code: cleanCode } },
    });
    if (existing) {
      throw new Error(`Property code "${cleanCode}" is already in use by one of your properties.`);
    }

    const prop = await prisma.property.create({
      data: {
        ownerId,
        name: name.trim(),
        code: cleanCode,
        address: address.trim(),
        notes: notes?.trim() || null,
      },
    });

    await auditService.log({
      userId: ownerId,
      source: source || ActionSource.WEB,
      action: 'CREATE_PROPERTY',
      entity: 'Property',
      entityId: prop.id,
      after: { name: prop.name, code: prop.code },
    });

    return prop;
  }

  async updateProperty(
    ownerId: string,
    propertyId: string,
    data: { name?: string; code?: string; address?: string; notes?: string },
    enteredBy: string
  ) {
    const existing = await prisma.property.findFirst({
      where: { id: propertyId, ownerId, deletedAt: null },
    });
    if (!existing) throw new Error('Property not found');

    let nextCode = existing.code;
    if (data.code !== undefined) {
      const cleanCode = data.code.trim().toUpperCase();
      if (cleanCode.length < 2 || cleanCode.length > 5) {
        throw new Error('Property code must be 2 to 5 characters');
      }
      if (cleanCode !== existing.code) {
        const dup = await prisma.property.findFirst({
          where: { ownerId, code: cleanCode, id: { not: propertyId } },
        });
        if (dup) {
          throw new Error(`Property code "${cleanCode}" is already in use.`);
        }
        nextCode = cleanCode;
      }
    }

    // Note: Unit IDs (e.g. OD-GRN-001) are immutable and intentionally NOT changed on property rename/code edit.
    const updated = await prisma.property.update({
      where: { id: propertyId },
      data: {
        name: data.name !== undefined ? data.name.trim() : undefined,
        code: nextCode,
        address: data.address !== undefined ? data.address.trim() : undefined,
        notes: data.notes !== undefined ? data.notes.trim() : undefined,
      },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'UPDATE_PROPERTY',
      entity: 'Property',
      entityId: propertyId,
      before: { name: existing.name, code: existing.code, address: existing.address },
      after: { name: updated.name, code: updated.code, address: updated.address, enteredBy },
    });

    return updated;
  }

  async deleteOrArchiveProperty(
    ownerId: string,
    propertyId: string,
    mode: 'delete' | 'archive' = 'archive',
    enteredBy: string
  ) {
    const existing = await prisma.property.findFirst({
      where: { id: propertyId, ownerId, deletedAt: null },
      include: {
        units: {
          where: { deletedAt: null },
          include: {
            tenancies: { where: { status: 'ACTIVE' } },
          },
        },
      },
    });
    if (!existing) throw new Error('Property not found');

    const activeTenancyCount = existing.units.reduce((sum, u) => sum + u.tenancies.length, 0);
    if (activeTenancyCount > 0) {
      throw new Error(
        `Cannot ${mode} property with ${activeTenancyCount} active tenancy(ies). Discharge active tenants first.`
      );
    }

    if (mode === 'delete' && existing.units.length > 0) {
      throw new Error(
        'Cannot permanently delete a property that has units or historical records. Use Archive instead.'
      );
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      if (mode === 'delete') {
        await tx.property.delete({ where: { id: propertyId } });
      } else {
        await tx.property.update({
          where: { id: propertyId },
          data: { deletedAt: now },
        });
        await tx.unit.updateMany({
          where: { propertyId, deletedAt: null },
          data: { deletedAt: now },
        });
      }
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: mode === 'delete' ? 'DELETE_PROPERTY' : 'ARCHIVE_PROPERTY',
      entity: 'Property',
      entityId: propertyId,
      before: { name: existing.name, code: existing.code },
      after: { mode, enteredBy },
    });

    return { success: true, mode };
  }

  async getPropertyAndUnitAuditLogs(ownerId: string) {
    return prisma.auditLog.findMany({
      where: {
        userId: ownerId,
        entity: { in: ['Property', 'Unit'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Generates next sequential Unit ID: OD-<PROPERTYCODE>-<NNN>
   * E.g. OD-GRN-001
   */
  async generateNextUnitId(ownerId: string, propertyId: string): Promise<string> {
    const property = await prisma.property.findFirst({
      where: { id: propertyId, ownerId },
    });
    if (!property) throw new Error('Property not found');

    const count = await prisma.unit.count({
      where: { propertyId },
    });

    let seq = count + 1;
    while (true) {
      const candidate = `OD-${property.code}-${seq.toString().padStart(3, '0')}`;
      const exists = await prisma.unit.findUnique({ where: { unitId: candidate } });
      if (!exists) return candidate;
      seq += 1;
    }
  }

  async createUnit(params: CreateUnitParams) {
    const {
      ownerId,
      propertyId,
      label,
      unitType = UnitType.RESIDENTIAL,
      sqft,
      incomeType = IncomeType.RENT,
      fixedRent = 0,
      fixedAdvance = 0,
      leaseAmount = 0,
      leaseTenureMonths,
      leaseEndDate,
      waterApplicable = true,
      waterRatePaise = 25,
      dueDay = 5,
      electricityDueDay = 10,
      electricityBillingMethod = ElectricityBillingMethod.MANUAL,
      electricityRatePaise = 800,
      otherCharges = [],
      assetsIssued = [],
      enteredBy,
      source,
    } = params;

    // Validation
    if (unitType === UnitType.COMMERCIAL && (!sqft || sqft <= 0)) {
      throw new Error('Square footage (sq ft) is required for commercial units.');
    }

    const unitId = await this.generateNextUnitId(ownerId, propertyId);

    return prisma.$transaction(async (tx) => {
      const unitStatus =
        incomeType === IncomeType.SELF_OCCUPIED
          ? UnitStatus.SELF_OCCUPIED
          : UnitStatus.VACANT;

      const unit = await tx.unit.create({
        data: {
          ownerId,
          propertyId,
          unitId,
          label: label.trim(),
          unitType,
          sqft: sqft || null,
          incomeType,
          fixedRent: incomeType === IncomeType.RENT ? fixedRent : 0,
          fixedAdvance: incomeType === IncomeType.RENT ? fixedAdvance : 0,
          leaseAmount: incomeType === IncomeType.LEASE ? leaseAmount : 0,
          leaseTenureMonths: incomeType === IncomeType.LEASE ? leaseTenureMonths : null,
          leaseEndDate: incomeType === IncomeType.LEASE ? leaseEndDate : null,
          waterApplicable: incomeType === IncomeType.SELF_OCCUPIED ? false : waterApplicable,
          waterRatePaise,
          dueDay: Math.min(Math.max(1, dueDay), 31),
          electricityDueDay: Math.min(Math.max(1, electricityDueDay), 31),
          electricityBillingMethod,
          electricityRatePaise,
          status: unitStatus,
        },
      });

      // Other fixed charges
      for (const ch of otherCharges) {
        if (!ch.name) continue;
        await tx.otherCharge.create({
          data: {
            unitId: unit.id,
            name: ch.name.trim(),
            amountPaise: ch.amountPaise || 0,
            recurring: ch.recurring !== false,
          },
        });
      }

      // Assets checklist
      for (const asset of assetsIssued) {
        if (!asset.name || asset.quantity <= 0) continue;
        await tx.unitAsset.create({
          data: {
            unitId: unit.id,
            assetName: asset.name.trim(),
            quantity: asset.quantity,
          },
        });
        // Auto-save to asset catalog
        await tx.assetCatalog.upsert({
          where: { ownerId_name: { ownerId, name: asset.name.trim() } },
          update: {},
          create: { ownerId, name: asset.name.trim() },
        });
      }

      // Audit Log
      await auditService.log({
        userId: ownerId,
        source: source || ActionSource.WEB,
        action: 'CREATE_UNIT',
        entity: 'Unit',
        entityId: unit.id,
        after: { unitId: unit.unitId, label: unit.label, type: unit.unitType },
      });

      return unit;
    });
  }

  async updateUnit(
    ownerId: string,
    unitId: string,
    data: Partial<CreateUnitParams>,
    enteredBy: string
  ) {
    const existing = await prisma.unit.findFirst({
      where: { id: unitId, ownerId, deletedAt: null },
    });
    if (!existing) throw new Error('Unit not found');

    // Editing a unit never alters already-generated Bill rows; changes apply from the next bill.
    const updated = await prisma.unit.update({
      where: { id: unitId },
      data: {
        label: data.label !== undefined ? data.label.trim() : undefined,
        unitType: data.unitType !== undefined ? data.unitType : undefined,
        sqft: data.sqft !== undefined ? data.sqft : undefined,
        incomeType: data.incomeType !== undefined ? data.incomeType : undefined,
        fixedRent: data.fixedRent !== undefined ? data.fixedRent : undefined,
        fixedAdvance: data.fixedAdvance !== undefined ? data.fixedAdvance : undefined,
        leaseAmount: data.leaseAmount !== undefined ? data.leaseAmount : undefined,
        leaseTenureMonths: data.leaseTenureMonths !== undefined ? data.leaseTenureMonths : undefined,
        leaseEndDate: data.leaseEndDate !== undefined ? data.leaseEndDate : undefined,
        waterApplicable: data.waterApplicable !== undefined ? data.waterApplicable : undefined,
        waterRatePaise: data.waterRatePaise !== undefined ? data.waterRatePaise : undefined,
        dueDay: data.dueDay !== undefined ? Math.min(Math.max(1, data.dueDay), 31) : undefined,
        electricityDueDay:
          data.electricityDueDay !== undefined
            ? Math.min(Math.max(1, data.electricityDueDay), 31)
            : undefined,
        electricityBillingMethod:
          data.electricityBillingMethod !== undefined ? data.electricityBillingMethod : undefined,
        electricityRatePaise:
          data.electricityRatePaise !== undefined ? data.electricityRatePaise : undefined,
      },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'UPDATE_UNIT',
      entity: 'Unit',
      entityId: unitId,
      before: { fixedRent: existing.fixedRent, waterRatePaise: existing.waterRatePaise },
      after: { fixedRent: updated.fixedRent, waterRatePaise: updated.waterRatePaise },
    });

    return updated;
  }
}

export const propertyService = new PropertyService();
