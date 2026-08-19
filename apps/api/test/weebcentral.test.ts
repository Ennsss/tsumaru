import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseChapterList, parseChapterPage, parseLatestUpdates, parseNameList, parsePages, parseQuickSearch, parseSearchResults, parseSeries } from "../src/sources/weebcentral/parse.js";

const fx = (n: string) => readFileSync(resolve(__dirname, "fixtures", n), "utf-8");
const ONE_PIECE = "01J76XY7E9FNDZ1DBBM6PBJPFK";

describe("weebcentral parsers (recorded fixtures, 2026-08-20)", () => {
  it("hot-series -> name list with derived covers", () => {
    const items = parseNameList(fx("wc-hot.html"));
    expect(items.length).toBeGreaterThanOrEqual(10);
    const op = items.find((i) => i.id === ONE_PIECE)!;
    expect(op.title).toBe("One Piece");
    expect(op.cover).toContain(`/cover/normal/${ONE_PIECE}.webp`);
  });

  it("recently-added -> name list", () => {
    const items = parseNameList(fx("wc-recent.html"));
    expect(items.length).toBeGreaterThan(5);
    expect(items[0].id).toMatch(/^[A-Z0-9]{26}$/);
  });

  it("latest-updates -> cards with chapter + time", () => {
    const items = parseLatestUpdates(fx("wc-latest.html"));
    expect(items.length).toBeGreaterThan(20);
    const first = items[0];
    expect(first.id).toMatch(/^[A-Z0-9]{26}$/);
    expect(first.title).toBeTruthy();
    expect(first.latestChapter).toMatch(/chapter/i);
    expect(first.latestChapterId).toMatch(/^[A-Z0-9]{26}$/);
    expect(first.updatedAt).toMatch(/^\d{4}-/);
    expect(first.cover).toContain("/cover/");
  });

  it("search/data -> rich results with year/status/tags/authors", () => {
    const items = parseSearchResults(fx("wc-search.html"));
    expect(items.length).toBeGreaterThan(3);
    const op = items.find((i) => i.id === ONE_PIECE)!;
    expect(op.title).toBe("One Piece");
    expect(op.year).toBe(1997);
    expect(op.status).toBe("Ongoing");
    expect(op.type).toBe("Manga");
    expect(op.authors).toContain("ODA Eiichiro");
    expect(op.tags).toEqual(expect.arrayContaining(["Action", "Adventure", "Shounen"]));
  });

  it("browse (sort=Subscribers) parses the same card shape", () => {
    const items = parseSearchResults(fx("wc-browse.html"));
    expect(items.length).toBe(8);
    for (const i of items) { expect(i.title).toBeTruthy(); expect(i.cover).toContain(i.id); }
  });

  it("quick search -> id/title/cover", () => {
    const items = parseQuickSearch(fx("wc-simple.html"));
    expect(items[0]).toMatchObject({ id: ONE_PIECE, title: "One Piece" });
  });

  it("series page -> full detail", () => {
    const d = parseSeries(fx("wc-series.html"), ONE_PIECE);
    expect(d.title).toBe("One Piece");
    expect(d.authors).toEqual(["ODA Eiichiro"]);
    expect(d.tags).toEqual(["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Shounen"]);
    expect(d.type).toBe("Manga");
    expect(d.status).toBe("Ongoing");
    expect(d.year).toBe(1997);
    expect(d.official).toBe(true);
    expect(d.adult).toBe(false);
    expect(d.description).toMatch(/Monkey D\. Luffy/);
    expect(d.related.length).toBeGreaterThanOrEqual(4);
    expect(d.related[0]).toMatchObject({ title: "Wanted!", relation: "Alternate Story" });
    expect(d.links.map((l) => l.label)).toEqual(expect.arrayContaining(["AniList", "MangaUpdates"]));
    expect(d.followers).toBeGreaterThan(10000);
    expect(d.latestChapter).toBe("Chapter 1190");
    expect(d.cover).toContain(ONE_PIECE);
  });

  it("full-chapter-list -> ordered chapters with numbers and dates", () => {
    const ch = parseChapterList(fx("wc-chapters.html"));
    expect(ch.length).toBe(120); // trimmed fixture; live list is ~1190
    expect(ch[0]).toMatchObject({ id: "01KZECDZH06AWDQEJZAAQA9C2P", label: "Chapter 1190", number: 1190 });
    expect(ch[0].publishedAt).toMatch(/^2026-08-07/);
    expect(ch[1].number).toBe(1189);
  });

  it("chapter page -> owning series + label", () => {
    const m = parseChapterPage(fx("wc-chapter.html"));
    expect(m).toEqual({ mangaId: ONE_PIECE, mangaTitle: "One Piece", label: "Chapter 1190" });
  });

  it("images fragment -> absolute page urls in order", () => {
    const pages = parsePages(fx("wc-images.html"));
    expect(pages.length).toBe(17);
    expect(pages[0]).toBe("https://scans-hot.planeptune.us/manga/One-Piece/1190-001.png");
    expect(pages[16]).toMatch(/1190-017\.png$/);
  });
});
