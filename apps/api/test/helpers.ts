import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDb } from "../src/db/client.js";
import { createApp } from "../src/app.js";
import type { AppOptions } from "../src/app.js";
import { SourceRegistry } from "../src/sources/registry.js";
import { SourceError, type Source } from "../src/sources/types.js";
import { parseChapterList, parseChapterPage, parseLatestUpdates, parseNameList, parsePages, parseQuickSearch, parseSearchResults, parseSeries } from "../src/sources/weebcentral/parse.js";

const fx = (n: string) => readFileSync(resolve(__dirname, "fixtures", n), "utf-8");
export const ONE_PIECE = "01J76XY7E9FNDZ1DBBM6PBJPFK";
export const CH_1190 = "01KZECDZH06AWDQEJZAAQA9C2P";

/** Offline WeebCentral stand-in: same parsers, recorded HTML, no network. */
export function fixtureSource(id = "weebcentral"): Source & { down: boolean } {
  const page = <T>(items: T[]) => ({ items, page: 1, hasMore: false });
  const src = {
    id, name: "Fixture", baseUrl: "https://weebcentral.com", down: false,
    genres: () => ["Action", "Comedy"],
    guard() { if (src.down) throw new SourceError("fixture source is down", 502, id); },
    async trending() { src.guard(); return page(parseNameList(fx("wc-hot.html"))); },
    async popular() { src.guard(); return page(parseSearchResults(fx("wc-browse.html"))); },
    async mostFollowed() { src.guard(); return page(parseSearchResults(fx("wc-browse.html"))); },
    async recentlyUpdated() { src.guard(); return page(parseLatestUpdates(fx("wc-latest.html"))); },
    async recentlyAdded() { src.guard(); return page(parseNameList(fx("wc-recent.html"))); },
    async search() { src.guard(); return page(parseSearchResults(fx("wc-search.html"))); },
    async quickSearch() { src.guard(); return parseQuickSearch(fx("wc-simple.html")); },
    async manga(mid: string) { src.guard(); if (mid !== ONE_PIECE) throw new SourceError("series not found", 404, id); return parseSeries(fx("wc-series.html"), mid); },
    async chapters(mid: string) { src.guard(); if (mid !== ONE_PIECE) return []; return parseChapterList(fx("wc-chapters.html")); },
    async pages(cid: string) {
      src.guard();
      if (cid !== CH_1190) throw new SourceError("chapter not found", 404, id);
      const meta = parseChapterPage(fx("wc-chapter.html"));
      return { sourceId: id, chapterId: cid, mangaId: meta.mangaId ?? "", mangaTitle: meta.mangaTitle, label: meta.label, pages: parsePages(fx("wc-images.html")) };
    },
  };
  return src;
}

export function testApp(options: AppOptions = {}) {
  const db = createDb(":memory:");
  const source = fixtureSource();
  const registry = new SourceRegistry(db, () => [source]);
  const app = createApp(db, { registry, ...options });
  const jar = new Map<string, string>();
  async function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (jar.size) h["cookie"] = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [kv, ...attrs] = sc.split(";");
      const [k, v] = kv.split("=");
      if (attrs.some((a) => /max-age=0/i.test(a)) || v === "") jar.delete(k.trim());
      else jar.set(k.trim(), v);
    }
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  return { db, app, req, jar, source, registry };
}

export async function register(t: ReturnType<typeof testApp>, n = 1) {
  return t.req("POST", "/api/auth/register", { email: `u${n}@x.test`, username: `user${n}`, password: "password123" });
}
