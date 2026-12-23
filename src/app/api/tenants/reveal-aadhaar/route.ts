import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { tenantService } from '@/server/services/tenant.service';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { tenantId } = await req.json();
    if (!tenantId) {
      return NextResponse.json({ error: 'tenantId is required' }, { status: 400 });
    }

    const unmaskedAadhaar = await tenantService.revealAadhaar(user.id, tenantId);
    return NextResponse.json({ aadhaar: unmaskedAadhaar });
  } catch (error: any) {
    console.error('[API Reveal Aadhaar Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to reveal Aadhaar' }, { status: 400 });
  }
}
