import { serve } from "@hono/node-server";
import { createDb } from "./db/client.js";
import { createApp } from "./app.js";
import { SourceRegistry } from "./sources/registry.js";
import { CRAWL_STALE_MS, catalogStatus, crawlCatalog } from "./catalog/crawler.js";

const port = Number(process.env.PORT ?? 3001);
const hostname = process.env.HOST ?? "0.0.0.0";
const db = createDb();
const registry = new SourceRegistry(db);
const app = createApp(db, { log: true, registry });
const server = serve({ fetch: app.fetch, port, hostname }, () => console.log(`api listening on http://${hostname}:${port}`));

const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
};
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

// Amendment A: background-crawl the catalog on boot when empty or stale (>24 h). Disable with CATALOG_AUTOCRAWL=0.
if (process.env.CATALOG_AUTOCRAWL !== "0") {
  for (const s of registry.sources) {
    if (!s.indexPage) continue;
    const st = catalogStatus(db, s.id);
    if (st.count === 0 || (st.crawledAt ?? 0) < Date.now() - CRAWL_STALE_MS) {
      console.log(`catalog [${s.id}]: ${st.count === 0 ? "empty" : "stale"}, starting background crawl`);
      crawlCatalog(db, s.id, s.indexPage.bind(s), console.log).catch((e) => console.error(`catalog crawl failed:`, e?.message ?? e));
    } else {
      console.log(`catalog [${s.id}]: ${st.count} series, fresh`);
    }
  }
}
