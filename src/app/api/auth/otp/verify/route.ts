import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { otpService, normalizeOtpIdentifier } from '@/lib/otp';

const verifyOtpSchema = z.object({
  phone: z.string().min(5).max(120),
  code: z.string().length(6),
  type: z.enum(['signup', 'login', 'forgot_password']).default('signup'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = verifyOtpSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: 'Invalid verification details' }, { status: 400 });
    }

    const { phone, code, type } = result.data;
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

    // For signup and forgot_password, mark verifiedAt but consume on final form submit.
    const verification = await otpService.verifyOtp(normalizedKey, type, code, {
      consume: type === 'login',
    });

    if (!verification.valid) {
      return NextResponse.json({ error: verification.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: isEmail ? 'Email verified successfully' : 'Phone verified successfully',
      phone: normalizedKey,
    });
  } catch (error) {
    console.error('[API Verify OTP Error]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
