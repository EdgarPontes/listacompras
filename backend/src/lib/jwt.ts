import jwt, { JwtPayload } from 'jsonwebtoken';
import { UnauthorizedError } from '../errors';

const JWT_ALGORITHM = 'HS256' as const;
const JWT_EXPIRES_IN = '1h' as const;

function getJwtIssuer(): string {
  return process.env.JWT_ISSUER || 'lista-compras-api';
}

function getJwtAudience(): string {
  return process.env.JWT_AUDIENCE || 'lista-compras-web';
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET deve ter pelo menos 32 bytes.');
  }

  return secret;
}

export function assertJwtConfiguration(): void {
  getJwtSecret();
}

export function signSessionToken(userId: string, sessionId: string): string {
  return jwt.sign({ userId }, getJwtSecret(), {
    algorithm: JWT_ALGORITHM,
    issuer: getJwtIssuer(),
    audience: getJwtAudience(),
    subject: userId,
    jwtid: sessionId,
    expiresIn: JWT_EXPIRES_IN,
  });
}

export function verifySessionToken(token: string): { userId: string; sessionId: string } {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_ALGORITHM],
      issuer: getJwtIssuer(),
      audience: getJwtAudience(),
    }) as JwtPayload;

    const userId = typeof decoded.userId === 'string' ? decoded.userId : decoded.sub;
    const sessionId = decoded.jti;

    if (!userId || typeof userId !== 'string' || !sessionId || typeof sessionId !== 'string') {
      throw new UnauthorizedError('Token inválido.');
    }

    return { userId, sessionId };
  } catch (error) {
    if (error instanceof UnauthorizedError) throw error;
    throw new UnauthorizedError('Token inválido ou expirado.');
  }
}
