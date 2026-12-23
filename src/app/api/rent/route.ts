import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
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
          incomeType: { in: ['RENT', 'LEASE'] }, // Only show rental/lease units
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

  // Attach ledger breakdown & 12-month tracker to each unit
  const results = await Promise.all(
    properties.map(async (p) => {
      const unitsWithLedger = await Promise.all(
        p.units.map(async (u) => {
          const ledger = await billingService.getUnitLedgerForMonth(u.id, targetMonth, BillKind.RENT);
          const tracker = await billingService.get12MonthTracker(u.id, BillKind.RENT);
          return {
            ...u,
            ledger,
            tracker,
          };
        })
      );
      return {
        ...p,
        units: unitsWithLedger,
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

    // On-demand bill generation action
    if (body.action === 'generate_bills') {
      const month = body.month ? new Date(body.month) : new Date();
      const bills = await billingService.generateMonthlyBills(user.id, month);
      return NextResponse.json({ success: true, count: bills.length });
    }

    // Amount Received payment flow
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
    console.error('[API Record Rent Payment Error]:', error);
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Payment processing failed' }, { status });
  }
}
