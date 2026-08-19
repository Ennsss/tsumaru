import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, mangaHref, readHref, timeAgo, type Chapter, type ListSummary, type MangaDetail, type Progress } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Comments } from "../components/Comments";
import { Cover, ErrorState, Modal, Spinner } from "../components/ui";

export default function Manga() {
  const { source = "", id = "" } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();

  const manga = useQuery({ queryKey: ["manga", source, id], queryFn: () => api<MangaDetail>(`/api/manga/${source}/${id}`), staleTime: 10 * 60_000 });
  const chapters = useQuery({ queryKey: ["chapters", source, id], queryFn: () => api<{ chapters: Chapter[] }>(`/api/manga/${source}/${id}/chapters`), staleTime: 5 * 60_000 });
  const bookmark = useQuery({ queryKey: ["bookmark", source, id], queryFn: () => api<{ bookmarked: boolean }>(`/api/bookmarks/${source}/${id}`), enabled: !!user });
  const progress = useQuery({ queryKey: ["progress", source, id], queryFn: () => api<{ progress: Progress | null; read: { chapterId: string; completed: number }[] }>(`/api/progress/${source}/${id}`), enabled: !!user });

  const toggleBookmark = useMutation({
    mutationFn: () => bookmark.data?.bookmarked
      ? api(`/api/bookmarks/${source}/${id}`, { method: "DELETE" })
      : api(`/api/bookmarks/${source}/${id}`, { method: "PUT", json: { title: manga.data!.title, cover: manga.data!.cover } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bookmark", source, id] }); qc.invalidateQueries({ queryKey: ["bookmarks"] }); },
  });

  const [asc, setAsc] = useState(false);
  const [filter, setFilter] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const list = useMemo(() => {
    let c = chapters.data?.chapters ?? [];
    if (filter.trim()) { const f = filter.trim().toLowerCase(); c = c.filter((x) => x.label.toLowerCase().includes(f)); }
    return asc ? [...c].reverse() : c;
  }, [chapters.data, asc, filter]);
  const readSet = useMemo(() => new Set(progress.data?.read.filter((r) => r.completed).map((r) => r.chapterId) ?? []), [progress.data]);

  if (manga.isLoading) return <Spinner />;
  if (manga.error) return <ErrorState error={manga.error} retry={() => manga.refetch()} />;
  const m = manga.data!;
  const all = chapters.data?.chapters ?? [];
  const first = all[all.length - 1];
  const cont = progress.data?.progress;
  const startHref = cont ? readHref(source, cont.chapterId, cont.page) : first ? readHref(source, first.id) : null;

  return (
    <div className="space-y-8">
      <div className="grid gap-6 md:grid-cols-[220px_1fr] lg:grid-cols-[260px_1fr]">
        <div className="mx-auto w-48 md:mx-0 md:w-full">
          <Cover src={m.cover} alt={m.title} className="shadow-xl" />
        </div>
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl" data-testid="manga-title">{m.title}</h1>
            {m.altTitles.length > 0 && <div className="mt-1 text-sm text-muted">{m.altTitles.slice(0, 4).join(" / ")}</div>}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {m.status && <span className="chip">{m.status}</span>}
            {m.type && <span className="chip">{m.type}</span>}
            {m.year && <span className="chip">{m.year}</span>}
            {m.official && <span className="chip text-accent">Official translation</span>}
            {m.adult && <span className="chip">18+</span>}
            {m.followers != null && <span className="chip">{m.followers.toLocaleString()} followers</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {startHref ? <Link to={startHref} className="btn-accent" data-testid="start-reading">{cont ? `Continue ${cont.chapterLabel}` : "Start reading"}</Link> : <span className="btn-ghost opacity-60">No chapters</span>}
            {user ? (
              <>
                <button className={`btn-ghost ${bookmark.data?.bookmarked ? "text-accent" : ""}`} onClick={() => toggleBookmark.mutate()} disabled={toggleBookmark.isPending || bookmark.isLoading} data-testid="bookmark-btn">
                  {bookmark.data?.bookmarked ? "Bookmarked" : "Bookmark"}
                </button>
                <button className="btn-ghost" onClick={() => setListOpen(true)}>Add to list</button>
              </>
            ) : (
              <button className="btn-ghost" onClick={() => nav(`/login?next=${encodeURIComponent(mangaHref(source, id))}`)}>Bookmark</button>
            )}
          </div>
          {m.authors.length > 0 && <div className="text-sm"><span className="text-muted">Author(s): </span>{m.authors.join(", ")}</div>}
          {m.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {m.tags.map((t) => <Link key={t} to={`/search?tag=${encodeURIComponent(t)}`} className="chip hover:text-accent">{t}</Link>)}
            </div>
          )}
          {m.description && <p className="whitespace-pre-wrap text-sm leading-relaxed text-text/90">{m.description}</p>}
          {m.links.length > 0 && (
            <div className="flex flex-wrap gap-3 text-xs">
              {m.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="text-muted underline hover:text-accent">{l.label}</a>)}
            </div>
          )}
          {m.related.length > 0 && (
            <div className="text-sm">
              <div className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">Related</div>
              <ul className="space-y-0.5">
                {m.related.map((r) => <li key={r.id}><Link to={mangaHref(source, r.id)} className="hover:text-accent">{r.title}</Link> <span className="text-muted">({r.relation})</span></li>)}
              </ul>
            </div>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">Chapters {all.length > 0 && <span className="text-sm font-normal text-muted">({all.length})</span>}</h2>
          <div className="ml-auto flex items-center gap-2">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter..." className="input w-36 py-1.5" />
            <button className="btn-ghost py-1.5" onClick={() => setAsc((a) => !a)}>{asc ? "Oldest first" : "Newest first"}</button>
          </div>
        </div>
        {chapters.isLoading && <Spinner />}
        {chapters.error && <ErrorState error={chapters.error} retry={() => chapters.refetch()} />}
        {chapters.data && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg-2" data-testid="chapter-list">
            {list.map((c) => {
              const isRead = readSet.has(c.id); const isCurrent = cont?.chapterId === c.id;
              return (
                <li key={c.id}>
                  <Link to={readHref(source, c.id)} className={`flex items-center gap-3 px-4 py-2.5 hover:bg-bg-3 ${isRead && !isCurrent ? "text-muted" : ""}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${isCurrent ? "bg-accent" : isRead ? "bg-bg-4" : "bg-accent/40"}`} />
                    <span className="flex-1 truncate text-sm font-medium">{c.label}</span>
                    {isCurrent && <span className="text-xs text-accent">p.{(cont?.page ?? 0) + 1}</span>}
                    <span className="text-xs text-muted">{timeAgo(c.publishedAt)}</span>
                  </Link>
                </li>
              );
            })}
            {list.length === 0 && <li className="p-6 text-center text-sm text-muted">No chapters{filter ? " match" : " available"}.</li>}
          </ul>
        )}
      </section>

      <Comments type="manga" sourceId={source} targetId={id} />
      {user && <AddToListModal open={listOpen} onClose={() => setListOpen(false)} source={source} id={id} title={m.title} cover={m.cover} />}
    </div>
  );
}

function AddToListModal({ open, onClose, source, id, title, cover }: { open: boolean; onClose: () => void; source: string; id: string; title: string; cover: string | null }) {
  const qc = useQueryClient();
  const lists = useQuery({ queryKey: ["lists"], queryFn: () => api<{ items: ListSummary[] }>("/api/lists"), enabled: open });
  const containing = useQuery({ queryKey: ["lists-containing", source, id], queryFn: () => api<{ listIds: string[] }>(`/api/lists/containing/${source}/${id}`), enabled: open });
  const [name, setName] = useState("");
  const invalidate = () => { qc.invalidateQueries({ queryKey: ["lists"] }); qc.invalidateQueries({ queryKey: ["lists-containing", source, id] }); };
  const toggle = useMutation({
    mutationFn: (l: { id: string; has: boolean }) => l.has ? api(`/api/lists/${l.id}/items/${source}/${id}`, { method: "DELETE" }) : api(`/api/lists/${l.id}/items/${source}/${id}`, { method: "PUT", json: { title, cover } }),
    onSuccess: invalidate,
  });
  const create = useMutation({
    mutationFn: async () => { const l = await api<{ id: string }>("/api/lists", { method: "POST", json: { name } }); await api(`/api/lists/${l.id}/items/${source}/${id}`, { method: "PUT", json: { title, cover } }); },
    onSuccess: () => { setName(""); invalidate(); },
  });
  const has = new Set(containing.data?.listIds ?? []);
  return (
    <Modal open={open} onClose={onClose} title="Add to list">
      <ul className="max-h-64 space-y-1 overflow-y-auto">
        {lists.data?.items.map((l) => (
          <li key={l.id}>
            <button onClick={() => toggle.mutate({ id: l.id, has: has.has(l.id) })} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-bg-3">
              <span>{l.name} <span className="text-xs text-muted">({l.count})</span></span>
              <span className={has.has(l.id) ? "text-accent" : "text-muted"}>{has.has(l.id) ? "Added" : "+"}</span>
            </button>
          </li>
        ))}
        {lists.data && lists.data.items.length === 0 && <li className="px-3 py-2 text-sm text-muted">You have no lists yet.</li>}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }} className="mt-4 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New list name" className="input" />
        <button className="btn-accent" disabled={!name.trim() || create.isPending}>Create</button>
      </form>
    </Modal>
  );
}
