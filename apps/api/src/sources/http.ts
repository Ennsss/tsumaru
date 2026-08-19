import { SourceError } from "./types.js";

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** Simple token-bucket limiter: at most `rate` requests per second per host. */
class RateLimiter {
  private last = 0;
  private queue: Promise<void> = Promise.resolve();
  constructor(private minGapMs: number) {}
  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = this.last + this.minGapMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
    });
    this.queue = run.catch(() => {});
    return run.then(fn);
  }
}

const limiters = new Map<string, RateLimiter>();
function limiterFor(url: string, rps: number) {
  const host = new URL(url).host;
  let l = limiters.get(host);
  if (!l) { l = new RateLimiter(1000 / rps); limiters.set(host, l); }
  return l;
}

export interface FetchOpts {
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit;
  timeoutMs?: number;
  rps?: number;
  retries?: number;
  sourceId?: string;
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  const res = await fetchRaw(url, opts);
  return res.text();
}

export async function fetchJson<T = unknown>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await fetchRaw(url, opts);
  return res.json() as Promise<T>;
}

export async function fetchRaw(url: string, opts: FetchOpts = {}): Promise<Response> {
  const { timeoutMs = 15000, rps = 4, retries = 1, sourceId } = opts;
  const limiter = limiterFor(url, rps);
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await limiter.schedule(async () => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const res = await fetch(url, {
            method: opts.method ?? "GET",
            headers: { "user-agent": BROWSER_UA, accept: "*/*", ...opts.headers },
            body: opts.body,
            signal: ctrl.signal,
            redirect: "follow",
          });
          if (!res.ok) {
            const retryable = res.status >= 500 || res.status === 429;
            const err = new SourceError(`${sourceId ?? "source"} responded ${res.status} for ${url}`, res.status === 404 ? 404 : 502, sourceId);
            if (!retryable) throw Object.assign(err, { noRetry: true });
            throw err;
          }
          return res;
        } finally {
          clearTimeout(t);
        }
      });
    } catch (e: any) {
      lastErr = e;
      if (e?.noRetry || attempt === retries) break;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  if (lastErr instanceof SourceError) throw lastErr;
  throw new SourceError(`${sourceId ?? "source"} unreachable: ${(lastErr as Error)?.message ?? lastErr}`, 502, sourceId);
}
