import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { waterService } from '@/server/services/water.service';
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
  const propertyId = searchParams.get('propertyId');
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
          waterApplicable: true,
          tenancies: { some: { status: 'ACTIVE' } }, // Active tenancy only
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
      const unitsWithWater = await Promise.all(
        p.units.map(async (u) => {
          const previousReading = await waterService.getPreviousReading(u.id, targetMonth);
          const currentReadingRecord = await prisma.waterReading.findUnique({
            where: {
              unitId_month: {
                unitId: u.id,
                month: targetMonth,
              },
            },
          });
          const ledger = await billingService.getUnitLedgerForMonth(u.id, targetMonth, BillKind.WATER);
          const tracker = await billingService.get12MonthTracker(u.id, BillKind.WATER);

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
        units: unitsWithWater,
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

    // 1. Water meter reading submission
    if (body.action === 'record_reading') {
      const result = await waterService.recordWaterReading({
        ownerId: user.id,
        unitId: body.unitId,
        month: new Date(body.month),
        currentReading: parseFloat(body.currentReading),
        openingReading:
          body.openingReading !== undefined && body.openingReading !== '' && body.openingReading !== null
            ? parseFloat(body.openingReading)
            : undefined,
        enteredBy: user.name || 'Owner',
        source: ActionSource.WEB,
      });
      return NextResponse.json(result);
    }

    // 2. Water bill payment (Amount Received / Discount / Balance)
    const receipt = await billingService.recordBillPayment({
      ownerId: user.id,
      billId: body.billId,
      amountPaise: body.amountPaise,
      date: body.date ? new Date(body.date) : new Date(),
      mode: (body.mode as PaymentMode) || PaymentMode.UPI,
      note: body.note,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
      promisedDate: body.promisedDate ? new Date(body.promisedDate) : undefined,
      isDiscount: Boolean(body.isDiscount),
    });

    return NextResponse.json({ success: true, receipt });
  } catch (error: any) {
    console.error('[API Water Billing Error]:', error);
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Water operation failed' }, { status });
  }
}
