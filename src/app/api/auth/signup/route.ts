import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth';
import { auditService } from '@/server/services/audit.service';
import { ActionSource, AccessStatus, UserRole, FieldType } from '@prisma/client';
import { normalizePhone } from '@/lib/phone';

const signupSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  phone: z.string().optional().or(z.literal('')),
  email: z.string().email('Please enter a valid email address').optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = signupSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error.errors[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }

    const { name, phone, email, password } = result.data;
    const rawPhone = phone?.trim() || '';
    const cleanEmail = email?.trim() ? email.trim().toLowerCase() : null;

    if (!rawPhone && !cleanEmail) {
      return NextResponse.json(
        { error: 'Please provide a phone number or email address.' },
        { status: 400 }
      );
    }

    let normalizedPhone: string | null = null;
    if (rawPhone) {
      try {
        normalizedPhone = normalizePhone(rawPhone);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Invalid phone number';
        return NextResponse.json({ error: message }, { status: 400 });
      }
    }

    const candidateKeys = [normalizedPhone, cleanEmail].filter((v): v is string => Boolean(v));

    // Require a verified OTP challenge within the last 15 minutes for phone or email
    const verifiedChallenge = await prisma.otpChallenge.findFirst({
      where: {
        phone: { in: candidateKeys },
        purpose: 'signup',
        consumedAt: null,
        verifiedAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!verifiedChallenge) {
      return NextResponse.json(
        { error: 'Please verify your phone number or email with OTP before creating an account.' },
        { status: 400 }
      );
    }

    if (normalizedPhone) {
      const existingPhone = await prisma.user.findFirst({
        where: { phone: normalizedPhone, deletedAt: null },
      });
      if (existingPhone) {
        return NextResponse.json(
          {
            error: 'This account is already registered. Please sign in.',
            code: 'ALREADY_REGISTERED',
          },
          { status: 409 }
        );
      }
    }

    if (cleanEmail) {
      const existingEmail = await prisma.user.findFirst({
        where: { email: cleanEmail, deletedAt: null },
      });
      if (existingEmail) {
        return NextResponse.json(
          {
            error: 'This account is already registered. Please sign in.',
            code: 'ALREADY_REGISTERED',
          },
          { status: 409 }
        );
      }
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.$transaction(async (tx) => {
      await tx.otpChallenge.update({
        where: { id: verifiedChallenge.id },
        data: { consumedAt: new Date() },
      });

      const newUser = await tx.user.create({
        data: {
          name: name.trim(),
          phone: normalizedPhone,
          email: cleanEmail,
          passwordHash,
          role: UserRole.OWNER,
          accessStatus: AccessStatus.PENDING,
        },
      });

      const defaultFields = [
        { label: 'Name', type: FieldType.TEXT, required: true, order: 1, isDefault: true },
        { label: 'Phone Number', type: FieldType.PHONE, required: true, order: 2, isDefault: true },
        { label: 'Aadhaar Number', type: FieldType.TEXT, required: true, order: 3, isDefault: true },
        { label: "Father's Name", type: FieldType.TEXT, required: false, order: 4, isDefault: true },
        { label: 'Emergency Contact Number', type: FieldType.PHONE, required: false, order: 5, isDefault: true },
      ];

      for (const field of defaultFields) {
        await tx.tenantFieldDefinition.create({
          data: {
            ownerId: newUser.id,
            ...field,
          },
        });
      }

      return newUser;
    });

    await auditService.log({
      userId: user.id,
      source: ActionSource.WEB,
      action: 'USER_SIGNUP',
      entity: 'User',
      entityId: user.id,
    });

    return NextResponse.json({
      success: true,
      message: 'Account created successfully. Awaiting administrator approval.',
    });
  } catch (error) {
    console.error('[API Signup Error]:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
