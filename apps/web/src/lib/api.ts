export interface MangaSummary {
  sourceId: string; id: string; title: string; cover: string | null;
  latestChapter?: string | null; latestChapterId?: string | null; updatedAt?: string | null;
  status?: string | null; year?: number | null; type?: string | null; tags?: string[]; authors?: string[];
}
export interface MangaDetail extends MangaSummary {
  altTitles: string[]; authors: string[]; tags: string[]; status: string | null; type: string | null; year: number | null;
  description: string; official: boolean; adult: boolean; related: { id: string; title: string; relation: string }[];
  links: { label: string; url: string }[]; followers: number | null;
}
export interface Chapter { id: string; label: string; number: number | null; publishedAt: string | null }
export interface Progress {
  userId: string; sourceId: string; mangaId: string; mangaTitle: string; cover: string | null;
  chapterId: string; chapterLabel: string; page: number; pageCount: number; updatedAt: number;
}
export interface ChapterData {
  sourceId: string; chapterId: string; mangaId: string; mangaTitle: string; label: string; pages: string[];
  prev: string | null; next: string | null; index: number; total: number; progress: Progress | null; proxy: boolean;
}
export interface PageResult<T> { items: T[]; page: number; hasMore: boolean }
export interface User { id: string; email: string; username: string }
export interface Bookmark { userId: string; sourceId: string; mangaId: string; title: string; cover: string | null; createdAt: number }
export interface HistoryItem { id: string; sourceId: string; mangaId: string; mangaTitle: string; cover: string | null; chapterId: string; chapterLabel: string; readAt: number; completed: number }
export interface ListSummary { id: string; name: string; description: string; isPublic: boolean; count: number; createdAt: number; updatedAt: number }
export interface ListItem { listId: string; sourceId: string; mangaId: string; title: string; cover: string | null; addedAt: number }
export interface ListDetail { id: string; userId: string; name: string; description: string; isPublic: boolean; owner: string; items: ListItem[]; isOwner: boolean; createdAt: number; updatedAt: number }
export interface Comment { id: string; body: string; createdAt: number; userId: string; username: string }
export interface HomeData {
  source: string; trending: MangaSummary[] | null; popular: MangaSummary[] | null; recentlyUpdated: MangaSummary[] | null;
  recentlyAdded: MangaSummary[] | null; continueReading: Progress[]; errors: string[];
}
export interface SourceInfo { id: string; name: string; baseUrl: string; genres: string[] }

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    credentials: "same-origin",
    headers: { ...(json !== undefined ? { "content-type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const qs = (params: Record<string, string | number | string[] | undefined | null>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x)); else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const mangaHref = (sourceId: string, id: string) => `/manga/${sourceId}/${id}`;
export const readHref = (sourceId: string, chapterId: string, page?: number) => `/read/${sourceId}/${chapterId}${page ? `?page=${page + 1}` : ""}`;

export function timeAgo(input: string | number | null | undefined): string {
  if (!input) return "";
  const t = typeof input === "number" ? input : Date.parse(input);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  const m = s / 60; if (m < 60) return `${Math.floor(m)}m ago`;
  const h = m / 60; if (h < 24) return `${Math.floor(h)}h ago`;
  const d = h / 24; if (d < 30) return `${Math.floor(d)}d ago`;
  const mo = d / 30; if (mo < 12) return `${Math.floor(mo)}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}
