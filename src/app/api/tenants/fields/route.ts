import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { FieldType } from '@prisma/client';

export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const fields = await prisma.tenantFieldDefinition.findMany({
    where: { ownerId: user.id, isHidden: false },
    orderBy: { order: 'asc' },
  });

  return NextResponse.json(fields);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const count = await prisma.tenantFieldDefinition.count({
      where: { ownerId: user.id },
    });

    const field = await prisma.tenantFieldDefinition.create({
      data: {
        ownerId: user.id,
        label: body.label.trim(),
        type: (body.type as FieldType) || FieldType.TEXT,
        options: Array.isArray(body.options) ? body.options : [],
        required: Boolean(body.required),
        order: count + 1,
        isDefault: false,
      },
    });

    return NextResponse.json(field);
  } catch (error: any) {
    console.error('[API Create Tenant Field Error]:', error);
    return NextResponse.json({ error: 'Failed to create field' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { id, ...data } = body;

    const existing = await prisma.tenantFieldDefinition.findFirst({
      where: { id, ownerId: user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const updated = await prisma.tenantFieldDefinition.update({
      where: { id: existing.id },
      data: {
        label: data.label !== undefined ? data.label.trim() : undefined,
        required: data.required !== undefined ? Boolean(data.required) : undefined,
        options: Array.isArray(data.options) ? data.options : undefined,
        isHidden: data.isHidden !== undefined ? Boolean(data.isHidden) : undefined,
        order: data.order !== undefined ? parseInt(data.order, 10) : undefined,
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[API Update Tenant Field Error]:', error);
    return NextResponse.json({ error: 'Failed to update field' }, { status: 400 });
  }
}
