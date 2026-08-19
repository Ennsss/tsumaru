/** Manual catalog crawl: `npm run crawl` (in apps/api) or `npm run crawl` at the root. */
import { createDb } from "../db/client.js";
import { SourceRegistry } from "../sources/registry.js";
import { catalogStatus, crawlCatalog } from "./crawler.js";

const db = createDb();
const reg = new SourceRegistry(db);
for (const s of reg.sources) {
  if (!s.indexPage) continue;
  console.log(`crawling ${s.id}...`);
  const res = await crawlCatalog(db, s.id, s.indexPage.bind(s), console.log);
  const st = catalogStatus(db, s.id);
  console.log(`${s.id}: ${res.total} series this pass, ${st.count} in catalog, ${Math.round(res.tookMs / 1000)}s`);
}
