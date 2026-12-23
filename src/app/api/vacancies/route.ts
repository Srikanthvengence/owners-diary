import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { vacancyService } from '@/server/services/vacancy.service';
import { ActionSource, VacancySource } from '@prisma/client';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const propertyId = searchParams.get('propertyId');
    let claims = await vacancyService.listVacancyClaims(user.id);
    if (propertyId) {
      claims = claims.filter((c: any) => c.unit?.propertyId === propertyId);
    }
    return NextResponse.json(claims);
  } catch (error: any) {
    console.error('[API Vacancy Claims Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch vacancy claims' }, { status: 500 });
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

    if (body.action === 'revoke') {
      const revoked = await vacancyService.revokeVacancy(
        user.id,
        body.claimId,
        user.name || 'Owner',
        ActionSource.WEB
      );
      return NextResponse.json({ success: true, claim: revoked });
    }

    if (body.action === 'repair_statuses') {
      const repaired = await vacancyService.repairUnitStatuses(user.id);
      return NextResponse.json({ success: true, repaired });
    }

    const claim = await vacancyService.claimVacancy({
      ownerId: user.id,
      unitId: body.unitId,
      month: new Date(body.month),
      effectiveMonth: body.effectiveMonth ? new Date(body.effectiveMonth) : undefined,
      vacancySource: (body.vacancySource as VacancySource) || VacancySource.RENT,
      reason: body.reason,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
    });

    return NextResponse.json({ success: true, claim });
  } catch (error: any) {
    console.error('[API Claim Vacancy Error]:', error);
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Failed to claim vacancy' }, { status });
  }
}
