import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { assetService } from '@/server/services/asset.service';
import { prisma } from '@/lib/prisma';
import { ActionSource } from '@prisma/client';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const unitId = searchParams.get('unitId');
  const catalogOnly = searchParams.get('catalog');

  if (catalogOnly) {
    const catalog = await assetService.getAssetCatalog(user.id);
    return NextResponse.json(catalog);
  }

  const properties = await prisma.property.findMany({
    where: { ownerId: user.id, deletedAt: null },
    include: {
      units: {
        where: { deletedAt: null, id: unitId || undefined },
        include: {
          unitAssets: { orderBy: { issuedDate: 'desc' } },
          tenancies: { where: { status: 'ACTIVE' }, include: { tenant: true } },
        },
        orderBy: { unitId: 'asc' },
      },
    },
    orderBy: { name: 'asc' },
  });

  return NextResponse.json(properties);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();

    const asset = await assetService.issueAsset({
      ownerId: user.id,
      unitId: body.unitId,
      assetName: body.assetName,
      quantity: parseInt(body.quantity, 10),
      notes: body.notes,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
    });

    return NextResponse.json(asset);
  } catch (error: any) {
    console.error('[API Issue Asset Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to issue asset' }, { status: 400 });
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
    const updated = await assetService.updateAssetQuantity(
      user.id,
      body.assetId,
      parseInt(body.quantity, 10),
      body.notes
    );
    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[API Update Asset Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to update asset' }, { status: 400 });
  }
}
