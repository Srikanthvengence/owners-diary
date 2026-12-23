import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, hashPassword, verifyPassword } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { auditService } from '@/server/services/audit.service';
import { ActionSource } from '@prisma/client';
import { normalizePhone } from '@/lib/phone';

export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const profile = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      photoUrl: true,
      role: true,
      telegramChatId: true,
      themePreference: true,
      createdAt: true,
    },
  });

  return NextResponse.json(profile);
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();

    // 1. Password Change
    if (body.action === 'change_password') {
      const { currentPassword, newPassword } = body;
      const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
      if (!dbUser || !dbUser.passwordHash) {
        return NextResponse.json({ error: 'User password record not found' }, { status: 400 });
      }

      const isValid = await verifyPassword(currentPassword, dbUser.passwordHash);
      if (!isValid) {
        return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
      }

      if (!newPassword || newPassword.length < 8) {
        return NextResponse.json({ error: 'New password must be at least 8 characters' }, { status: 400 });
      }

      const newHash = await hashPassword(newPassword);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });

      await auditService.log({
        userId: user.id,
        source: ActionSource.WEB,
        action: 'UPDATE_PASSWORD',
        entity: 'User',
        entityId: user.id,
      });

      return NextResponse.json({ success: true, message: 'Password changed successfully' });
    }

    // 2. Profile details update (Name, Phone, Email, Photo, Theme)
    let normalizedPhone: string | undefined;
    if (body.phone !== undefined && body.phone.trim()) {
      normalizedPhone = normalizePhone(body.phone);
      const dupPhone = await prisma.user.findFirst({
        where: { phone: normalizedPhone, id: { not: user.id }, deletedAt: null },
      });
      if (dupPhone) {
        return NextResponse.json({ error: 'Phone number already in use by another account' }, { status: 409 });
      }
    }

    if (body.photoUrl !== undefined && body.photoUrl) {
      if (typeof body.photoUrl !== 'string' || body.photoUrl.length > 700_000) {
        return NextResponse.json({ error: 'Profile image must be under 500 KB' }, { status: 400 });
      }
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: body.name !== undefined ? body.name.trim() : undefined,
        phone: normalizedPhone,
        email: body.email !== undefined ? (body.email.trim().toLowerCase() || null) : undefined,
        photoUrl: body.photoUrl !== undefined ? body.photoUrl : undefined,
        themePreference: body.themePreference !== undefined ? body.themePreference : undefined,
      },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        photoUrl: true,
        themePreference: true,
      },
    });

    await auditService.log({
      userId: user.id,
      source: ActionSource.WEB,
      action: 'UPDATE_PROFILE',
      entity: 'User',
      entityId: user.id,
      after: { name: updated.name, email: updated.email },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('[API Update Profile Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to update profile' }, { status: 400 });
  }
}
