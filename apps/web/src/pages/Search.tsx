import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, qs, type MangaSummary, type PageResult, type SourceInfo } from "../lib/api";
import { ErrorState, Grid, GridCard, Pager, Spinner } from "../components/ui";

const SORTS = [["relevance", "Best match"], ["popularity", "Popularity"], ["followers", "Most followed"], ["updated", "Latest updates"], ["added", "Recently added"], ["alpha", "A-Z"]];
const STATUSES = ["Ongoing", "Complete", "Hiatus", "Canceled"];
const TYPES = ["Manga", "Manhwa", "Manhua", "OEL"];

export default function Search() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get("q") ?? "";
  const page = Math.max(1, Number(sp.get("page") ?? 1) || 1);
  const tags = sp.getAll("tag");
  const status = sp.get("status") ?? "";
  const type = sp.get("type") ?? "";
  const sort = sp.get("sort") ?? (q ? "relevance" : "popularity");
  const [draft, setDraft] = useState(q);
  const [showFilters, setShowFilters] = useState(tags.length > 0 || !!status || !!type);

  const sources = useQuery({ queryKey: ["sources"], queryFn: () => api<{ sources: SourceInfo[]; primary: string }>("/api/sources"), staleTime: Infinity });
  const genres = sources.data?.sources[0]?.genres ?? [];

  const results = useQuery({
    queryKey: ["search", q, tags, status, type, sort, page],
    queryFn: () => api<PageResult<MangaSummary>>(`/api/search${qs({ q, tag: tags, status, type, sort, page })}`),
    placeholderData: keepPreviousData,
  });

  const update = (patch: Record<string, string | string[] | undefined>, resetPage = true) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x)); else if (v) next.set(k, v);
    }
    if (resetPage) next.delete("page");
    setSp(next);
  };
  const toggleTag = (t: string) => update({ tag: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => { e.preventDefault(); update({ q: draft.trim() }); }} className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search by title..." className="input" data-testid="search-input" />
        <button className="btn-accent">Search</button>
        <button type="button" className="btn-ghost" onClick={() => setShowFilters((s) => !s)}>Filters{tags.length + (status ? 1 : 0) + (type ? 1 : 0) > 0 ? ` (${tags.length + (status ? 1 : 0) + (type ? 1 : 0)})` : ""}</button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Sort</span>
        {SORTS.map(([id, label]) => (
          <button key={id} onClick={() => update({ sort: id })} className={`rounded-full px-3 py-1 text-xs font-semibold ${sort === id ? "bg-accent text-accent-text" : "bg-bg-3 text-muted hover:bg-bg-4"}`}>{label}</button>
        ))}
      </div>

      {showFilters && (
        <div className="space-y-4 rounded-xl border border-border bg-bg-2 p-4">
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Status</div>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map((s) => <button key={s} onClick={() => update({ status: status === s ? "" : s })} className={`rounded-full px-3 py-1 text-xs font-semibold ${status === s ? "bg-accent text-accent-text" : "bg-bg-3 text-muted hover:bg-bg-4"}`}>{s}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Type</div>
            <div className="flex flex-wrap gap-2">
              {TYPES.map((s) => <button key={s} onClick={() => update({ type: type === s ? "" : s })} className={`rounded-full px-3 py-1 text-xs font-semibold ${type === s ? "bg-accent text-accent-text" : "bg-bg-3 text-muted hover:bg-bg-4"}`}>{s}</button>)}
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Genres</div>
            <div className="flex flex-wrap gap-2">
              {genres.map((g) => <button key={g} onClick={() => toggleTag(g)} className={`rounded-full px-3 py-1 text-xs font-semibold ${tags.includes(g) ? "bg-accent text-accent-text" : "bg-bg-3 text-muted hover:bg-bg-4"}`}>{g}</button>)}
            </div>
          </div>
          {(tags.length > 0 || status || type) && <button className="text-xs text-accent" onClick={() => update({ tag: [], status: "", type: "" })}>Clear filters</button>}
        </div>
      )}

      {q && <h1 className="text-xl font-bold">Results for "{q}"</h1>}
      {results.isLoading && <Spinner />}
      {results.error && <ErrorState error={results.error} retry={() => results.refetch()} />}
      {results.data && (
        <>
          <Grid>{results.data.items.map((m) => <GridCard key={m.id} m={m} subtitle={[m.type, m.year, m.status].filter(Boolean).join(" - ")} />)}</Grid>
          {results.data.items.length === 0 && <div className="py-10 text-center text-muted">No results.</div>}
          {(page > 1 || results.data.hasMore) && <Pager page={page} hasMore={results.data.hasMore} onPage={(p) => { update({ page: String(p) }, false); window.scrollTo({ top: 0 }); }} />}
        </>
      )}
    </div>
  );
}
