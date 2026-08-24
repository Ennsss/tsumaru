import type { MiddlewareHandler } from "hono";
import { secureHeaders } from "hono/secure-headers";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

type Bucket = { count: number; resetAt: number };

function clientAddress(headers: Headers) {
  return headers.get("cf-connecting-ip")
    ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
}

export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
  const buckets = new Map<string, Bucket>();

  return async (c, next) => {
    const now = Date.now();
    const key = clientAddress(c.req.raw.headers);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.limit - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    c.header("RateLimit-Limit", String(options.limit));
    c.header("RateLimit-Remaining", String(remaining));
    c.header("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > options.limit) {
      c.header("Retry-After", String(resetSeconds));
      return c.json({ error: "too many attempts; try again later" }, 429);
    }

    // Bound memory even if a large number of addresses hit the process.
    if (buckets.size > 10_000) {
      for (const [address, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(address);
      }
      while (buckets.size > 10_000) buckets.delete(buckets.keys().next().value!);
    }

    await next();
  };
}

function configuredOrigins(requestUrl: string) {
  const configured = (process.env.PUBLIC_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try { return new URL(value).origin; } catch { return ""; }
    })
    .filter(Boolean);
  return new Set(configured.length ? configured : [new URL(requestUrl).origin]);
}

/** Reject browser cross-site writes while keeping non-browser API clients usable. */
export function mutationOriginGuard(): MiddlewareHandler {
  return async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    if (c.req.header("sec-fetch-site") === "cross-site") {
      return c.json({ error: "cross-site request blocked" }, 403);
    }

    const origin = c.req.header("origin");
    if (origin) {
      let normalized = "";
      try { normalized = new URL(origin).origin; } catch { /* rejected below */ }
      if (!normalized || !configuredOrigins(c.req.url).has(normalized)) {
        return c.json({ error: "origin not allowed" }, 403);
      }
    }

    await next();
  };
}

export function appSecurityHeaders(): MiddlewareHandler {
  return secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: process.env.NODE_ENV === "production" ? ["'self'"] : ["'self'", "ws:"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"],
      styleSrcAttr: ["'unsafe-inline'"],
    },
    permissionsPolicy: {
      camera: [],
      geolocation: [],
      microphone: [],
      payment: [],
    },
    referrerPolicy: "strict-origin-when-cross-origin",
    xFrameOptions: "DENY",
  });
}
