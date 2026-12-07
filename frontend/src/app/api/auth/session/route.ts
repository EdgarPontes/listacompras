import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/backend';
import { assertSameOrigin, HttpError } from '@/lib/http';
import {
  getAuthenticatedUser,
  getSessionToken,
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
} from '@/lib/session';

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Não autenticado.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { authenticated: true, user },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Requisição inválida.' },
      { status }
    );
  }

  const token = await getSessionToken();

  if (token) {
    try {
      await fetch(`${BACKEND_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(3_000),
      });
    } catch {
      // O cookie local ainda é removido mesmo se o backend estiver indisponível.
    }
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, '', {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: 0,
    expires: new Date(0),
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
