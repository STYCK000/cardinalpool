import { Request, Response, NextFunction } from 'express';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  code?: string;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

/**
 * Lightweight, zero-dependency fixed-window rate limiter with standard RateLimit headers
 * and bounded memory cleanup. Uses req.ip (respecting app.set('trust proxy', 1)).
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  const {
    windowMs,
    max,
    code = 'RATE_LIMIT_EXCEEDED',
    message = 'Too many requests. Please pause a moment and try again.',
    keyGenerator = (req) => req.ip || 'unknown',
  } = options;

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }, Math.max(30_000, windowMs));
  sweepTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = keyGenerator(req);
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS) {
        // Evict expired entries first; if still full, drop oldest key
        for (const [k, b] of buckets.entries()) {
          if (b.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size >= MAX_BUCKETS) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const resetSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSec));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(resetSec));
      res.status(429).json({
        error: code,
        message,
        retryAfterSeconds: resetSec,
      });
      return;
    }

    next();
  };
}

export const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many requests from this network. Please wait a few minutes.',
});

export const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  code: 'AUTH_RATE_LIMITED',
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${req.ip || 'unknown'}:${email || req.path}`;
  },
});

export const pinVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  code: 'PIN_RATE_LIMITED',
  message: 'Too many completion verification attempts. Please wait a few minutes.',
  keyGenerator: (req) => `${req.user?.id || req.ip || 'unknown'}:${req.params?.id || 'trip'}`,
});
