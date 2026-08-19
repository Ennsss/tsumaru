import { describe, it, expect } from "vitest";
import { createDb } from "../src/db/client.js";
import { crawlCatalog, catalogStatus, type FetchIndexPage } from "../src/catalog/crawler.js";
import { searchCatalog, catalogCanServe } from "../src/catalog/search.js";
import { testApp, register, ONE_PIECE } from "./helpers.js";
import type { MangaSummary } from "../src/sources/types.js";

const SRC = "weebcentral";

/** 70 fake series -> 3 popularity pages; subscribers pass returns reversed order. */
function fakeIndex(n = 70): FetchIndexPage {
  const all: MangaSummary[] = Array.from({ length: n }, (_, i) => ({
    sourceId: SRC,
    id: String(i + 1).padStart(26, "0"), // ULID-shaped, ascending = older first
    title: i === 0 ? "One Piece" : `Series ${String(i + 1).padStart(3, "0")}`,
    cover: `https://temp.compsci88.com/cover/normal/${i + 1}.webp`,
    year: 1997 + (i % 30), status: i % 3 === 0 ? "Ongoing" : "Complete", type: i % 2 === 0 ? "Manga" : "Manhwa",
    authors: [i === 0 ? "ODA Eiichiro" : `Author ${i}`],
    tags: i % 2 === 0 ? ["Action", "Shounen"] : ["Romance"],
  }));
  return async (offset, sort) => {
    const ordered = sort === "Popularity" ? all : [...all].reverse();
    return ordered.slice(offset, offset + 32);
  };
}

describe("catalog crawler", () => {
  it("crawls both passes, stores ranks, upserts idempotently", async () => {
    const db = createDb(":memory:");
    const r1 = await crawlCatalog(db, SRC, fakeIndex());
    expect(r1.total).toBe(70);
    expect(catalogStatus(db, SRC).count).toBe(70);
    // popularity rank 1 = One Piece; followers pass reversed -> its followersRank = 70
    const top = searchCatalog(db, SRC, { sort: "popularity" }).items[0];
    expect(top.title).toBe("One Piece");
    const byFollowers = searchCatalog(db, SRC, { sort: "followers" }).items[0];
    expect(byFollowers.title).toBe("Series 070");
    // re-crawl does not duplicate
    await crawlCatalog(db, SRC, fakeIndex());
    expect(catalogStatus(db, SRC).count).toBe(70);
  });
});

describe("catalog search", () => {
  const db = createDb(":memory:");
  it("filters and sorts", async () => {
    await crawlCatalog(db, SRC, fakeIndex());
    const q = searchCatalog(db, SRC, { q: "one piece" });
    expect(q.items).toHaveLength(1);
    expect(q.items[0]).toMatchObject({ title: "One Piece", authors: ["ODA Eiichiro"], tags: ["Action", "Shounen"] });
    expect(searchCatalog(db, SRC, { q: "oda eiich" }).items[0].title).toBe("One Piece"); // author search
    const tagged = searchCatalog(db, SRC, { tags: ["Romance"] });
    expect(tagged.items.length).toBeGreaterThan(0);
    expect(tagged.items.every((i) => i.tags?.includes("Romance"))).toBe(true);
    const both = searchCatalog(db, SRC, { tags: ["Action", "Shounen"], status: "Ongoing", type: "Manga" });
    expect(both.items.every((i) => i.status === "Ongoing" && i.type === "Manga")).toBe(true);
    const alpha = searchCatalog(db, SRC, { sort: "alpha" });
    expect([...alpha.items.map((i) => i.title)].sort()).toEqual(alpha.items.map((i) => i.title));
    const added = searchCatalog(db, SRC, { sort: "added" });
    expect(added.items[0].title).toBe("Series 070"); // highest ULID = newest
    expect(searchCatalog(db, SRC, { q: "100% no match %_" }).items).toHaveLength(0);
  });
  it("paginates with hasMore", () => {
    const p1 = searchCatalog(db, SRC, {}, 1);
    expect(p1.items).toHaveLength(32);
    expect(p1.hasMore).toBe(true);
    const p3 = searchCatalog(db, SRC, {}, 3);
    expect(p3.items).toHaveLength(6);
    expect(p3.hasMore).toBe(false);
  });
  it("declares live-only sorts", () => {
    expect(catalogCanServe({ sort: "updated" })).toBe(false);
    expect(catalogCanServe({ q: "x" })).toBe(true);
  });
});

describe("catalog-backed routes", () => {
  it("search + popular browse serve from the DB even when the source is down; recently-updated stays live", async () => {
    const t = testApp();
    await crawlCatalog(t.db, SRC, fakeIndex());
    t.source.down = true;
    const s = await t.req("GET", "/api/search?q=one%20piece");
    expect(s.status).toBe(200);
    expect(s.json.items[0].title).toBe("One Piece");
    const b = await t.req("GET", "/api/browse/popular");
    expect(b.status).toBe(200);
    expect(b.json.items[0].title).toBe("One Piece");
    expect((await t.req("GET", "/api/browse/most-followed")).status).toBe(200);
    expect((await t.req("GET", "/api/browse/recently-added")).status).toBe(200);
    expect((await t.req("GET", "/api/browse/recently-updated")).status).toBe(502); // live-only
  });
  it("status endpoint reports the catalog; crawl endpoint guards non-crawlable sources", async () => {
    const t = testApp();
    await register(t);
    await crawlCatalog(t.db, SRC, fakeIndex(5));
    const st = await t.req("GET", "/api/catalog/status");
    expect(st.json.catalogs).toEqual([]); // fixture source has no indexPage
    // with no indexPage, POST crawl is a 400
    expect((await t.req("POST", "/api/catalog/crawl")).status).toBe(400);
  });
  it("falls back to live search when the catalog is empty", async () => {
    const t = testApp();
    const s = await t.req("GET", "/api/search?q=one%20piece");
    expect(s.status).toBe(200);
    expect(s.json.items.some((i: any) => i.id === ONE_PIECE)).toBe(true);
  });
});
