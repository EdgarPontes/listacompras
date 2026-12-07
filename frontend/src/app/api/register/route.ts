import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/backend';
import {
  assertSameOrigin,
  clientIpHeader,
  errorResponse,
  HttpError,
  readJsonBody,
} from '@/lib/http';

interface RegisterResponse {
  error?: string;
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = await readJsonBody<Record<string, unknown>>(request);

    const response = await fetch(`${BACKEND_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...clientIpHeader(request) },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await response.json().catch(() => ({}))) as RegisterResponse;
    return NextResponse.json(data, {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('Falha no registro:', (error as Error).message);
    return NextResponse.json(
      { error: 'Não foi possível conectar ao backend.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
