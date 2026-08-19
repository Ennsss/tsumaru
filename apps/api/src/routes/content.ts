import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import type { Env } from "../auth/middleware.js";
import type { SourceRegistry } from "../sources/registry.js";
import { SourceError, type SearchFilters } from "../sources/types.js";
import { readingProgress } from "../db/schema.js";
import { fetchRaw } from "../sources/http.js";
import { catalogCanServe, searchCatalog } from "../catalog/search.js";
import { CRAWL_STALE_MS, catalogStatus, crawlCatalog } from "../catalog/crawler.js";

const METRICS = ["trending", "popular", "most-followed", "recently-updated", "recently-added"] as const;
type Metric = (typeof METRICS)[number];

export function contentRoutes(reg: SourceRegistry) {
  const r = new Hono<Env>();
  const pageOf = (c: any) => Math.max(1, Math.min(500, Number(c.req.query("page") ?? 1) || 1));
  const sourceOf = (c: any) => reg.get(c.req.query("source") ?? reg.primary.id);

  r.get("/sources", (c) => c.json({ sources: reg.list(), primary: reg.primary.id }));

  r.get("/home", async (c) => {
    const s = sourceOf(c);
    const user = c.get("user");
    const settled = await Promise.allSettled([s.trending(), s.popular(), s.recentlyUpdated(), s.recentlyAdded()]);
    const val = (i: number) => (settled[i].status === "fulfilled" ? (settled[i] as PromiseFulfilledResult<any>).value.items : null);
    const errors = settled.filter((x) => x.status === "rejected").map((x) => String((x as PromiseRejectedResult).reason?.message ?? x));
    const continueReading = user
      ? c.get("db").select().from(readingProgress).where(eq(readingProgress.userId, user.id)).orderBy(desc(readingProgress.updatedAt)).limit(20).all()
      : [];
    return c.json({ source: s.id, trending: val(0), popular: val(1), recentlyUpdated: val(2), recentlyAdded: val(3), continueReading, errors });
  });

  /** Serve from the crawled catalog when it has rows for this source (Amendment A); live otherwise. */
  const localFirst = (c: any, s: any, f: Parameters<typeof searchCatalog>[2], page: number) => {
    if (catalogCanServe(f) && catalogStatus(c.get("db"), s.id).count > 0) {
      return searchCatalog(c.get("db"), s.id, f, page);
    }
    return null;
  };

  r.get("/browse/:metric", async (c) => {
    const metric = c.req.param("metric") as Metric;
    if (!METRICS.includes(metric)) return c.json({ error: "unknown metric" }, 404);
    const s = sourceOf(c); const page = pageOf(c);
    const sortFor: Partial<Record<Metric, "popularity" | "followers" | "added">> = { "popular": "popularity", "most-followed": "followers", "recently-added": "added" };
    const localSort = sortFor[metric];
    if (localSort) {
      const local = localFirst(c, s, { sort: localSort }, page);
      if (local) return c.json(local);
    }
    const fn = { "trending": s.trending, "popular": s.popular, "most-followed": s.mostFollowed, "recently-updated": s.recentlyUpdated, "recently-added": s.recentlyAdded }[metric];
    return c.json(await fn.call(s, page));
  });

  r.get("/search", async (c) => {
    const s = sourceOf(c); const page = pageOf(c);
    const q = c.req.query("q")?.trim() || undefined;
    const tags = c.req.queries("tag")?.filter(Boolean);
    const f: SearchFilters = {
      q, tags: tags?.length ? tags : undefined,
      status: c.req.query("status") || undefined,
      type: c.req.query("type") || undefined,
      sort: (c.req.query("sort") as SearchFilters["sort"]) || undefined,
    };
    const local = localFirst(c, s, f, page);
    if (local) return c.json(local);
    return c.json(await s.search(f, page));
  });

  r.get("/catalog/status", (c) => {
    const out = reg.sources.filter((s) => s.indexPage).map((s) => ({ sourceId: s.id, ...catalogStatus(c.get("db"), s.id), staleMs: CRAWL_STALE_MS }));
    return c.json({ catalogs: out, crawling: crawling.size ? [...crawling] : [] });
  });

  const crawling = new Set<string>();
  const startCrawl = (c: any, s: any) => {
    if (!s.indexPage || crawling.has(s.id)) return false;
    crawling.add(s.id);
    crawlCatalog(c.get("db"), s.id, s.indexPage.bind(s), (m) => console.log(m))
      .catch((e) => console.error(`catalog crawl [${s.id}] failed:`, e?.message ?? e))
      .finally(() => crawling.delete(s.id));
    return true;
  };
  r.post("/catalog/crawl", (c) => {
    const s = sourceOf(c);
    if (!s.indexPage) return c.json({ error: `source '${s.id}' has no crawlable index` }, 400);
    const started = startCrawl(c, s);
    return c.json({ started, alreadyRunning: !started }, started ? 202 : 200);
  });

  r.get("/search/quick", async (c) => {
    const q = c.req.query("q")?.trim() ?? "";
    if (q.length < 2) return c.json({ items: [] });
    return c.json({ items: await sourceOf(c).quickSearch(q) });
  });

  r.get("/manga/:source/:id", async (c) => c.json(await reg.get(c.req.param("source")).manga(c.req.param("id"))));
  r.get("/manga/:source/:id/chapters", async (c) => c.json({ chapters: await reg.get(c.req.param("source")).chapters(c.req.param("id")) }));

  r.get("/chapter/:source/:id", async (c) => {
    const s = reg.get(c.req.param("source"));
    const pages = await s.pages(c.req.param("id"));
    let prev: string | null = null, next: string | null = null, index = -1, total = 0;
    if (pages.mangaId) {
      const chapters = await s.chapters(pages.mangaId).catch(() => []);
      total = chapters.length;
      index = chapters.findIndex((ch) => ch.id === pages.chapterId);
      // chapters are newest-first: "next" chapter is the previous index
      if (index >= 0) { next = chapters[index - 1]?.id ?? null; prev = chapters[index + 1]?.id ?? null; }
      if (index >= 0 && !pages.label) pages.label = chapters[index].label;
    }
    const user = c.get("user");
    const progress = user && pages.mangaId
      ? c.get("db").select().from(readingProgress).where(and(eq(readingProgress.userId, user.id), eq(readingProgress.sourceId, s.id), eq(readingProgress.mangaId, pages.mangaId))).get() ?? null
      : null;
    return c.json({ ...pages, prev, next, index, total, progress: progress && progress.chapterId === pages.chapterId ? progress : null, proxy: process.env.IMAGE_PROXY === "1" });
  });

  // Image proxy fallback (spec: IMAGE_PROXY=1). Allow-listed hosts only.
  const ALLOW = [/\.planeptune\.us$/, /\.compsci88\.com$/, /\.mangadex\.network$/, /^uploads\.mangadex\.org$/, /\.weebcentral\.com$/, /^weebcentral\.com$/];
  r.get("/img", async (c) => {
    const u = c.req.query("u") ?? "";
    let url: URL;
    try { url = new URL(u); } catch { return c.text("bad url", 400); }
    if (!ALLOW.some((re) => re.test(url.hostname))) return c.text("host not allowed", 403);
    const referer = url.hostname.endsWith("mangadex.network") ? "https://mangadex.org/" : "https://weebcentral.com/";
    const res = await fetchRaw(url.href, { headers: { referer, accept: "image/*,*/*" }, rps: 20, retries: 1, sourceId: "img" });
    return new Response(res.body, { status: 200, headers: {
      "content-type": res.headers.get("content-type") ?? "image/jpeg",
      "cache-control": "public, max-age=86400",
    } });
  });

  r.onError((err, c) => {
    if (err instanceof SourceError) return c.json({ error: err.message, source: err.sourceId }, err.status as 404 | 502);
    console.error(err);
    return c.json({ error: err.message }, 500);
  });
  return r;
}
