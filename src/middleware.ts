import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

const SESSION_COOKIE_NAME = 'od_session-token';

const PUBLIC_PATHS = new Set(['/login', '/signup', '/forgot-password']);

function isStaticOrApi(pathname: string): boolean {
  return (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/icons') ||
    pathname === '/favicon.svg' ||
    pathname === '/manifest.json' ||
    pathname === '/robots.txt'
  );
}

function hasLegacyOrOversizedCookies(req: NextRequest): boolean {
  return req.cookies.getAll().some(
    (c) =>
      c.name.startsWith('next-auth.') ||
      c.name.startsWith('__Secure-next-auth.') ||
      c.name.startsWith('__Host-next-auth.') ||
      c.name.startsWith('authjs.') ||
      (c.name.startsWith('od_') && c.value.length > 2048)
  );
}

function clearBadAuthCookies(req: NextRequest, res: NextResponse) {
  for (const c of req.cookies.getAll()) {
    if (
      c.name.startsWith('od_') ||
      c.name.startsWith('next-auth.') ||
      c.name.startsWith('__Secure-next-auth.') ||
      c.name.startsWith('__Host-next-auth.') ||
      c.name.startsWith('authjs.')
    ) {
      res.cookies.set(c.name, '', {
        path: '/',
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
        sameSite: 'lax',
      });
    }
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isStaticOrApi(pathname)) {
    return NextResponse.next();
  }

  type DecodedToken = {
    id?: string;
    role?: string;
    accessStatus?: string;
    invalidated?: boolean;
  };
  let token: DecodedToken | null = null;
  let hadBadCookie = false;

  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  const hasOdSessionCookie = req.cookies.getAll().some((c) => c.name.startsWith('od_session-token'));
  if (hasLegacyOrOversizedCookies(req)) {
    hadBadCookie = true;
  }

  if (hasOdSessionCookie) {
    try {
      const decoded = await getToken({
        req,
        secret,
        cookieName: SESSION_COOKIE_NAME,
      });
      if (decoded && !decoded.invalidated && decoded.id) {
        token = decoded as unknown as DecodedToken;
      } else {
        hadBadCookie = true;
      }
    } catch {
      // Undecryptable / stale / garbage cookie -> treat as signed out and clear it
      token = null;
      hadBadCookie = true;
    }
  }

  const isPublic = PUBLIC_PATHS.has(pathname);

  let response: NextResponse;

  if (!token) {
    if (isPublic) {
      response = NextResponse.next();
    } else {
      response = NextResponse.redirect(new URL('/login', req.url));
    }
  } else {
    const status = token.accessStatus;
    const role = token.role;

    if (status === 'PENDING') {
      response =
        pathname === '/awaiting-approval'
          ? NextResponse.next()
          : NextResponse.redirect(new URL('/awaiting-approval', req.url));
    } else if (status === 'DENIED' || status === 'SUSPENDED') {
      response =
        pathname === '/access-denied'
          ? NextResponse.next()
          : NextResponse.redirect(new URL('/access-denied', req.url));
    } else if (status === 'APPROVED') {
      if (pathname.startsWith('/admin') && role !== 'ADMIN') {
        response = NextResponse.redirect(new URL('/dashboard', req.url));
      } else if (
        isPublic ||
        pathname === '/' ||
        pathname === '/awaiting-approval' ||
        pathname === '/access-denied'
      ) {
        response = NextResponse.redirect(new URL('/dashboard', req.url));
      } else {
        response = NextResponse.next();
      }
    } else {
      hadBadCookie = true;
      response = isPublic
        ? NextResponse.next()
        : NextResponse.redirect(new URL('/login', req.url));
    }
  }

  if (hadBadCookie) {
    clearBadAuthCookies(req, response);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
