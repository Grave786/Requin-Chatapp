function createRateLimiter({
  windowMs = 60 * 1000,
  max = 100,
  keyFn,
  message = "Too many requests. Please try again later.",
} = {}) {
  const hits = new Map();
  const MAX_KEYS = 10000;

  // Periodic cleanup of expired windows
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(k);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (typeof timer.unref === "function") {
    timer.unref();
  }

  return (req, res, next) => {
    const now = Date.now();
    const key = String(keyFn ? keyFn(req) : req.ip || "unknown");

    if (hits.size >= MAX_KEYS && !hits.has(key)) {
      const oldest = hits.keys().next().value;
      if (oldest) hits.delete(oldest);
    }

    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        status: 429,
        success: false,
        msg: message,
      });
    }

    return next();
  };
}

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyFn: (req) => {
    const id = String(
      req.body?.email || req.body?.identifier || req.body?.username || ""
    )
      .trim()
      .toLowerCase();
    return `login:${req.ip}:${id || "anon"}`;
  },
  message: "Too many login attempts. Please wait a few minutes and try again.",
});

const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyFn: (req) => `api:${req.ip}`,
});

const uploadRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: (req) => `upload:${req.identity?.subjectId || req.ip}`,
  message: "Upload rate limit exceeded. Please wait a moment.",
});

module.exports = {
  createRateLimiter,
  loginRateLimiter,
  apiRateLimiter,
  uploadRateLimiter,
};
