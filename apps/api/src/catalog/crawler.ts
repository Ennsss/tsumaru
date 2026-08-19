import { sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { catalog } from "../db/schema.js";
import type { MangaSummary } from "../sources/types.js";

export type FetchIndexPage = (offset: number, sort: "Popularity" | "Subscribers") => Promise<MangaSummary[]>;

export interface CrawlResult { total: number; pages: number; tookMs: number }

const PAGE = 32;
const MAX_OFFSET = 60_000; // hard stop far above the known catalog size

/**
 * Crawl a source's full series index into the `catalog` table.
 * Two passes: Popularity (upserts every row + popularityRank) then Subscribers (followersRank only).
 * Rows not seen in this crawl keep their old data; nothing is deleted (removals are rare and harmless).
 */
export async function crawlCatalog(db: Db, sourceId: string, fetchPage: FetchIndexPage, log: (m: string) => void = () => {}): Promise<CrawlResult> {
  const started = Date.now();
  let pages = 0;

  const upsert = db
    .insert(catalog)
    .values({
      sourceId: sql.placeholder("sourceId"), mangaId: sql.placeholder("mangaId"), title: sql.placeholder("title"),
      cover: sql.placeholder("cover"), year: sql.placeholder("year"), status: sql.placeholder("status"),
      type: sql.placeholder("type"), authors: sql.placeholder("authors"), tags: sql.placeholder("tags"),
      official: sql.placeholder("official"), popularityRank: sql.placeholder("popularityRank"), crawledAt: sql.placeholder("crawledAt"),
    } as never)
    .onConflictDoUpdate({
      target: [catalog.sourceId, catalog.mangaId],
      set: {
        title: sql`excluded.title`, cover: sql`excluded.cover`, year: sql`excluded.year`, status: sql`excluded.status`,
        type: sql`excluded.type`, authors: sql`excluded.authors`, tags: sql`excluded.tags`,
        popularityRank: sql`excluded.popularity_rank`, crawledAt: sql`excluded.crawled_at`,
      },
    })
    .prepare();

  const rankUpdate = db
    .update(catalog)
    .set({ followersRank: sql`${sql.placeholder("rank")}` })
    .where(sql`${catalog.sourceId} = ${sql.placeholder("sourceId")} and ${catalog.mangaId} = ${sql.placeholder("mangaId")}`)
    .prepare();

  // pass 1: popularity - full rows
  let total = 0;
  for (let offset = 0; offset < MAX_OFFSET; offset += PAGE) {
    const items = await fetchPage(offset, "Popularity");
    if (!items.length) break;
    pages++;
    const now = Date.now();
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      upsert.run({
        sourceId, mangaId: m.id, title: m.title, cover: m.cover ?? null, year: m.year ?? null,
        status: m.status ?? null, type: m.type ?? null,
        authors: (m.authors ?? []).join("|"),
        tags: m.tags?.length ? `|${m.tags.join("|")}|` : "",
        official: 0, popularityRank: offset + i + 1, crawledAt: now,
      });
    }
    total = offset + items.length;
    if (pages % 25 === 0) log(`catalog crawl [${sourceId}] popularity pass: ${total} series`);
    if (items.length < PAGE) break;
  }

  // pass 2: subscribers - rank only
  for (let offset = 0; offset < MAX_OFFSET; offset += PAGE) {
    const items = await fetchPage(offset, "Subscribers");
    if (!items.length) break;
    pages++;
    for (let i = 0; i < items.length; i++) rankUpdate.run({ rank: offset + i + 1, sourceId, mangaId: items[i].id });
    if (items.length < PAGE) break;
  }

  const tookMs = Date.now() - started;
  log(`catalog crawl [${sourceId}] done: ${total} series in ${Math.round(tookMs / 1000)}s (${pages} pages)`);
  return { total, pages, tookMs };
}

export function catalogStatus(db: Db, sourceId: string) {
  const row = db.select({ n: sql<number>`count(*)`, newest: sql<number | null>`max(${catalog.crawledAt})` })
    .from(catalog).where(sql`${catalog.sourceId} = ${sourceId}`).get();
  return { count: row?.n ?? 0, crawledAt: row?.newest ?? null };
}

export const CRAWL_STALE_MS = 24 * 60 * 60 * 1000;
