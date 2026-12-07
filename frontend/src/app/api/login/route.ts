import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/backend';
import {
  assertSameOrigin,
  clientIpHeader,
  errorResponse,
  HttpError,
  readJsonBody,
} from '@/lib/http';
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from '@/lib/session';

interface LoginResponse {
  user?: unknown;
  token?: unknown;
  error?: string;
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await readJsonBody<Record<string, unknown>>(request);

    const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...clientIpHeader(request) },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await response.json().catch(() => ({}))) as LoginResponse;

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error ?? 'Não foi possível entrar.' },
        { status: response.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (typeof data.token !== 'string' || !data.token || !data.user) {
      throw new HttpError('Resposta de autenticação inválida.', 502);
    }

    const result = NextResponse.json(
      { user: data.user },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    result.cookies.set(SESSION_COOKIE, data.token, SESSION_COOKIE_OPTIONS);
    return result;
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('Falha no login:', (error as Error).message);
    return NextResponse.json(
      { error: 'Não foi possível conectar ao backend.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
