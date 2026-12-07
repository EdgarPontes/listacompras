import { NextFunction, Request, Response } from 'express';

/**
 * CORS restrito aos origins configurados em CORS_ORIGINS.
 * Ex.: CORS_ORIGINS="http://localhost:3000,https://meuapp.com"
 */
export function corsMiddleware(allowedOrigins: string[]) {
  if (allowedOrigins.includes('*')) {
    throw new Error('CORS_ORIGINS não pode usar "*". Informe as origens exatas.');
  }

  const allowed = new Set(allowedOrigins);

  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;

    if (origin) {
      res.setHeader('Vary', 'Origin');
      if (allowed.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
    }

    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');

    if (req.method === 'OPTIONS') {
      if (origin && !allowed.has(origin)) {
        return res.status(403).json({ error: 'Origem não autorizada.' });
      }
      return res.sendStatus(204);
    }

    return next();
  };
}
