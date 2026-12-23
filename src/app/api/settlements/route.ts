import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { settlementService } from '@/server/services/settlement.service';
import { ActionSource, PaymentMode } from '@prisma/client';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  if (searchParams.get('dues') === '1') {
    const dues = await settlementService.listSettlementDues(user.id);
    return NextResponse.json(dues);
  }

  const unitId = searchParams.get('unitId');
  if (!unitId) {
    return NextResponse.json({ error: 'unitId is required' }, { status: 400 });
  }

  try {
    const draft = await settlementService.calculateSettlement(user.id, unitId);
    return NextResponse.json(draft);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to calculate settlement';
    console.error('[API Calculate Settlement Error]:', error);
    return NextResponse.json({ error: message }, { status: message === 'Not found' ? 404 : 400 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();

    if (body.action === 'pay_due') {
      const receipt = await settlementService.recordSettlementDuePayment({
        ownerId: user.id,
        settlementDueId: body.settlementDueId,
        amountPaise: Number(body.amountPaise),
        mode: (body.mode as PaymentMode) || PaymentMode.UPI,
        enteredBy: user.name || 'Owner',
        note: body.note,
        source: ActionSource.WEB,
      });
      return NextResponse.json({ success: true, receipt });
    }

    const tenancyId = typeof body?.tenancyId === 'string' ? body.tenancyId.trim() : '';
    if (!tenancyId) {
      return NextResponse.json({ error: 'tenancyId is required to finalize settlement' }, { status: 400 });
    }

    const finalized = await settlementService.finalizeSettlement({
      ownerId: user.id,
      tenancyId,
      lineItems: Array.isArray(body.lineItems) ? body.lineItems : [],
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
    });

    return NextResponse.json(finalized);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to finalize settlement';
    console.error('[API Finalize Settlement Error]:', error);
    return NextResponse.json({ error: message }, { status: message === 'Not found' ? 404 : 400 });
  }
}
