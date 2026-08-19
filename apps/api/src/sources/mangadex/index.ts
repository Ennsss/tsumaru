import { fetchJson } from "../http.js";
import { SourceCacheStore, TTL } from "../cache.js";
import { SourceError, type Chapter, type ChapterPages, type MangaDetail, type MangaSummary, type Page, type SearchFilters, type Source } from "../types.js";

export const MD_ID = "mangadex";
const API = "https://api.mangadex.org";
const UA = "Tsumaru/0.1 (dev; self-hosted manga reader)";
const PAGE_SIZE = 32;
const LANG = "en";
const RATINGS = ["safe", "suggestive", "erotica"];

export const MANGADEX_GENRES = ["Action", "Adventure", "Boys' Love", "Comedy", "Crime", "Drama", "Fantasy", "Girls' Love", "Historical", "Horror", "Isekai", "Magical Girls", "Mecha", "Medical", "Mystery", "Philosophical", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Superhero", "Thriller", "Tragedy", "Wuxia"];

type MdEntity = { id: string; type: string; attributes: any; relationships?: MdEntity[] };
type MdList = { data: MdEntity[]; total: number; limit: number; offset: number };

function pickTitle(attr: any): string {
  const t = attr.title ?? {};
  return t.en ?? t["ja-ro"] ?? t.ja ?? (Object.values(t)[0] as string) ?? "Untitled";
}
function coverUrl(m: MdEntity): string | null {
  const c = m.relationships?.find((r) => r.type === "cover_art");
  const file = c?.attributes?.fileName;
  return file ? `https://uploads.mangadex.org/covers/${m.id}/${file}.512.jpg` : null;
}
function toSummary(m: MdEntity): MangaSummary {
  const a = m.attributes;
  return {
    sourceId: MD_ID, id: m.id, title: pickTitle(a), cover: coverUrl(m),
    status: a.status ? cap(a.status) : null, year: a.year ?? null,
    type: a.originalLanguage === "ko" ? "Manhwa" : a.originalLanguage === "zh" ? "Manhua" : "Manga",
    tags: (a.tags ?? []).map((t: MdEntity) => t.attributes?.name?.en).filter(Boolean),
    authors: (m.relationships ?? []).filter((r) => r.type === "author").map((r) => r.attributes?.name).filter(Boolean),
    updatedAt: a.updatedAt ?? null,
  };
}
function toDetail(m: MdEntity): MangaDetail {
  const a = m.attributes; const s = toSummary(m);
  const alt: string[] = (a.altTitles ?? []).flatMap((o: Record<string, string>) => Object.values(o));
  const linkMap: Record<string, (v: string) => { label: string; url: string }> = {
    al: (v) => ({ label: "AniList", url: `https://anilist.co/manga/${v}` }),
    mal: (v) => ({ label: "MyAnimeList", url: `https://myanimelist.net/manga/${v}` }),
    mu: (v) => ({ label: "MangaUpdates", url: `https://www.mangaupdates.com/series/${v}` }),
    raw: (v) => ({ label: "Raw", url: v }), engtl: (v) => ({ label: "Official English", url: v }),
  };
  return {
    ...s, altTitles: [...new Set(alt)].slice(0, 12), authors: s.authors ?? [], tags: s.tags ?? [],
    status: s.status ?? null, type: s.type ?? null, year: s.year ?? null,
    description: a.description?.en ?? (Object.values(a.description ?? {})[0] as string) ?? "",
    official: false, adult: a.contentRating === "pornographic", related: [],
    links: Object.entries(a.links ?? {}).flatMap(([k, v]) => (linkMap[k] ? [linkMap[k](v as string)] : [])),
    followers: null,
  };
}
function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

export class MangaDexSource implements Source {
  id = MD_ID;
  name = "MangaDex";
  baseUrl = "https://mangadex.org";
  private tagIds: Promise<Map<string, string>> | null = null;
  constructor(private cache: SourceCacheStore) {}

  genres() { return MANGADEX_GENRES; }
  private key(...parts: (string | number | undefined)[]) { return [this.id, ...parts].join(":"); }
  private json<T>(path: string) {
    return fetchJson<T>(`${API}${path}`, { headers: { "user-agent": UA }, rps: 4, sourceId: this.id });
  }
  private base(page: number) {
    const sp = new URLSearchParams();
    sp.set("limit", String(PAGE_SIZE)); sp.set("offset", String((page - 1) * PAGE_SIZE));
    sp.append("includes[]", "cover_art"); sp.append("includes[]", "author");
    RATINGS.forEach((r) => sp.append("contentRating[]", r));
    sp.append("availableTranslatedLanguage[]", LANG);
    return sp;
  }
  private async list(sp: URLSearchParams, page: number, cacheKey: string): Promise<Page<MangaSummary>> {
    const items = await this.cache.get(this.key(cacheKey, sp.toString()), TTL.list, async () => (await this.json<MdList>(`/manga?${sp}`)).data.map(toSummary));
    return { items, page, hasMore: items.length === PAGE_SIZE };
  }
  trending(page = 1) { const sp = this.base(page); sp.set("order[rating]", "desc"); sp.set("createdAtSince", yearAgo()); return this.list(sp, page, "trending"); }
  popular(page = 1) { const sp = this.base(page); sp.set("order[followedCount]", "desc"); return this.list(sp, page, "popular"); }
  mostFollowed(page = 1) { return this.popular(page); }
  recentlyUpdated(page = 1) { const sp = this.base(page); sp.set("order[latestUploadedChapter]", "desc"); return this.list(sp, page, "updated"); }
  recentlyAdded(page = 1) { const sp = this.base(page); sp.set("order[createdAt]", "desc"); return this.list(sp, page, "added"); }

  private tags(): Promise<Map<string, string>> {
    this.tagIds ??= this.json<MdList>("/manga/tag").then((r) => new Map(r.data.map((t) => [String(t.attributes.name?.en).toLowerCase(), t.id])));
    return this.tagIds;
  }
  async search(f: SearchFilters, page = 1) {
    const sp = this.base(page);
    if (f.q) sp.set("title", f.q);
    const order = { relevance: "relevance", popularity: "followedCount", followers: "followedCount", updated: "latestUploadedChapter", added: "createdAt", alpha: "title" }[f.sort ?? (f.q ? "relevance" : "popularity")];
    sp.set(`order[${order}]`, order === "title" ? "asc" : "desc");
    if (f.status) sp.append("status[]", f.status.toLowerCase());
    if (f.tags?.length) {
      const map = await this.tags();
      f.tags.forEach((t) => { const id = map.get(t.toLowerCase()); if (id) sp.append("includedTags[]", id); });
    }
    return this.list(sp, page, "search");
  }
  async quickSearch(q: string) { return (await this.search({ q }, 1)).items.slice(0, 8); }

  manga(id: string): Promise<MangaDetail> {
    return this.cache.get(this.key("manga", id), TTL.manga, async () => {
      const r = await this.json<{ data: MdEntity }>(`/manga/${id}?includes[]=cover_art&includes[]=author&includes[]=artist`);
      return toDetail(r.data);
    });
  }

  chapters(mangaId: string): Promise<Chapter[]> {
    return this.cache.get(this.key("chapters", mangaId), TTL.chapters, async () => {
      const out: Chapter[] = []; const seen = new Set<string>();
      for (let offset = 0; offset < 5000; offset += 500) {
        const r = await this.json<MdList>(`/manga/${mangaId}/feed?translatedLanguage[]=${LANG}&order[chapter]=desc&limit=500&offset=${offset}&includes[]=scanlation_group&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&contentRating[]=pornographic`);
        for (const c of r.data) {
          const a = c.attributes;
          if (a.externalUrl || !a.pages) continue; // external-only chapters are unreadable here
          const num = a.chapter ? String(a.chapter) : null;
          const k = num ?? c.id;
          if (seen.has(k)) continue; seen.add(k);
          const label = num ? `Chapter ${num}${a.title ? `: ${a.title}` : ""}` : a.title || "Oneshot";
          out.push({ id: c.id, label, number: num ? Number(num) : null, publishedAt: a.publishAt ?? null });
        }
        if (r.data.length < 500) break;
      }
      return out;
    });
  }

  pages(chapterId: string): Promise<ChapterPages> {
    return this.cache.get(this.key("pages", chapterId), 10 * 60 * 1000 /* at-home URLs expire */, async () => {
      const [meta, ah] = await Promise.all([
        this.json<{ data: MdEntity }>(`/chapter/${chapterId}?includes[]=manga`),
        this.json<{ baseUrl: string; chapter: { hash: string; data: string[] } }>(`/at-home/server/${chapterId}`),
      ]);
      const m = meta.data.relationships?.find((r) => r.type === "manga");
      const a = meta.data.attributes;
      const pages = ah.chapter.data.map((f) => `${ah.baseUrl}/data/${ah.chapter.hash}/${f}`);
      if (!pages.length) throw new SourceError("no pages", 404, this.id);
      return {
        sourceId: this.id, chapterId, mangaId: m?.id ?? "", mangaTitle: m ? pickTitle(m.attributes) : "",
        label: a.chapter ? `Chapter ${a.chapter}` : a.title || "Oneshot", pages,
      };
    });
  }
}

function yearAgo() { return new Date(Date.now() - 365 * 86400000).toISOString().replace(/\.\d+Z$/, ""); }
