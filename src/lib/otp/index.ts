import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { normalizePhone } from '@/lib/phone';

export interface IOtpProvider {
  sendOtp(phone: string, code: string): Promise<{ success: boolean; error?: string }>;
}

export class ConsoleOtpProvider implements IOtpProvider {
  async sendOtp(phone: string, code: string): Promise<{ success: boolean; error?: string }> {
    console.log(`\n==================================================`);
    console.log(`[OTP CONSOLE PROVIDER] Phone: ${phone}`);
    console.log(`[OTP CONSOLE PROVIDER] One-Time Password: ${code}`);
    console.log(`[OTP CONSOLE PROVIDER] Valid for 5 minutes.`);
    console.log(`==================================================\n`);
    return { success: true };
  }
}

export type OtpPurpose = 'signup' | 'login' | 'forgot_password';

export function normalizeOtpIdentifier(raw: string): { key: string; isEmail: boolean } {
  const trimmed = raw.trim();
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address');
    }
    return { key: email, isEmail: true };
  }
  return { key: normalizePhone(trimmed), isEmail: false };
}

function hashOtp(identifier: string, purpose: OtpPurpose, code: string): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'owners-diary-dev-otp-secret';
  return crypto.createHmac('sha256', secret).update(`${identifier}:${purpose}:${code}`).digest('hex');
}

export class OtpService {
  private provider: IOtpProvider;

  constructor() {
    const providerName = (process.env.OTP_PROVIDER || 'console').toLowerCase();
    // Placeholder switch for twilio | msg91 | firebase; defaults to console
    if (providerName === 'console') {
      this.provider = new ConsoleOtpProvider();
    } else {
      this.provider = new ConsoleOtpProvider();
    }
  }

  /**
   * Generates a 6-digit numeric OTP, stores its HMAC hash in PostgreSQL (5-min expiry),
   * enforces 30s resend cooldown and 5-requests/15-min rate limit, and dispatches via provider.
   */
  async sendOtp(
    rawIdentifier: string,
    purpose: OtpPurpose = 'login'
  ): Promise<{ success: boolean; status: number; message: string; debugCode?: string }> {
    const { key: phone } = normalizeOtpIdentifier(rawIdentifier);
    const now = new Date();

    // 1. Check 30-second resend cooldown
    const latest = await prisma.otpChallenge.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (latest) {
      const elapsedMs = now.getTime() - latest.createdAt.getTime();
      if (elapsedMs < 30 * 1000) {
        const waitSec = Math.ceil((30 * 1000 - elapsedMs) / 1000);
        return {
          success: false,
          status: 429,
          message: `Please wait ${waitSec}s before requesting another OTP.`,
        };
      }
    }

    // 2. Check 15-minute window rate limit (max 5 OTPs in 15 mins)
    const windowStart = new Date(now.getTime() - 15 * 60 * 1000);
    const recentCount = await prisma.otpChallenge.count({
      where: {
        phone,
        createdAt: { gte: windowStart },
      },
    });

    if (recentCount >= 5) {
      return {
        success: false,
        status: 429,
        message: 'Too many OTP requests. Please try again in 15 minutes.',
      };
    }

    // 3. Generate 6-digit code & store hashed in DB
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const codeHash = hashOtp(phone, purpose, code);
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

    await prisma.otpChallenge.create({
      data: {
        phone,
        purpose,
        codeHash,
        attempts: 0,
        expiresAt,
      },
    });

    await this.provider.sendOtp(phone, code);

    const providerName = (process.env.OTP_PROVIDER || 'console').toLowerCase();
    const showDevOtp =
      process.env.SHOW_DEV_OTP === 'true' &&
      (providerName === 'console' || process.env.NODE_ENV !== 'production');

    return {
      success: true,
      status: 200,
      message: 'OTP sent successfully',
      debugCode: showDevOtp ? code : undefined,
    };
  }

  /**
   * Verifies a 6-digit OTP against the latest unconsumed DB challenge.
   * Enforces max 5 wrong attempts and single-use consumption.
   */
  async verifyOtp(
    rawIdentifier: string,
    purpose: OtpPurpose,
    code: string,
    options: { consume?: boolean } = { consume: true }
  ): Promise<{ valid: boolean; message: string; challengeId?: string }> {
    const { key: phone } = normalizeOtpIdentifier(rawIdentifier);
    const cleanCode = code.trim();

    const challenge = await prisma.otpChallenge.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge) {
      return { valid: false, message: 'No active OTP found. Please request a new code.' };
    }

    if (new Date() > challenge.expiresAt) {
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });
      return { valid: false, message: 'OTP has expired. Please request a new one.' };
    }

    if (challenge.attempts >= 5) {
      return { valid: false, message: 'Too many wrong attempts. Please request a new OTP.' };
    }

    const expectedHash = hashOtp(phone, purpose, cleanCode);
    const actualBuf = Buffer.from(challenge.codeHash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    const matches =
      actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

    if (!matches) {
      const nextAttempts = challenge.attempts + 1;
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts },
      });
      const remaining = Math.max(0, 5 - nextAttempts);
      return {
        valid: false,
        message:
          remaining > 0
            ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
            : 'Too many wrong attempts. Please request a new OTP.',
      };
    }

    const now = new Date();
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: {
        verifiedAt: now,
        ...(options.consume ? { consumedAt: now } : {}),
      },
    });

    return { valid: true, message: 'Phone verified successfully', challengeId: challenge.id };
  }
}

export const otpService = new OtpService();
