import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { propertyService } from '@/server/services/property.service';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { UnitType, IncomeType, Prisma } from '@prisma/client';

const createUnitSchema = z.object({
  propertyId: z.string(),
  label: z.string().min(1, 'Unit label is required'),
  unitType: z.enum(['RESIDENTIAL', 'COMMERCIAL']).default('RESIDENTIAL'),
  sqft: z.number().optional(),
  incomeType: z.enum(['RENT', 'LEASE', 'SELF_OCCUPIED']).default('RENT'),
  fixedRent: z.number().default(0), // in paise
  fixedAdvance: z.number().default(0),
  leaseAmount: z.number().default(0),
  leaseTenureMonths: z.number().optional(),
  leaseEndDate: z.string().optional(),
  waterApplicable: z.boolean().default(true),
  waterRatePaise: z.number().min(1).default(25), // paise per meter unit
  dueDay: z.number().min(1).max(31).default(5),
  electricityDueDay: z.number().min(1).max(31).default(10),
  otherCharges: z.array(z.object({ name: z.string(), amountPaise: z.number(), recurring: z.boolean() })).optional(),
  assetsIssued: z.array(z.object({ name: z.string(), quantity: z.number() })).optional(),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const propertyId = searchParams.get('propertyId');
  const statusFilter = searchParams.get('status');

  const where: Prisma.UnitWhereInput = {
    ownerId: user.id,
    deletedAt: null,
  };
  if (propertyId) where.propertyId = propertyId;
  if (statusFilter) where.status = statusFilter as any;

  const units = await prisma.unit.findMany({
    where,
    include: {
      property: true,
      tenancies: {
        where: { status: 'ACTIVE' },
        include: { tenant: true },
        take: 1,
      },
      otherCharges: true,
      unitAssets: true,
    },
    orderBy: { unitId: 'asc' },
  });

  return NextResponse.json(units);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();

    // Check if bulk apply action
    if (body.action === 'bulk_apply') {
      const { propertyId, target, unitIds, updateData } = body;
      let targetUnitsWhere: Prisma.UnitWhereInput = {
        propertyId,
        ownerId: user.id,
        deletedAt: null,
      };

      if (target === 'selected' && Array.isArray(unitIds) && unitIds.length > 0) {
        targetUnitsWhere.id = { in: unitIds };
      } else if (target === 'unset') {
        targetUnitsWhere.fixedRent = 0;
      }

      const result = await prisma.unit.updateMany({
        where: targetUnitsWhere,
        data: {
          fixedRent: updateData.fixedRent !== undefined ? updateData.fixedRent : undefined,
          fixedAdvance: updateData.fixedAdvance !== undefined ? updateData.fixedAdvance : undefined,
          waterRatePaise: updateData.waterRatePaise !== undefined ? updateData.waterRatePaise : undefined,
          dueDay: updateData.dueDay !== undefined ? updateData.dueDay : undefined,
          electricityDueDay: updateData.electricityDueDay !== undefined ? updateData.electricityDueDay : undefined,
        },
      });

      return NextResponse.json({ success: true, count: result.count });
    }

    const unit = await propertyService.createUnit({
      ownerId: user.id,
      propertyId: body.propertyId,
      label: body.label,
      unitType: body.unitType as UnitType,
      sqft: body.sqft ? parseInt(body.sqft, 10) : undefined,
      incomeType: body.incomeType as IncomeType,
      fixedRent: body.fixedRent || 0,
      fixedAdvance: body.fixedAdvance || 0,
      leaseAmount: body.leaseAmount || 0,
      leaseTenureMonths: body.leaseTenureMonths ? parseInt(body.leaseTenureMonths, 10) : undefined,
      leaseEndDate: body.leaseEndDate ? new Date(body.leaseEndDate) : undefined,
      waterApplicable: body.waterApplicable !== false,
      waterRatePaise: body.waterRatePaise || 25,
      dueDay: body.dueDay || 5,
      electricityDueDay: body.electricityDueDay || 10,
      electricityBillingMethod: body.electricityBillingMethod || 'MANUAL',
      electricityRatePaise: body.electricityRatePaise || 800,
      otherCharges: body.otherCharges || [],
      assetsIssued: body.assetsIssued || [],
      enteredBy: user.name || 'Owner',
    });

    return NextResponse.json(unit);
  } catch (error: any) {
    console.error('[API Create Unit Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to create unit' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { unitId, ...data } = body;

    const updated = await propertyService.updateUnit(
      user.id,
      unitId,
      data,
      user.name || 'Owner'
    );

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[API Update Unit Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to update unit' }, { status: 400 });
  }
}
