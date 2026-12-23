import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { advanceService } from '@/server/services/advance.service';
import { PaymentMode, ActionSource } from '@prisma/client';

export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const data = await advanceService.listAdvancesByOwner(user.id);
    return NextResponse.json(data);
  } catch (error: any) {
    console.error('[API Advances Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch advances' }, { status: 500 });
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

    const result = await advanceService.recordAdvanceReceipt({
      ownerId: user.id,
      advanceRecordId: body.advanceRecordId,
      amountPaise: body.amountPaise,
      date: body.date ? new Date(body.date) : new Date(),
      mode: (body.mode as PaymentMode) || PaymentMode.UPI,
      note: body.note,
      nextDueDate: body.nextDueDate ? new Date(body.nextDueDate) : undefined,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[API Record Advance Receipt Error]:', error);
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Failed to record advance receipt' }, { status });
  }
}
