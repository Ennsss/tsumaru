import * as cheerio from "cheerio";
import type { Chapter, MangaDetail, MangaSummary, RelatedSeries } from "../types.js";

export const SOURCE_ID = "weebcentral";
export const BASE = "https://weebcentral.com";
export const COVER_HOST = "https://temp.compsci88.com";

const SERIES_RE = /\/series\/([A-Z0-9]{26})(?:\/([^/?#"]+))?/;
const CHAPTER_RE = /\/chapters\/([A-Z0-9]{26})/;

export function coverFor(id: string) { return `${COVER_HOST}/cover/normal/${id}.webp`; }
export function seriesIdFromUrl(url: string | undefined): string | null {
  const m = url?.match(SERIES_RE); return m ? m[1] : null;
}
export function chapterIdFromUrl(url: string | undefined): string | null {
  const m = url?.match(CHAPTER_RE); return m ? m[1] : null;
}
const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();

/** `/hot-series` and `/recently-added/{n}`: bare anchor list (title only; cover derived from id). */
export function parseNameList(html: string): MangaSummary[] {
  const $ = cheerio.load(html);
  const out: MangaSummary[] = [];
  $("a[href*='/series/']").each((_, a) => {
    const id = seriesIdFromUrl($(a).attr("href"));
    const title = clean($(a).text());
    if (id && title) out.push({ sourceId: SOURCE_ID, id, title, cover: coverFor(id) });
  });
  return out;
}

/** `/latest-updates/{n}`: article cards with cover, series link, chapter link, label, time. */
export function parseLatestUpdates(html: string): MangaSummary[] {
  const $ = cheerio.load(html);
  const out: MangaSummary[] = [];
  $("article").each((_, art) => {
    const $a = $(art);
    const seriesHref = $a.find("a[href*='/series/']").first().attr("href");
    const id = seriesIdFromUrl(seriesHref);
    if (!id) return;
    const title = clean($a.attr("data-tip")) || clean($a.find(".font-semibold").first().text());
    const chapterId = chapterIdFromUrl($a.find("a[href*='/chapters/']").first().attr("href"));
    const latestChapter = clean($a.find("span").filter((_, s) => /chapter|episode|volume/i.test($(s).text())).first().text()) || null;
    const updatedAt = $a.find("time").attr("datetime") ?? null;
    const status = $a.find("img[src*='icon-']").attr("src")?.match(/icon-([a-z]+)\.svg/)?.[1] ?? null;
    out.push({ sourceId: SOURCE_ID, id, title, cover: coverFor(id), latestChapter, latestChapterId: chapterId, updatedAt, status: status ? cap(status) : null });
  });
  return out;
}

/** `/search/data?...display_mode=Full+Display`: rich article cards. */
export function parseSearchResults(html: string): MangaSummary[] {
  const $ = cheerio.load(html);
  const out: MangaSummary[] = [];
  $("article.bg-base-300").each((_, art) => {
    const $a = $(art);
    const href = $a.find("a[href*='/series/']").first().attr("href");
    const id = seriesIdFromUrl(href);
    if (!id) return;
    const title = clean($a.find("a.link").first().text()) || clean($a.find("a[href*='/series/']").first().attr("href")?.split("/").pop()?.replace(/-/g, " "));
    const field = (label: RegExp) => {
      const div = $a.find("div").filter((_, d) => label.test(clean($(d).children("strong").first().text()))).first();
      return div.length ? div.find("span, a").map((_, e) => clean($(e).text())).get().filter(Boolean) : [];
    };
    const year = Number(field(/^Year/)[0]) || null;
    const status = field(/^Status/)[0] ?? null;
    const type = field(/^Type/)[0] ?? null;
    const authors = field(/^Author/).map((s) => s.replace(/,$/, ""));
    const tags = field(/^Tag/).map((s) => s.replace(/,$/, ""));
    out.push({ sourceId: SOURCE_ID, id, title, cover: coverFor(id), year, status, type, authors, tags });
  });
  return out;
}

/** `POST /search/simple`: quick results */
export function parseQuickSearch(html: string): MangaSummary[] {
  const $ = cheerio.load(html);
  const out: MangaSummary[] = [];
  $("a[href*='/series/']").each((_, a) => {
    const id = seriesIdFromUrl($(a).attr("href"));
    if (!id) return;
    const title = clean($(a).find("div").last().text()) || clean($(a).text());
    out.push({ sourceId: SOURCE_ID, id, title, cover: coverFor(id) });
  });
  return out;
}

/** Full series page. */
export function parseSeries(html: string, id: string): MangaDetail {
  const $ = cheerio.load(html);
  const title = clean($("h1").first().text());
  const li = (label: RegExp) => $("li").filter((_, l) => label.test(clean($(l).children("strong").first().text()))).first();
  const liVals = (label: RegExp) => li(label).find("a, span").map((_, e) => clean($(e).text()).replace(/,$/, "")).get().filter((s) => s && !/^,$/.test(s));
  const liText = (label: RegExp) => clean(li(label).clone().children("strong").remove().end().text());

  const authors = [...new Set(liVals(/^Author/))];
  const tags = [...new Set(liVals(/^Tags?\(s\)|^Tags?:/))];
  const type = liText(/^Type/) || null;
  const status = liText(/^Status/) || null;
  const year = Number(liText(/^Released/)) || null;
  const official = /yes/i.test(liText(/^Official Translation/));
  const adult = /yes/i.test(liText(/^Adult Content/));
  const description = clean(li(/^Description/).find("p").text());
  const altTitles = li(/^Associated Name/).find("li").map((_, l) => clean($(l).text())).get().filter(Boolean);
  const related: RelatedSeries[] = li(/^Related Series/).find("li").map((_, l) => {
    const rid = seriesIdFromUrl($(l).find("a").attr("href"));
    return rid ? { id: rid, title: clean($(l).find("a").text()), relation: clean($(l).find("span").text()).replace(/[()]/g, "") } : null;
  }).get().filter(Boolean) as RelatedSeries[];
  const links = li(/^Track/).find("a[href^='http']").map((_, a) => ({
    label: clean($(a).closest("[data-tip]").attr("data-tip")) || "Link", url: $(a).attr("href")!,
  })).get();
  const followers = Number(html.match(/subscriptions:\s*(\d+)/)?.[1]) || null;
  const coverSrc = $("picture source[srcset*='/cover/']").first().attr("srcset") ?? coverFor(id);
  const latest = $("#chapter-list a[href*='/chapters/']").first();
  return {
    sourceId: SOURCE_ID, id, title, cover: coverSrc, altTitles, authors, tags, type, status, year,
    description, official, adult, related, links, followers,
    latestChapter: latest.length ? clean(latest.find("span.grow > span").first().text()) : null,
    latestChapterId: chapterIdFromUrl(latest.attr("href")),
    updatedAt: latest.find("time").attr("datetime") ?? null,
  };
}

/** `/series/{id}/full-chapter-list` */
export function parseChapterList(html: string): Chapter[] {
  const $ = cheerio.load(html);
  const out: Chapter[] = [];
  $("a[href*='/chapters/']").each((_, a) => {
    const id = chapterIdFromUrl($(a).attr("href"));
    if (!id) return;
    const label = clean($(a).find("span.grow > span").first().text()) || clean($(a).text()).split(" ").slice(0, 3).join(" ");
    const num = label.match(/(\d+(?:\.\d+)?)/);
    out.push({ id, label, number: num ? Number(num[1]) : null, publishedAt: $(a).find("time").attr("datetime") ?? null });
  });
  return out;
}

/** Chapter page: which series this chapter belongs to. */
export function parseChapterPage(html: string): { mangaId: string | null; mangaTitle: string; label: string } {
  const $ = cheerio.load(html);
  const t = clean($("title").text()); // "Chapter 1190 | One Piece | Weeb Central"
  const [label = "", mangaTitle = ""] = t.split("|").map((s) => s.trim());
  const sel = $("[hx-get*='/chapter-select']").attr("hx-get") ?? $("[hx-get*='/series/']").attr("hx-get");
  return { mangaId: seriesIdFromUrl(sel), mangaTitle, label };
}

/** `/chapters/{id}/images?...` */
export function parsePages(html: string): string[] {
  const $ = cheerio.load(html);
  return $("img[src]").map((_, i) => $(i).attr("src")!).get().filter((s) => /^https?:\/\//.test(s) && !/broken_image/.test(s));
}

function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }
