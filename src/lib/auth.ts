import 'server-only';
import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';

import { prisma } from '@/lib/prisma';
import { auditService } from '@/server/services/audit.service';
import { ActionSource, AccessStatus, UserRole, FieldType } from '@prisma/client';
import { hashPassword, verifyPassword, isBcryptHash } from '@/lib/password';
import { normalizePhone } from '@/lib/phone';
import { otpService } from '@/lib/otp';
import { logServerEvent } from '@/lib/logger';

export { hashPassword, verifyPassword, isBcryptHash };

export const SESSION_COOKIE_NAME = 'od_session-token';
export const CSRF_COOKIE_NAME = 'od_csrf-token';
export const CALLBACK_COOKIE_NAME = 'od_callback-url';

const baseUrl =
  process.env.PUBLIC_BASE_URL ||
  process.env.NEXTAUTH_URL ||
  process.env.AUTH_URL ||
  'http://localhost:3000';
const isHttps = baseUrl.startsWith('https://');

interface LoginAttemptRecord {
  attempts: number;
  lockoutUntil?: number;
}
const loginAttempts = new Map<string, LoginAttemptRecord>();

const LOCKOUT_MS = process.env.NODE_ENV === 'production' ? 15 * 60 * 1000 : 5 * 1000;

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
        maxAge: 7 * 24 * 60 * 60,
      },
    },
    callbackUrl: {
      name: CALLBACK_COOKIE_NAME,
      options: {
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
      },
    },
    csrfToken: {
      name: CSRF_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
      },
    },
    pkceCodeVerifier: {
      name: 'od_pkce.code_verifier',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
        maxAge: 900,
      },
    },
    state: {
      name: 'od_state',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
        maxAge: 900,
      },
    },
    nonce: {
      name: 'od_nonce',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: isHttps,
      },
    },
  },
  providers: [
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          }),
        ]
      : []),
    CredentialsProvider({
      id: 'phone-password',
      name: 'Phone or Email and Password',
      credentials: {
        phone: { label: 'Phone or Email', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const rawIdentifier = credentials?.phone?.trim();
        if (!rawIdentifier || !credentials?.password) {
          throw new Error('Phone/email and password are required');
        }

        const isEmail = rawIdentifier.includes('@');
        let lookupKey: string;
        if (isEmail) {
          lookupKey = rawIdentifier.toLowerCase();
        } else {
          try {
            lookupKey = normalizePhone(rawIdentifier);
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Invalid phone number';
            throw new Error(msg);
          }
        }

        const now = Date.now();
        const record = loginAttempts.get(lookupKey) || { attempts: 0 };
        if (record.lockoutUntil && record.lockoutUntil > now) {
          const waitSecs = Math.max(1, Math.ceil((record.lockoutUntil - now) / 1000));
          throw new Error(
            waitSecs >= 60
              ? `Account temporarily locked. Please wait ${Math.ceil(waitSecs / 60)} minute(s).`
              : `Too many attempts. Please wait ${waitSecs} second(s).`
          );
        }

        const user = await prisma.user.findFirst({
          where: isEmail ? { email: lookupKey, deletedAt: null } : { phone: lookupKey, deletedAt: null },
        });

        if (!user) {
          throw new Error('NO_ACCOUNT_FOUND');
        }

        if (!user.passwordHash) {
          throw new Error('Please sign in with OTP or reset your password');
        }

        if (!isBcryptHash(user.passwordHash)) {
          logServerEvent('WARN', 'Legacy non-bcrypt password hash detected during login', {
            userId: user.id,
          });
          throw new Error('LEGACY_HASH_RESET_REQUIRED');
        }

        const isValid = await verifyPassword(credentials.password, user.passwordHash);
        if (!isValid) {
          record.attempts += 1;
          if (record.attempts >= 5) {
            record.lockoutUntil = now + LOCKOUT_MS;
          }
          loginAttempts.set(lookupKey, record);
          throw new Error('Incorrect phone/email or password');
        }

        loginAttempts.delete(lookupKey);
        await auditService.log({
          userId: user.id,
          source: ActionSource.WEB,
          action: 'LOGIN_SUCCESS',
          entity: 'User',
          entityId: user.id,
        });

        return {
          id: user.id,
          role: user.role,
          accessStatus: user.accessStatus,
          sessionEpoch: user.sessionEpoch,
        } as {
          id: string;
          role: UserRole;
          accessStatus: AccessStatus;
          sessionEpoch: number;
        };
      },
    }),
    CredentialsProvider({
      id: 'phone-otp',
      name: 'Phone and OTP',
      credentials: {
        phone: { label: 'Phone', type: 'text' },
        otp: { label: 'OTP', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.phone || !credentials?.otp) {
          throw new Error('Phone number and 6-digit OTP are required');
        }

        let phone: string;
        try {
          phone = normalizePhone(credentials.phone);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Invalid phone number';
          throw new Error(msg);
        }

        const user = await prisma.user.findFirst({ where: { phone, deletedAt: null } });
        if (!user) {
          throw new Error('NO_ACCOUNT_FOUND');
        }

        const verification = await otpService.verifyOtp(phone, 'login', credentials.otp, {
          consume: true,
        });

        if (!verification.valid) {
          throw new Error(verification.message);
        }

        await auditService.log({
          userId: user.id,
          source: ActionSource.WEB,
          action: 'LOGIN_OTP_SUCCESS',
          entity: 'User',
          entityId: user.id,
        });

        return {
          id: user.id,
          role: user.role,
          accessStatus: user.accessStatus,
          sessionEpoch: user.sessionEpoch,
        } as {
          id: string;
          role: UserRole;
          accessStatus: AccessStatus;
          sessionEpoch: number;
        };
      },
    }),
  ],
  callbacks: {
    // Minimal JWT payload: ONLY id, role, accessStatus, sessionEpoch (< 2 KB cookie)
    async jwt({ token, user }) {
      if (user) {
        const u = user as unknown as {
          id: string;
          role?: string;
          accessStatus?: string;
          sessionEpoch?: number;
        };
        token.id = u.id;
        token.role = u.role || 'OWNER';
        token.accessStatus = u.accessStatus || 'PENDING';
        token.sessionEpoch = u.sessionEpoch ?? 1;
        delete (token as Record<string, unknown>).name;
        delete (token as Record<string, unknown>).email;
        delete (token as Record<string, unknown>).picture;
        return token;
      }

      if (token.id) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: {
              role: true,
              accessStatus: true,
              sessionEpoch: true,
              deletedAt: true,
            },
          });
          if (!dbUser || dbUser.deletedAt || dbUser.sessionEpoch !== (token.sessionEpoch ?? 1)) {
            return { invalidated: true } as typeof token;
          }
          token.role = dbUser.role;
          token.accessStatus = dbUser.accessStatus;
          token.sessionEpoch = dbUser.sessionEpoch;
        } catch (err) {
          logServerEvent('ERROR', 'JWT callback DB lookup failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (!token || (token as { invalidated?: boolean }).invalidated || !token.id) {
        return { expires: session.expires } as typeof session;
      }
      if (session.user) {
        const sUser = session.user as unknown as {
          id?: string;
          role?: string;
          accessStatus?: string;
          sessionEpoch?: number;
        };
        sUser.id = token.id as string;
        sUser.role = token.role as string;
        sUser.accessStatus = token.accessStatus as string;
        sUser.sessionEpoch = (token.sessionEpoch as number) ?? 1;
      }
      return session;
    },

    async signIn({ user, account }) {
      if (account?.provider === 'google') {
        const email = user.email?.trim().toLowerCase();
        if (!email) return false;

        let dbUser = await prisma.user.findFirst({
          where: { email, deletedAt: null },
        });

        if (!dbUser) {
          dbUser = await prisma.$transaction(async (tx) => {
            const created = await tx.user.create({
              data: {
                name: user.name || 'Property Owner',
                email,
                photoUrl: user.image || null,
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
                data: { ownerId: created.id, ...field },
              });
            }

            return created;
          });
        }

        const mutableUser = user as unknown as {
          id: string;
          role: UserRole;
          accessStatus: AccessStatus;
          sessionEpoch: number;
        };
        mutableUser.id = dbUser.id;
        mutableUser.role = dbUser.role;
        mutableUser.accessStatus = dbUser.accessStatus;
        mutableUser.sessionEpoch = dbUser.sessionEpoch;
      }
      return true;
    },
  },
  logger: {
    error(code, metadata) {
      logServerEvent('ERROR', `NextAuth error: ${code}`, {
        code,
        detail: metadata instanceof Error ? metadata.message : String(metadata),
      });
    },
    warn(code) {
      logServerEvent('WARN', `NextAuth warn: ${code}`);
    },
  },
  secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,
};
