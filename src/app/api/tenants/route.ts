import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { tenantService } from '@/server/services/tenant.service';
import { prisma } from '@/lib/prisma';
import { IncomeType, PaymentMode } from '@prisma/client';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const unitId = searchParams.get('unitId');

  const tenants = await prisma.tenant.findMany({
    where: {
      ownerId: user.id,
      deletedAt: null,
      tenancies: unitId ? { some: { unitId } } : undefined,
    },
    include: {
      occupants: true,
      tenancies: {
        include: {
          unit: { include: { property: true } },
          advanceRecords: { include: { receipts: true } },
        },
        orderBy: { startDate: 'desc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(tenants);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();

    const result = await tenantService.onboardTenant({
      ownerId: user.id,
      unitId: body.unitId,
      name: body.name,
      phone: body.phone,
      aadhaar: body.aadhaar,
      fatherName: body.fatherName,
      emergencyContact: body.emergencyContact,
      occupantsCount: body.occupantsCount ? parseInt(body.occupantsCount, 10) : 1,
      occupants: body.occupants || [],
      customFields: body.customFields || {},
      incomeType: (body.incomeType as IncomeType) || IncomeType.RENT,
      startDate: new Date(body.startDate),
      agreedRentPaise: body.agreedRentPaise,
      agreedAdvancePaise: body.agreedAdvancePaise,
      agreedLeasePaise: body.agreedLeasePaise,
      openingWaterReading: body.openingWaterReading ? parseFloat(body.openingWaterReading) : 0,
      advanceReceivedPaise: body.advanceReceivedPaise || 0,
      advancePaymentMode: (body.advancePaymentMode as PaymentMode) || PaymentMode.UPI,
      advanceNextDueDate: body.advanceNextDueDate ? new Date(body.advanceNextDueDate) : undefined,
      advanceNotes: body.advanceNotes,
      enteredBy: user.name || 'Owner',
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[API Onboard Tenant Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to onboard tenant' }, { status: 400 });
  }
}
