import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { BACKEND_URL } from './lib/backend';
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from './lib/session-cookie';

const PROTECTED_PREFIXES = ['/dashboard', '/lists'];

async function isValidSession(token: string): Promise<boolean | null> {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3_000),
    });

    if (response.ok) return true;
    if (response.status === 401 || response.status === 403) return false;
    return null;
  } catch {
    // Uma indisponibilidade do backend não deve apagar uma sessão válida.
    return null;
  }
}

function redirectToLogin(req: NextRequest): NextResponse {
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = '';
  loginUrl.searchParams.set('next', `${req.nextUrl.pathname}${req.nextUrl.search}`);

  const response = NextResponse.redirect(loginUrl);
  response.cookies.set(SESSION_COOKIE, '', {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: 0,
    expires: new Date(0),
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return redirectToLogin(req);

  const valid = await isValidSession(token);
  if (valid === false) return redirectToLogin(req);

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/lists/:path*'],
};
