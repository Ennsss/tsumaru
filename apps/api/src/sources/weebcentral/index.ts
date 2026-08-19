import { fetchText } from "../http.js";
import { SourceCacheStore, TTL } from "../cache.js";
import { SourceError, type Chapter, type ChapterPages, type MangaDetail, type MangaSummary, type Page, type SearchFilters, type Source } from "../types.js";
import { BASE, SOURCE_ID, parseChapterList, parseChapterPage, parseLatestUpdates, parseNameList, parsePages, parseQuickSearch, parseSearchResults, parseSeries } from "./parse.js";

export const WEEBCENTRAL_GENRES = ["Action", "Adult", "Adventure", "Comedy", "Doujinshi", "Drama", "Ecchi", "Fantasy", "Gender Bender", "Harem", "Hentai", "Historical", "Horror", "Isekai", "Josei", "Lolicon", "Martial Arts", "Mature", "Mecha", "Mystery", "Psychological", "Romance", "School Life", "Sci-fi", "Seinen", "Shotacon", "Shoujo", "Shoujo Ai", "Shounen", "Shounen Ai", "Slice of Life", "Smut", "Sports", "Supernatural", "Tragedy", "Yaoi", "Yuri", "Other"];

const PAGE_SIZE = 32;
const SORT_MAP: Record<NonNullable<SearchFilters["sort"]>, string> = {
  relevance: "Best Match", popularity: "Popularity", followers: "Subscribers",
  updated: "Latest Updates", added: "Recently Added", alpha: "Alphabet",
};

const HX = { "HX-Request": "true" };

export class WeebCentralSource implements Source {
  id = SOURCE_ID;
  name = "WeebCentral";
  baseUrl = BASE;
  constructor(private cache: SourceCacheStore) {}

  genres() { return WEEBCENTRAL_GENRES; }

  private get(path: string, headers: Record<string, string> = HX) {
    return fetchText(`${BASE}${path}`, { headers, sourceId: this.id });
  }
  private key(...parts: (string | number | undefined)[]) { return [this.id, ...parts].join(":"); }

  private async searchData(params: Record<string, string | string[] | undefined>, page: number): Promise<Page<MangaSummary>> {
    const sp = new URLSearchParams();
    sp.set("limit", String(PAGE_SIZE));
    sp.set("offset", String((page - 1) * PAGE_SIZE));
    sp.set("text", "");
    sp.set("sort", "Popularity");
    sp.set("order", "Descending");
    sp.set("official", "Any");
    sp.set("display_mode", "Full Display");
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) { sp.delete(k); v.forEach((x) => sp.append(k, x)); } else sp.set(k, v);
    }
    const qs = sp.toString();
    const items = await this.cache.get(this.key("search", qs), TTL.search, async () => parseSearchResults(await this.get(`/search/data?${qs}`)));
    return { items, page, hasMore: items.length === PAGE_SIZE };
  }

  /** Uncached raw index page for the catalog crawler. */
  async indexPage(offset: number, sort: "Popularity" | "Subscribers"): Promise<MangaSummary[]> {
    const sp = new URLSearchParams({ limit: "32", offset: String(offset), text: "", sort, order: "Descending", official: "Any", display_mode: "Full Display" });
    return parseSearchResults(await this.get(`/search/data?${sp}`));
  }

  trending(page = 1): Promise<Page<MangaSummary>> {
    // hot-series is a single unpaged list
    return this.cache.get(this.key("trending"), TTL.list, async () => {
      const items = parseNameList(await this.get("/hot-series?sort=weekly_views"));
      return { items, page: 1, hasMore: false };
    }).then((p) => (page === 1 ? p : { items: [], page, hasMore: false }));
  }
  popular(page = 1) { return this.searchData({ sort: "Popularity" }, page); }
  mostFollowed(page = 1) { return this.searchData({ sort: "Subscribers" }, page); }

  async recentlyUpdated(page = 1): Promise<Page<MangaSummary>> {
    const items = await this.cache.get(this.key("latest", page), TTL.list, async () => parseLatestUpdates(await this.get(`/latest-updates/${page}`)));
    return { items, page, hasMore: items.length > 0 };
  }
  async recentlyAdded(page = 1): Promise<Page<MangaSummary>> {
    const items = await this.cache.get(this.key("recent", page), TTL.list, async () => parseNameList(await this.get(`/recently-added/${page}`)));
    return { items, page, hasMore: items.length > 0 };
  }

  search(f: SearchFilters, page = 1) {
    return this.searchData({
      text: f.q ?? "",
      sort: SORT_MAP[f.sort ?? (f.q ? "relevance" : "popularity")],
      included_tag: f.tags?.length ? f.tags : undefined,
      included_status: f.status,
      included_type: f.type,
    }, page);
  }

  quickSearch(q: string) {
    return this.cache.get(this.key("quick", q.toLowerCase()), TTL.search, async () => {
      const body = new URLSearchParams({ text: q });
      const html = await fetchText(`${BASE}/search/simple?location=main`, {
        method: "POST", body, sourceId: this.id,
        headers: { ...HX, "content-type": "application/x-www-form-urlencoded" },
      });
      return parseQuickSearch(html);
    });
  }

  manga(id: string): Promise<MangaDetail> {
    return this.cache.get(this.key("manga", id), TTL.manga, async () => {
      const d = parseSeries(await this.get(`/series/${id}`, {}), id);
      if (!d.title) throw new SourceError("series not found", 404, this.id);
      return d;
    });
  }

  chapters(mangaId: string): Promise<Chapter[]> {
    return this.cache.get(this.key("chapters", mangaId), TTL.chapters, async () => parseChapterList(await this.get(`/series/${mangaId}/full-chapter-list`)));
  }

  pages(chapterId: string): Promise<ChapterPages> {
    return this.cache.get(this.key("pages", chapterId), TTL.pages, async () => {
      const meta = parseChapterPage(await this.get(`/chapters/${chapterId}`, {}));
      const html = await this.get(`/chapters/${chapterId}/images?is_prev=False&current_page=1&reading_style=long_strip`, { ...HX, Referer: `${BASE}/chapters/${chapterId}` });
      const pages = parsePages(html);
      if (!pages.length) throw new SourceError("no pages found for chapter", 404, this.id);
      return { sourceId: this.id, chapterId, mangaId: meta.mangaId ?? "", mangaTitle: meta.mangaTitle, label: meta.label, pages };
    });
  }
}
