import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { adminService } from '@/server/services/admin.service';
import { z } from 'zod';

const accessModeSchema = z.object({
  mode: z.enum(['MANUAL', 'SUBSCRIPTION']),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const adminUser = session?.user as unknown as { role?: string; id: string };

  if (adminUser?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const result = accessModeSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: 'Invalid mode' }, { status: 400 });
    }

    const updated = await adminService.setAccessMode(adminUser.id, result.data.mode);
    return NextResponse.json({ success: true, setting: updated });
  } catch (error) {
    console.error('[Admin Set Access Mode Error]:', error);
    return NextResponse.json({ error: 'Failed to update access mode' }, { status: 500 });
  }
}
