import { NextRequest, NextResponse } from 'next/server';

const AUTH_COOKIE_BASES = [
  'od_session-token',
  'od_csrf-token',
  'od_callback-url',
  'od_pkce.code_verifier',
  'od_state',
  'od_nonce',
  'next-auth.session-token',
  'next-auth.csrf-token',
  'next-auth.callback-url',
  '__Secure-next-auth.session-token',
  '__Host-next-auth.csrf-token',
  'authjs.session-token',
  'authjs.csrf-token',
  'authjs.callback-url',
];

function clearAuthCookiesOnResponse(req: NextRequest, res: NextResponse) {
  const allCookies = req.cookies.getAll();
  const namesToClear = new Set<string>(AUTH_COOKIE_BASES);

  for (const c of allCookies) {
    if (
      c.name.startsWith('od_') ||
      c.name.startsWith('next-auth.') ||
      c.name.startsWith('__Secure-next-auth.') ||
      c.name.startsWith('__Host-next-auth.') ||
      c.name.startsWith('authjs.')
    ) {
      namesToClear.add(c.name);
    }
  }

  for (const name of Array.from(namesToClear)) {
    res.cookies.set(name, '', {
      path: '/',
      maxAge: 0,
      expires: new Date(0),
      httpOnly: true,
      sameSite: 'lax',
    });
  }
}

export async function GET(req: NextRequest) {
  const loginUrl = new URL('/login', req.url);
  const res = NextResponse.redirect(loginUrl);
  clearAuthCookiesOnResponse(req, res);
  return res;
}

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  clearAuthCookiesOnResponse(req, res);
  return res;
}
