import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { dashboardService } from '@/server/services/dashboard.service';
import { getCurrentFinancialYear } from '@/lib/date';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized or access pending approval' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const periodType = (searchParams.get('periodType') as 'FY' | 'CY') || 'FY';
  const yearValue = searchParams.get('yearValue') || (periodType === 'FY' ? getCurrentFinancialYear() : new Date().getFullYear().toString());

  try {
    const data = await dashboardService.getDashboardData(user.id, {
      periodType,
      yearValue,
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error('[API Dashboard Error]:', error);
    return NextResponse.json({ error: 'Failed to load dashboard metrics' }, { status: 500 });
  }
}
