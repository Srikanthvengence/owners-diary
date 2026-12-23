import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { propertyService } from '@/server/services/property.service';
import { z } from 'zod';

const createPropertySchema = z.object({
  name: z.string().min(2, 'Property name is required'),
  code: z.string().min(2).max(5).toUpperCase(),
  address: z.string().min(3, 'Address is required'),
  notes: z.string().optional(),
});

const updatePropertySchema = z.object({
  propertyId: z.string().min(1),
  name: z.string().min(2).optional(),
  code: z.string().min(2).max(5).toUpperCase().optional(),
  address: z.string().min(3).optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    if (searchParams.get('audit') === 'true') {
      const logs = await propertyService.getPropertyAndUnitAuditLogs(user.id);
      return NextResponse.json(logs);
    }
    const properties = await propertyService.listProperties(user.id);
    return NextResponse.json(properties);
  } catch (error) {
    console.error('[API List Properties Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch properties' }, { status: 500 });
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
    const result = createPropertySchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: result.error.errors[0]?.message }, { status: 400 });
    }

    const prop = await propertyService.createProperty({
      ownerId: user.id,
      name: result.data.name,
      code: result.data.code,
      address: result.data.address,
      notes: result.data.notes,
      enteredBy: user.name || 'Owner',
    });

    return NextResponse.json(prop);
  } catch (error: any) {
    console.error('[API Create Property Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to create property' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const result = updatePropertySchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: result.error.errors[0]?.message }, { status: 400 });
    }

    const updated = await propertyService.updateProperty(
      user.id,
      result.data.propertyId,
      {
        name: result.data.name,
        code: result.data.code,
        address: result.data.address,
        notes: result.data.notes,
      },
      user.name || 'Owner'
    );

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[API Update Property Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to update property' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const propertyId = searchParams.get('id');
    const mode = searchParams.get('mode') === 'delete' ? 'delete' : 'archive';

    if (!propertyId) {
      return NextResponse.json({ error: 'Property ID is required' }, { status: 400 });
    }

    const res = await propertyService.deleteOrArchiveProperty(
      user.id,
      propertyId,
      mode,
      user.name || 'Owner'
    );

    return NextResponse.json(res);
  } catch (error: any) {
    console.error('[API Delete Property Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete/archive property' }, { status: 400 });
  }
}
