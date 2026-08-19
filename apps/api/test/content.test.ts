import { describe, it, expect } from "vitest";
import { testApp, register, ONE_PIECE, CH_1190 } from "./helpers.js";

describe("content routes (fixture source)", () => {
  it("GET /api/home returns all four rows; continueReading only when logged in", async () => {
    const t = testApp();
    const r = await t.req("GET", "/api/home");
    expect(r.status).toBe(200);
    expect(r.json.trending.length).toBeGreaterThan(5);
    expect(r.json.popular.length).toBeGreaterThan(5);
    expect(r.json.recentlyUpdated.length).toBeGreaterThan(5);
    expect(r.json.recentlyAdded.length).toBeGreaterThan(5);
    expect(r.json.continueReading).toEqual([]);
    expect(r.json.errors).toEqual([]);
  });

  it("GET /api/home degrades to an error state when the source is down (spec done-condition 9)", async () => {
    const t = testApp();
    t.source.down = true;
    const r = await t.req("GET", "/api/home");
    expect(r.status).toBe(200);
    expect(r.json.trending).toBeNull();
    expect(r.json.errors.length).toBe(4);
    const b = await t.req("GET", "/api/browse/popular");
    expect(b.status).toBe(502);
    expect(b.json.error).toMatch(/down/);
  });

  it("browse metrics + unknown metric", async () => {
    const t = testApp();
    for (const m of ["trending", "popular", "most-followed", "recently-updated", "recently-added"]) {
      const r = await t.req("GET", `/api/browse/${m}`);
      expect(r.status, m).toBe(200);
      expect(r.json.items.length, m).toBeGreaterThan(0);
    }
    expect((await t.req("GET", "/api/browse/top-rated")).status).toBe(404);
  });

  it("search + quick search", async () => {
    const t = testApp();
    const r = await t.req("GET", "/api/search?q=one%20piece");
    expect(r.json.items[0].title).toBe("One Piece");
    const q = await t.req("GET", "/api/search/quick?q=one");
    expect(q.json.items[0].id).toBe(ONE_PIECE);
    expect((await t.req("GET", "/api/search/quick?q=o")).json.items).toEqual([]);
  });

  it("manga detail + chapters; 404 for unknown", async () => {
    const t = testApp();
    const m = await t.req("GET", `/api/manga/weebcentral/${ONE_PIECE}`);
    expect(m.json.title).toBe("One Piece");
    const c = await t.req("GET", `/api/manga/weebcentral/${ONE_PIECE}/chapters`);
    expect(c.json.chapters.length).toBe(120);
    expect((await t.req("GET", "/api/manga/weebcentral/NOPE")).status).toBe(404);
    expect((await t.req("GET", `/api/manga/nosuch/${ONE_PIECE}`)).status).toBe(404);
  });

  it("chapter pages with prev/next from the chapter list", async () => {
    const t = testApp();
    const r = await t.req("GET", `/api/chapter/weebcentral/${CH_1190}`);
    expect(r.status).toBe(200);
    expect(r.json.pages.length).toBe(17);
    expect(r.json.mangaId).toBe(ONE_PIECE);
    expect(r.json.label).toBe("Chapter 1190");
    expect(r.json.index).toBe(0);
    expect(r.json.next).toBeNull();           // newest chapter has no next
    expect(r.json.prev).toMatch(/^[A-Z0-9]{26}$/);
    expect(r.json.progress).toBeNull();
  });

  it("chapter response includes the user's progress for that chapter", async () => {
    const t = testApp();
    await register(t);
    await t.req("PUT", "/api/progress", { sourceId: "weebcentral", mangaId: ONE_PIECE, mangaTitle: "One Piece", cover: null, chapterId: CH_1190, chapterLabel: "Chapter 1190", page: 5, pageCount: 17 });
    const r = await t.req("GET", `/api/chapter/weebcentral/${CH_1190}`);
    expect(r.json.progress.page).toBe(5);
  });

  it("image proxy rejects non-allowlisted hosts", async () => {
    const t = testApp();
    expect((await t.req("GET", "/api/img?u=https://evil.example/x.png")).status).toBe(403);
    expect((await t.req("GET", "/api/img?u=notaurl")).status).toBe(400);
  });
});
