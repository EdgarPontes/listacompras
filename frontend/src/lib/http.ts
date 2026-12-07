import { isIP } from 'node:net';
import { NextRequest, NextResponse } from 'next/server';

const DEFAULT_MAX_BODY_BYTES = 16 * 1024;

/**
 * Retorna o IP mais à direita da cadeia, que é o valor acrescentado pelo proxy
 * imediatamente à frente desta aplicação.
 */
export function getClientIp(request: NextRequest): string | undefined {
  const forwarded = request.headers.get('x-forwarded-for');

  if (forwarded) {
    const candidates = forwarded
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);

    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const candidate = candidates[index].replace(/^\[|\]$/g, '');
      if (isIP(candidate)) return candidate;
    }
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp && isIP(realIp)) return realIp;

  return undefined;
}

export function clientIpHeader(request: NextRequest): Record<string, string> {
  const ip = getClientIp(request);
  return ip ? { 'X-Forwarded-For': ip } : {};
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  return NextResponse.json({ error: 'Requisição inválida.' }, { status: 400 });
}

/**
 * Exige que mutações feitas pelo navegador venham da própria origem.
 * Chamadas server-to-server, sem Origin, continuam permitidas.
 */
export function assertSameOrigin(request: NextRequest): void {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    throw new HttpError('Requisição entre origens bloqueada.', 403);
  }

  const origin = request.headers.get('origin');
  if (!origin) return;

  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!host) throw new HttpError('Origem não identificada.', 403);

  try {
    const originUrl = new URL(origin);
    const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol;

    if (originUrl.host !== host || originUrl.protocol !== `${protocol.replace(':', '')}:`) {
      throw new HttpError('Origem não autorizada.', 403);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError('Origem inválida.', 403);
  }
}

async function readLimitedText(request: NextRequest, maxBytes: number): Promise<string> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HttpError('Corpo da requisição muito grande.', 413);
  }

  if (!request.body) return '';

  return readStream(request.body, maxBytes);
}

async function readStream(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new HttpError('Corpo da requisição muito grande.', 413);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    throw new HttpError('Codificação de texto inválida.', 400);
  }
}

export async function readResponseText(
  response: Response,
  maxBytes = 6 * 1024 * 1024
): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HttpError('Resposta do backend muito grande.', 502);
  }

  if (!response.body) return '';
  return readStream(response.body, maxBytes);
}

export async function readJsonBody<T>(
  request: NextRequest,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<T> {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new HttpError('Content-Type deve ser application/json.', 415);
  }

  const text = await readLimitedText(request, maxBytes);
  if (!text) throw new HttpError('Corpo da requisição obrigatório.', 400);

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError('JSON inválido.', 400);
  }
}
