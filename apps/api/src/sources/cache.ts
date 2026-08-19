import { eq, lt } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sourceCache } from "../db/schema.js";

/**
 * Two-layer cache: in-memory map in front of the `source_cache` table.
 * Entries are JSON; TTL is per call. In-flight requests for the same key are de-duplicated.
 */
export class SourceCacheStore {
  private mem = new Map<string, { value: unknown; expiresAt: number }>();
  private inflight = new Map<string, Promise<unknown>>();
  private sweeps = 0;

  constructor(private db: Db | null) {}

  async get<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const m = this.mem.get(key);
    if (m && m.expiresAt > now) return m.value as T;
    if (this.db) {
      const row = this.db.select().from(sourceCache).where(eq(sourceCache.key, key)).get();
      if (row && row.expiresAt > now) {
        const value = JSON.parse(row.value) as T;
        this.mem.set(key, { value, expiresAt: row.expiresAt });
        return value;
      }
    }
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    const p = (async () => {
      try {
        const value = await fn();
        const expiresAt = Date.now() + ttlMs;
        this.mem.set(key, { value, expiresAt });
        if (this.db) {
          this.db.insert(sourceCache).values({ key, value: JSON.stringify(value), expiresAt })
            .onConflictDoUpdate({ target: sourceCache.key, set: { value: JSON.stringify(value), expiresAt } }).run();
          if (++this.sweeps % 200 === 0) this.db.delete(sourceCache).where(lt(sourceCache.expiresAt, Date.now())).run();
        }
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  clear() { this.mem.clear(); }
}

export const TTL = {
  list: 5 * 60 * 1000,
  search: 5 * 60 * 1000,
  manga: 60 * 60 * 1000,
  chapters: 30 * 60 * 1000,
  pages: 24 * 60 * 60 * 1000,
};
