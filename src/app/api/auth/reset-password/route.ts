import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth';
import { auditService } from '@/server/services/audit.service';
import { ActionSource } from '@prisma/client';
import { otpService } from '@/lib/otp';
import { normalizePhone } from '@/lib/phone';

const resetPasswordSchema = z.object({
  phone: z.string().min(10),
  otp: z.string().length(6),
  newPassword: z.string().min(8),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = resetPasswordSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: 'Invalid reset details' }, { status: 400 });
    }

    const { phone, otp, newPassword } = result.data;
    let normalizedPhone: string;
    try {
      normalizedPhone = normalizePhone(phone);
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    const verification = await otpService.verifyOtp(normalizedPhone, 'forgot_password', otp, {
      consume: true,
    });
    if (!verification.valid) {
      return NextResponse.json({ error: verification.message }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { phone: normalizedPhone, deletedAt: null },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'No account found for this number. Please sign up.' },
        { status: 404 }
      );
    }

    const passwordHash = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionEpoch: { increment: 1 } },
    });

    await auditService.log({
      userId: user.id,
      source: ActionSource.WEB,
      action: 'PASSWORD_RESET',
      entity: 'User',
      entityId: user.id,
    });

    return NextResponse.json({
      success: true,
      message: 'Password reset successfully',
    });
  } catch (error) {
    console.error('[API Reset Password Error]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
