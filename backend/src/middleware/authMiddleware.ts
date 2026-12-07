import { Request, Response, NextFunction } from 'express';
import { verifySessionToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';

export interface AuthRequest extends Request {
  userId?: string;
  sessionId?: string;
}

export const authMiddleware = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authorization = req.headers.authorization;
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match?.[1]) {
    return res.status(401).json({ error: 'Autenticação necessária.' });
  }

  let tokenData: { userId: string; sessionId: string };
  try {
    tokenData = verifySessionToken(match[1]);
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado.' });
  }

  try {
    const session = await prisma.session.findUnique({
      where: { id: tokenData.sessionId },
      select: { userId: true, expiresAt: true, revokedAt: true },
    });

    if (
      !session ||
      session.userId !== tokenData.userId ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    }

    req.userId = session.userId;
    req.sessionId = tokenData.sessionId;
    return next();
  } catch (error) {
    return next(error);
  }
};
