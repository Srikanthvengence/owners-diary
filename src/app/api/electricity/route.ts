import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { electricityService } from '@/server/services/electricity.service';
import { billingService } from '@/server/services/billing.service';
import { prisma } from '@/lib/prisma';
import { BillKind, PaymentMode, ActionSource, Prisma } from '@prisma/client';
import { normalizeMonth } from '@/lib/date';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const propertyId = searchParams.get('propertyId') ?? undefined;
  const monthParam = searchParams.get('month') || new Date().toISOString();
  const targetMonth = normalizeMonth(monthParam);

  const where: Prisma.PropertyWhereInput = {
    ownerId: user.id,
    deletedAt: null,
  };
  if (propertyId) where.id = propertyId;

  const properties = await prisma.property.findMany({
    where,
    include: {
      units: {
        where: {
          deletedAt: null,
          tenancies: { some: { status: 'ACTIVE' } },
        },
        include: {
          tenancies: {
            where: { status: 'ACTIVE' },
            include: { tenant: true },
            take: 1,
          },
        },
        orderBy: { unitId: 'asc' },
      },
    },
    orderBy: { name: 'asc' },
  });

  const results = await Promise.all(
    properties.map(async (p) => {
      const unitsWithElectricity = await Promise.all(
        p.units.map(async (u) => {
          const previousReading = await electricityService.getPreviousReading(u.id, targetMonth);
          const currentReadingRecord = await prisma.electricityReading.findUnique({
            where: {
              unitId_month: {
                unitId: u.id,
                month: targetMonth,
              },
            },
          });
          const ledger = await billingService.getUnitLedgerForMonth(
            u.id,
            targetMonth,
            BillKind.ELECTRICITY
          );
          const tracker = await billingService.get12MonthTracker(u.id, BillKind.ELECTRICITY);

          return {
            ...u,
            previousReading,
            currentReadingRecord,
            ledger,
            tracker,
          };
        })
      );
      return {
        ...p,
        units: unitsWithElectricity,
      };
    })
  );

  return NextResponse.json(results);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { action } = body as { action?: string };

    if (action === 'update_unit_settings') {
      const result = await electricityService.updateUnitSettings({
        ownerId: user.id,
        unitId: body.unitId,
        electricityBillingMethod: body.electricityBillingMethod,
        electricityRatePaise: body.electricityRatePaise,
        electricityDueDay: body.electricityDueDay,
      });
      return NextResponse.json(result);
    }

    // Verify unit ownership before recording bill or reading
    if (action === 'record_bill' || action === 'record_reading') {
      const unit = await prisma.unit.findFirst({
        where: { id: body.unitId, ownerId: user.id, deletedAt: null },
        select: { id: true },
      });
      if (!unit) {
        return NextResponse.json({ error: 'Unit not found' }, { status: 404 });
      }
    }

    if (action === 'record_bill') {
      const result = await electricityService.recordBill({
        ownerId: user.id,
        unitId: body.unitId,
        month: new Date(body.month),
        amountPaise: Number(body.amountPaise),
        dueDay: body.dueDay ? Number(body.dueDay) : undefined,
        enteredBy: user.name || 'Owner',
        source: ActionSource.WEB,
      });
      return NextResponse.json(result);
    }

    if (action === 'record_reading') {
      const result = await electricityService.recordMeterReading({
        ownerId: user.id,
        unitId: body.unitId,
        month: new Date(body.month),
        currentReading: Number(body.currentReading),
        openingReading:
          body.openingReading !== undefined && body.openingReading !== '' && body.openingReading !== null
            ? Number(body.openingReading)
            : undefined,
        ratePaiseOverride: body.ratePaiseOverride ? Number(body.ratePaiseOverride) : undefined,
        dueDay: body.dueDay ? Number(body.dueDay) : undefined,
        enteredBy: user.name || 'Owner',
        source: ActionSource.WEB,
      });
      return NextResponse.json(result);
    }

    // Payment receipt recording
    const receipt = await billingService.recordBillPayment({
      ownerId: user.id,
      billId: body.billId,
      amountPaise: Number(body.amountPaise),
      date: body.date ? new Date(body.date) : new Date(),
      mode: (body.mode as PaymentMode) || PaymentMode.UPI,
      note: body.note,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
      promisedDate: body.promisedDate ? new Date(body.promisedDate) : undefined,
      isDiscount: Boolean(body.isDiscount),
    });

    return NextResponse.json({ success: true, receipt });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Electricity operation failed';
    console.error('[API Electricity POST error]:', error);
    const status = message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
