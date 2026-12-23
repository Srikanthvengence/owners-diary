import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { adminService } from '@/server/services/admin.service';
import { AccessStatus } from '@prisma/client';
import { z } from 'zod';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { role?: string; id?: string };

  if (user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = (searchParams.get('status') as AccessStatus) || undefined;
  const search = searchParams.get('search') || undefined;

  const [stats, usersData] = await Promise.all([
    adminService.getDashboardCounts(),
    adminService.listUsers({ status, search }),
  ]);

  return NextResponse.json({
    stats,
    users: usersData.users,
    total: usersData.total,
  });
}

const updateStatusSchema = z.object({
  userId: z.string(),
  status: z.enum(['PENDING', 'APPROVED', 'DENIED', 'SUSPENDED']),
  reason: z.string().optional(),
});

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const adminUser = session?.user as unknown as { role?: string; id: string };

  if (adminUser?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const result = updateStatusSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
    }

    const { userId, status, reason } = result.data;
    const updated = await adminService.updateUserStatus(
      adminUser.id,
      userId,
      status as AccessStatus,
      reason
    );

    return NextResponse.json({ success: true, user: updated });
  } catch (error) {
    console.error('[Admin Update User Status Error]:', error);
    return NextResponse.json({ error: 'Failed to update user status' }, { status: 500 });
  }
}
