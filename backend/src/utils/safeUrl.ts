import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { AppError, BadRequestError } from '../errors';

const MAX_URL_LENGTH = 2_048;
const MAX_RESPONSE_BYTES = 5_000_000;
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TOTAL_FETCH_MS = 20_000;

interface ResolvedAddress {
  address: string;
  family: number;
}

interface RequestResult {
  statusCode: number;
  location?: string;
  body?: string;
}

function ipv4ToNumber(address: string): number | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;

  const octets = parts.map(part => Number(part));
  if (octets.some(octet => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return null;
  }

  return (
    ((octets[0] << 24) >>> 0) +
    (octets[1] << 16) +
    (octets[2] << 8) +
    octets[3]
  ) >>> 0;
}

function isInIpv4Range(value: number, base: string, prefixLength: number): boolean {
  const baseValue = ipv4ToNumber(base);
  if (baseValue === null) return false;

  const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
  return (value & mask) === (baseValue & mask);
}

function isPublicIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  if (value === null) return false;

  const blockedRanges: Array<[string, number]> = [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ];

  return !blockedRanges.some(([base, prefix]) => isInIpv4Range(value, base, prefix));
}

function expandIpv6(address: string): number[] | null {
  const normalized = address.toLowerCase().split('%')[0].replace(/^\[|\]$/g, '');

  if (!normalized.includes(':')) return null;

  let source = normalized;
  const ipv4Match = source.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4Match) {
    const ipv4 = ipv4ToNumber(ipv4Match[1]);
    if (ipv4 === null) return null;
    source = source.slice(0, -ipv4Match[1].length);
    source += `${((ipv4 >>> 16) & 0xffff).toString(16)}:${(ipv4 & 0xffff).toString(16)}`;
  }

  const halves = source.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;

  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;

  const groups = [
    ...left,
    ...Array.from({ length: missing }, () => '0'),
    ...right,
  ];

  if (groups.length !== 8) return null;

  const parsed = groups.map(group => Number.parseInt(group, 16));
  if (parsed.some(group => !Number.isInteger(group) || group < 0 || group > 0xffff)) {
    return null;
  }

  return parsed;
}

function isPublicIpv6(address: string): boolean {
  const groups = expandIpv6(address);
  if (!groups) return false;

  const isZeroPrefix = groups.slice(0, 5).every(group => group === 0);

  // IPv4 mapeado em IPv6.
  if (isZeroPrefix && groups[5] === 0xffff) {
    const ipv4 = `${groups[6] >>> 8}.${groups[6] & 0xff}.${groups[7] >>> 8}.${groups[7] & 0xff}`;
    return isPublicIpv4(ipv4);
  }

  // :: e ::1
  if (groups.every(group => group === 0)) return false;
  if (isZeroPrefix && groups[5] === 0 && groups[6] === 0 && groups[7] === 1) return false;

  // 6to4: valida também o IPv4 incorporado.
  if (groups[0] === 0x2002) {
    const ipv4 = `${groups[1] >>> 8}.${groups[1] & 0xff}.${groups[2] >>> 8}.${groups[2] & 0xff}`;
    return isPublicIpv4(ipv4);
  }

  // Documentação, multicast, link-local e unique-local.
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false;
  if (groups[0] >= 0xff00) return false;
  if ((groups[0] & 0xfe00) === 0xfc00) return false;
  if ((groups[0] & 0xffc0) === 0xfe80) return false;

  // Somente unicast global 2000::/3.
  return groups[0] >= 0x2000 && groups[0] <= 0x3fff;
}

export function isPublicIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isPublicIpv4(address);
  if (family === 6) return isPublicIpv6(address);
  return false;
}

function normalizeHostname(url: URL): string {
  return url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
}

async function resolvePublicAddress(url: URL): Promise<ResolvedAddress> {
  const hostname = normalizeHostname(url);

  if (!hostname || hostname.endsWith('.')) {
    throw new BadRequestError('Host não permitido.');
  }

  const literalFamily = isIP(hostname);
  if (literalFamily !== 0) {
    if (!isPublicIp(hostname)) throw new BadRequestError('Host não permitido.');
    return { address: hostname, family: literalFamily };
  }

  let addresses: ResolvedAddress[];
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new BadRequestError('Não foi possível resolver o host da URL.');
  }

  if (addresses.length === 0 || addresses.some(item => !isPublicIp(item.address))) {
    throw new BadRequestError('Host não permitido.');
  }

  // O endereço validado é usado diretamente na conexão, evitando DNS rebinding.
  // Prefere IPv4 por compatibilidade, mantendo IPv6 quando for a única opção.
  return addresses.find(item => item.family === 4) ?? addresses[0];
}

export function parseSafePublicUrl(raw: string): URL {
  if (!raw || raw.length > MAX_URL_LENGTH) {
    throw new BadRequestError('URL inválida ou muito longa.');
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new BadRequestError('URL inválida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestError('A URL deve usar http ou https.');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestError('A URL não pode conter credenciais.');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new BadRequestError('Porta não permitida.');
  }

  return parsed;
}

async function requestText(url: URL, timeoutMs: number): Promise<RequestResult> {
  const resolved = await resolvePublicAddress(url);
  const transport = url.protocol === 'https:' ? https : http;
  const hostname = normalizeHostname(url);

  return new Promise<RequestResult>((resolve, reject) => {
    let settled = false;

    const finishReject = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: resolved.address,
        family: resolved.family,
        port: url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80,
        method: 'GET',
        path: `${url.pathname}${url.search}`,
        headers: {
          Host: url.host,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
          Connection: 'close',
          'User-Agent': 'Mozilla/5.0 (compatible; ListaComprasBot/1.0)',
        },
        ...(url.protocol === 'https:' && isIP(hostname) === 0
          ? { servername: hostname }
          : {}),
      },
      response => {
        const statusCode = response.statusCode ?? 0;

        if (statusCode >= 300 && statusCode < 400) {
          const location = response.headers.location;
          response.resume();

          if (!location) {
            return finishReject(new AppError('Redirecionamento inválido.', 502));
          }

          if (settled) return;
          settled = true;
          return resolve({ statusCode, location });
        }

        if (statusCode < 200 || statusCode >= 300) {
          response.resume();
          return finishReject(new AppError('Falha ao buscar o cupom fiscal.', 502));
        }

        const contentEncoding = response.headers['content-encoding'];
        if (contentEncoding && contentEncoding !== 'identity') {
          response.resume();
          return finishReject(new AppError('Codificação de resposta não suportada.', 502));
        }

        const declaredLength = Number(response.headers['content-length']);
        if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
          response.resume();
          return finishReject(new AppError('Resposta remota muito grande.', 502));
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        response.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;

          if (totalBytes > MAX_RESPONSE_BYTES) {
            response.destroy();
            return finishReject(new AppError('Resposta remota muito grande.', 502));
          }

          chunks.push(chunk);
        });

        response.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({ statusCode, body: Buffer.concat(chunks).toString('utf8') });
        });

        response.on('aborted', () => {
          finishReject(new AppError('Conexão remota interrompida.', 502));
        });

        response.on('error', () => {
          finishReject(new AppError('Falha ao ler a resposta remota.', 502));
        });
      }
    );

    request.setTimeout(timeoutMs, () => {
      request.destroy();
      finishReject(new AppError('Tempo limite ao buscar o cupom fiscal.', 504));
    });

    request.on('error', () => {
      finishReject(new AppError('Não foi possível buscar o cupom fiscal.', 502));
    });

    request.end();
  });
}

/**
 * Busca uma URL pública com validação de IP, proteção contra DNS rebinding,
 * bloqueio de redes privadas, limite de tamanho e redirects revalidados.
 */
export async function fetchPublicText(rawUrl: string): Promise<string> {
  let current = parseSafePublicUrl(rawUrl);
  const deadline = Date.now() + MAX_TOTAL_FETCH_MS;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new AppError('Tempo limite ao buscar o cupom fiscal.', 504);
    }

    const result = await requestText(current, Math.min(REQUEST_TIMEOUT_MS, remaining));

    if (result.body !== undefined) {
      return result.body;
    }

    if (redirectCount === MAX_REDIRECTS) {
      throw new BadRequestError('Muitos redirecionamentos.');
    }

    try {
      current = parseSafePublicUrl(new URL(result.location!, current).toString());
    } catch (error) {
      if (error instanceof BadRequestError) throw error;
      throw new BadRequestError('Redirecionamento inválido.');
    }
  }

  throw new BadRequestError('Muitos redirecionamentos.');
}
