import 'server-only';

/**
 * URL base do backend, usada apenas em código de servidor (route handlers e
 * middleware). Aceita BACKEND_URL ou NEXT_PUBLIC_BACKEND_URL por compatibilidade.
 */
const rawBackendUrl =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_BACKEND_URL ??
  'http://localhost:3001';

let parsedBackendUrl: URL;
try {
  parsedBackendUrl = new URL(rawBackendUrl);
} catch {
  throw new Error('BACKEND_URL inválida.');
}

if (
  !['http:', 'https:'].includes(parsedBackendUrl.protocol) ||
  parsedBackendUrl.username ||
  parsedBackendUrl.password
) {
  throw new Error('BACKEND_URL deve ser uma URL HTTP(S) sem credenciais.');
}

export const BACKEND_URL = parsedBackendUrl.toString().replace(/\/+$/, '');
