import { and, asc, desc, eq, like, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { catalog } from "../db/schema.js";
import type { MangaSummary, Page, SearchFilters } from "../sources/types.js";

const PAGE_SIZE = 32;

function toSummary(r: typeof catalog.$inferSelect): MangaSummary {
  return {
    sourceId: r.sourceId, id: r.mangaId, title: r.title, cover: r.cover,
    year: r.year, status: r.status, type: r.type,
    authors: r.authors ? r.authors.split("|").filter(Boolean) : [],
    tags: r.tags ? r.tags.split("|").filter(Boolean) : [],
  };
}

/** Which sorts the local catalog can serve. "updated" needs live data. */
export function catalogCanServe(f: SearchFilters): boolean {
  return (f.sort ?? (f.q ? "relevance" : "popularity")) !== "updated";
}

const esc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function searchCatalog(db: Db, sourceId: string, f: SearchFilters, page = 1): Page<MangaSummary> {
  const conds: SQL[] = [eq(catalog.sourceId, sourceId)];
  if (f.q?.trim()) {
    const q = `%${esc(f.q.trim())}%`;
    conds.push(sql`(${catalog.title} like ${q} escape '\\' or ${catalog.authors} like ${q} escape '\\')`);
  }
  if (f.status) conds.push(eq(catalog.status, f.status));
  if (f.type) conds.push(eq(catalog.type, f.type));
  for (const t of f.tags ?? []) conds.push(like(catalog.tags, `%|${esc(t)}|%`));

  const sort = f.sort ?? (f.q ? "relevance" : "popularity");
  const nullsLast = (c: unknown) => sql`case when ${c as SQL} is null then 1 else 0 end, ${c as SQL} asc`;
  const order =
    sort === "alpha" ? [asc(catalog.title)] :
    sort === "added" ? [desc(catalog.mangaId)] : // ULIDs are time-ordered
    sort === "followers" ? [nullsLast(catalog.followersRank)] :
    [nullsLast(catalog.popularityRank)]; // popularity + relevance (LIKE-filtered, popularity-ranked)

  const rows = db.select().from(catalog).where(and(...conds))
    .orderBy(...(order as SQL[])).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE).all();
  return { items: rows.slice(0, PAGE_SIZE).map(toSummary), page, hasMore: rows.length > PAGE_SIZE };
}
