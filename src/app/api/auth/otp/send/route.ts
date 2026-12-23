import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { otpService, normalizeOtpIdentifier } from '@/lib/otp';
import { prisma } from '@/lib/prisma';

const sendOtpSchema = z.object({
  phone: z.string().min(5).max(120),
  type: z.enum(['signup', 'login', 'forgot_password']).default('signup'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = sendOtpSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit phone number or email address' },
        { status: 400 }
      );
    }

    const { phone, type } = result.data;
    let normalizedKey: string;
    let isEmail = false;
    try {
      const parsed = normalizeOtpIdentifier(phone);
      normalizedKey = parsed.key;
      isEmail = parsed.isEmail;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid phone or email';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const existingUser = await prisma.user.findFirst({
      where: isEmail
        ? { email: normalizedKey, deletedAt: null }
        : { phone: normalizedKey, deletedAt: null },
    });

    if (type === 'signup' && existingUser) {
      return NextResponse.json(
        {
          error: 'This account is already registered. Please sign in.',
          code: 'ALREADY_REGISTERED',
        },
        { status: 409 }
      );
    }

    if ((type === 'login' || type === 'forgot_password') && !existingUser) {
      return NextResponse.json(
        {
          error: 'No account found. Please sign up.',
          code: 'NO_ACCOUNT_FOUND',
        },
        { status: 404 }
      );
    }

    const sendRes = await otpService.sendOtp(normalizedKey, type);
    if (!sendRes.success) {
      return NextResponse.json({ error: sendRes.message }, { status: sendRes.status });
    }

    return NextResponse.json({
      success: true,
      message: 'OTP sent successfully',
      phone: normalizedKey,
      debugCode: sendRes.debugCode,
    });
  } catch (error) {
    console.error('[API Send OTP Error]:', error);
    return NextResponse.json(
      { error: 'Internal server error while sending OTP' },
      { status: 500 }
    );
  }
}
