import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL } from '@/lib/backend';
import {
  assertSameOrigin,
  clientIpHeader,
  errorResponse,
  HttpError,
  readJsonBody,
  readResponseText,
} from '@/lib/http';
import { getSessionToken } from '@/lib/session';

const MAX_BODY_BYTES = 1024 * 1024;
const SAFE_METHODS = new Set(['GET', 'HEAD']);

/**
 * O proxy só aceita caminhos internos da API, mantendo a mesma origem do
 * backend configurado e evitando SSRF para hosts arbitrários.
 */
function resolveBackendUrl(raw: string | null): URL {
  if (!raw || !raw.startsWith('/api/') || raw.startsWith('//') || raw.includes('://')) {
    throw new HttpError('URL inválida. Use um caminho interno começando com /api/.', 400);
  }

  const base = new URL(BACKEND_URL);
  const target = new URL(raw, base);

  if (target.origin !== base.origin || !target.pathname.startsWith('/api/')) {
    throw new HttpError('Destino inválido.', 400);
  }

  return target;
}

async function parseBody(text: string) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('Resposta do backend não é JSON válido.', 502);
  }
}

async function forward(req: NextRequest, method: string) {
  try {
    if (!SAFE_METHODS.has(method)) assertSameOrigin(req);

    const target = resolveBackendUrl(req.nextUrl.searchParams.get('url'));
    const token = await getSessionToken();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...clientIpHeader(req),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const init: RequestInit = {
      method,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    };

    if (!['GET', 'HEAD', 'DELETE'].includes(method)) {
      const body = await readJsonBody<unknown>(req, MAX_BODY_BYTES);
      init.body = JSON.stringify(body);
    }

    const response = await fetch(target, init);

    if (response.status === 204) {
      return new NextResponse(null, { status: 204 });
    }

    const text = await readResponseText(response);
    const data = await parseBody(text);
    return NextResponse.json(data, {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('Falha ao encaminhar requisição para o backend:', (error as Error).message);
    return NextResponse.json(
      { error: 'Não foi possível conectar ao backend.' },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return forward(req, 'GET');
}

export async function POST(req: NextRequest) {
  return forward(req, 'POST');
}

export async function PUT(req: NextRequest) {
  return forward(req, 'PUT');
}

export async function PATCH(req: NextRequest) {
  return forward(req, 'PATCH');
}

export async function DELETE(req: NextRequest) {
  return forward(req, 'DELETE');
}
