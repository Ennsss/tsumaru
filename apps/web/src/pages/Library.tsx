import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, mangaHref, readHref, timeAgo, type Bookmark, type HistoryItem, type ListDetail, type ListSummary, type PageResult } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Cover, Empty, ErrorState, Grid, GridCard, Modal, Pager, Spinner } from "../components/ui";

export function Bookmarks() {
  const q = useQuery({ queryKey: ["bookmarks"], queryFn: () => api<{ items: Bookmark[] }>("/api/bookmarks") });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const items = q.data!.items;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Bookmarks <span className="text-base font-normal text-muted">({items.length})</span></h1>
      {items.length === 0 ? <Empty>No bookmarks yet. Open a series and hit <b>Bookmark</b>.</Empty> : (
        <Grid>{items.map((b) => <GridCard key={`${b.sourceId}:${b.mangaId}`} m={{ sourceId: b.sourceId, id: b.mangaId, title: b.title, cover: b.cover }} subtitle={`Added ${timeAgo(b.createdAt)}`} />)}</Grid>
      )}
    </div>
  );
}

export function History() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["history", page], queryFn: () => api<PageResult<HistoryItem>>(`/api/history?page=${page}`) });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/history/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["history"] }) });
  const clear = useMutation({ mutationFn: () => api(`/api/history`, { method: "DELETE" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["history"] }); qc.invalidateQueries({ queryKey: ["home"] }); } });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const items = q.data!.items;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">History</h1>
        {items.length > 0 && <button className="btn-ghost" onClick={() => { if (confirm("Clear all reading history and progress?")) clear.mutate(); }}>Clear all</button>}
      </div>
      {items.length === 0 ? <Empty>Nothing read yet.</Empty> : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg-2" data-testid="history-list">
          {items.map((h) => (
            <li key={h.id} className="flex items-center gap-3 px-3 py-2 hover:bg-bg-3">
              <Link to={mangaHref(h.sourceId, h.mangaId)} className="w-10 shrink-0"><Cover src={h.cover} alt="" /></Link>
              <div className="min-w-0 flex-1">
                <Link to={mangaHref(h.sourceId, h.mangaId)} className="block truncate text-sm font-semibold hover:text-accent">{h.mangaTitle}</Link>
                <div className="truncate text-xs text-muted">{h.chapterLabel} - {timeAgo(h.readAt)}{h.completed ? " - completed" : ""}</div>
              </div>
              <Link to={readHref(h.sourceId, h.chapterId)} className="btn-accent px-3 py-1 text-xs">{h.completed ? "Reread" : "Continue"}</Link>
              <button onClick={() => del.mutate(h.id)} className="text-xs text-muted hover:text-accent" title="Remove">x</button>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || q.data!.hasMore) && <Pager page={page} hasMore={q.data!.hasMore} onPage={setPage} />}
    </div>
  );
}

export function Lists() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["lists"], queryFn: () => api<{ items: ListSummary[] }>("/api/lists") });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [desc, setDesc] = useState(""); const [pub, setPub] = useState(false);
  const create = useMutation({
    mutationFn: () => api("/api/lists", { method: "POST", json: { name, description: desc, isPublic: pub } }),
    onSuccess: () => { setOpen(false); setName(""); setDesc(""); setPub(false); qc.invalidateQueries({ queryKey: ["lists"] }); },
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const items = q.data!.items;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">My lists</h1>
        <button className="btn-accent" onClick={() => setOpen(true)}>New list</button>
      </div>
      {items.length === 0 ? <Empty>No lists yet. Create one to group series however you like.</Empty> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((l) => (
            <li key={l.id}>
              <Link to={`/list/${l.id}`} className="card-hover block rounded-xl border border-border bg-bg-2 p-4">
                <div className="flex items-center justify-between"><span className="font-bold">{l.name}</span><span className="chip">{l.isPublic ? "Public" : "Private"}</span></div>
                {l.description && <div className="mt-1 line-clamp-2 text-sm text-muted">{l.description}</div>}
                <div className="mt-2 text-xs text-muted">{l.count} series - updated {timeAgo(l.updatedAt)}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New list">
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }} className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="input" required maxLength={100} />
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description (optional)" className="input" rows={2} maxLength={1000} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Public (anyone with the link can view)</label>
          <button className="btn-accent w-full" disabled={!name.trim() || create.isPending}>Create</button>
        </form>
      </Modal>
    </div>
  );
}

export function ListPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["list", id, user?.id], queryFn: () => api<ListDetail>(`/api/lists/${id}`) });
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(""); const [desc, setDesc] = useState(""); const [pub, setPub] = useState(false);
  const save = useMutation({
    mutationFn: () => api(`/api/lists/${id}`, { method: "PATCH", json: { name, description: desc, isPublic: pub } }),
    onSuccess: () => { setEditing(false); qc.invalidateQueries({ queryKey: ["list", id] }); qc.invalidateQueries({ queryKey: ["lists"] }); },
  });
  const remove = useMutation({ mutationFn: () => api(`/api/lists/${id}`, { method: "DELETE" }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["lists"] }); nav("/lists"); } });
  const removeItem = useMutation({ mutationFn: (k: { sourceId: string; mangaId: string }) => api(`/api/lists/${id}/items/${k.sourceId}/${k.mangaId}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["list", id] }) });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const l = q.data!;
  const startEdit = () => { setName(l.name); setDesc(l.description); setPub(l.isPublic); setEditing(true); };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold" data-testid="list-name">{l.name}</h1>
          <div className="mt-1 text-sm text-muted">by {l.owner} - {l.items.length} series - <span className={l.isPublic ? "text-accent" : ""}>{l.isPublic ? "Public" : "Private"}</span></div>
          {l.description && <p className="mt-2 max-w-2xl text-sm text-text/90">{l.description}</p>}
        </div>
        {l.isOwner && (
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={startEdit}>Edit</button>
            <button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(location.href)}>Copy link</button>
            <button className="btn-ghost" onClick={() => { if (confirm("Delete this list?")) remove.mutate(); }}>Delete</button>
          </div>
        )}
      </div>
      {l.items.length === 0 ? <Empty>This list is empty.</Empty> : (
        <Grid>
          {l.items.map((it) => (
            <div key={`${it.sourceId}:${it.mangaId}`} className="relative">
              <GridCard m={{ sourceId: it.sourceId, id: it.mangaId, title: it.title, cover: it.cover }} subtitle={`Added ${timeAgo(it.addedAt)}`} />
              {l.isOwner && <button onClick={() => removeItem.mutate(it)} className="absolute right-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white hover:bg-accent hover:text-accent-text" title="Remove">x</button>}
            </div>
          ))}
        </Grid>
      )}
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit list">
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} className="input" required maxLength={100} />
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} className="input" rows={2} maxLength={1000} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Public</label>
          <button className="btn-accent w-full" disabled={!name.trim() || save.isPending}>Save</button>
        </form>
      </Modal>
    </div>
  );
}
