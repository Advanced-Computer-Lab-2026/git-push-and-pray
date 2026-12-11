import { env } from '../config/env.js';

/**
 * Feature 2: per-user rate limit for the chatbot (sliding window, in memory).
 * A local model is slow, so this also stops one user from queueing many requests.
 */
export function createRateLimiter({ windowMs = 60_000, max = env.chat.rateLimitPerMinute, now = () => Date.now() } = {}) {
  const hits = new Map();

  const middleware = (req, res, next) => {
    const key = String(req.user?._id ?? req.user?.id ?? req.ip);
    const current = now();
    const recent = (hits.get(key) || []).filter((time) => current - time < windowMs);
    if (recent.length >= max) {
      const retryAfter = Math.max(1, Math.ceil((windowMs - (current - recent[0])) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: `You're sending messages too quickly. Please wait ${retryAfter} seconds and try again.`,
      });
    }
    recent.push(current);
    hits.set(key, recent);
    return next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

export const chatRateLimit = createRateLimiter();
