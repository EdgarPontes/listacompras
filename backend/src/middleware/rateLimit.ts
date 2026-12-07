import { NextFunction, Request, Response } from 'express';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  maxEntries?: number;
  skipSuccessfulRequests?: boolean;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Rate limiter em memória. Para mais de uma instância, substitua o Map por um
 * store compartilhado (Redis) mantendo a mesma interface.
 */
export function rateLimit({
  windowMs,
  max,
  message,
  keyGenerator,
  maxEntries = 10_000,
  skipSuccessfulRequests = false,
}: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();

  const removeExpired = () => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  };

  const cleaner = setInterval(removeExpired, windowMs);
  cleaner.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyGenerator
      ? keyGenerator(req)
      : (req.ip ?? req.socket.remoteAddress ?? 'unknown');
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxEntries) removeExpired();

      // Se ainda estiver cheio após remover expirados, remove a entrada mais antiga.
      if (buckets.size >= maxEntries) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }

      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    if (bucket.count >= max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.setHeader('RateLimit-Limit', String(max));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));
      return res.status(429).json({
        error: message ?? 'Muitas requisições. Tente novamente mais tarde.',
      });
    }

    bucket.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (skipSuccessfulRequests) {
      res.once('finish', () => {
        if (res.statusCode < 400) {
          const current = buckets.get(key);
          if (current) {
            current.count = Math.max(0, current.count - 1);
            if (current.count === 0) buckets.delete(key);
          }
        }
      });
    }

    return next();
  };
}
