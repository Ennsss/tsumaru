export interface MangaSummary {
  sourceId: string;
  id: string;
  title: string;
  cover: string | null;
  /** Latest chapter label, when the listing provides it */
  latestChapter?: string | null;
  latestChapterId?: string | null;
  updatedAt?: string | null;
  status?: string | null;
  year?: number | null;
  type?: string | null;
  tags?: string[];
  authors?: string[];
}

export interface RelatedSeries { id: string; title: string; relation: string }

export interface MangaDetail extends MangaSummary {
  altTitles: string[];
  authors: string[];
  tags: string[];
  status: string | null;
  type: string | null;
  year: number | null;
  description: string;
  official: boolean;
  adult: boolean;
  related: RelatedSeries[];
  links: { label: string; url: string }[];
  followers: number | null;
}

export interface Chapter {
  id: string;
  label: string;
  number: number | null;
  publishedAt: string | null;
}

export interface ChapterPages {
  sourceId: string;
  chapterId: string;
  mangaId: string;
  mangaTitle: string;
  label: string;
  pages: string[];
  /** Request headers the browser cannot send itself; when non-empty the proxy is needed */
  referer?: string;
}

export interface Page<T> { items: T[]; page: number; hasMore: boolean }

export interface SearchFilters {
  q?: string;
  tags?: string[];
  status?: string;
  sort?: "relevance" | "popularity" | "followers" | "updated" | "added" | "alpha";
  type?: string;
}

export interface Source {
  id: string;
  name: string;
  baseUrl: string;
  genres(): string[];
  trending(page?: number): Promise<Page<MangaSummary>>;
  popular(page?: number): Promise<Page<MangaSummary>>;
  mostFollowed(page?: number): Promise<Page<MangaSummary>>;
  recentlyUpdated(page?: number): Promise<Page<MangaSummary>>;
  recentlyAdded(page?: number): Promise<Page<MangaSummary>>;
  search(filters: SearchFilters, page?: number): Promise<Page<MangaSummary>>;
  quickSearch(q: string): Promise<MangaSummary[]>;
  manga(id: string): Promise<MangaDetail>;
  chapters(mangaId: string): Promise<Chapter[]>;
  pages(chapterId: string): Promise<ChapterPages>;
  /** Uncached raw catalog index page, for the crawler. Optional per source. */
  indexPage?(offset: number, sort: "Popularity" | "Subscribers"): Promise<MangaSummary[]>;
}

export class SourceError extends Error {
  constructor(message: string, public status = 502, public sourceId?: string) { super(message); }
}
