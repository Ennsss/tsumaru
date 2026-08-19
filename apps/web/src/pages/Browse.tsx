import { NavLink, useParams, useSearchParams } from "react-router-dom";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { api, qs, type MangaSummary, type PageResult } from "../lib/api";
import { ErrorState, Grid, GridCard, Pager, Spinner } from "../components/ui";

export const METRICS = [
  ["trending", "Trending"], ["popular", "Popular"], ["most-followed", "Most Followed"],
  ["recently-updated", "Recently Updated"], ["recently-added", "Recently Added"],
] as const;

export default function Browse() {
  const { metric = "trending" } = useParams();
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, Number(sp.get("page") ?? 1) || 1);
  const valid = METRICS.some(([m]) => m === metric);
  const q = useQuery({
    queryKey: ["browse", metric, page],
    queryFn: () => api<PageResult<MangaSummary>>(`/api/browse/${metric}${qs({ page })}`),
    enabled: valid, placeholderData: keepPreviousData,
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Browse</h1>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {METRICS.map(([m, label]) => (
          <NavLink key={m} to={`/browse/${m}`} className={({ isActive }) => `whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold ${isActive ? "bg-accent text-accent-text" : "bg-bg-3 text-muted hover:bg-bg-4"}`}>{label}</NavLink>
        ))}
        <NavLink to="/search" className="whitespace-nowrap rounded-full bg-bg-3 px-4 py-1.5 text-sm font-semibold text-muted hover:bg-bg-4">Advanced search</NavLink>
      </div>
      {!valid && <ErrorState error={new Error("Unknown browse tab")} />}
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.data && (
        <>
          <Grid>{q.data.items.map((m, i) => <GridCard key={`${m.id}-${i}`} m={m} />)}</Grid>
          {q.data.items.length === 0 && <div className="text-center text-muted">Nothing here.</div>}
          {(page > 1 || q.data.hasMore) && <Pager page={page} hasMore={q.data.hasMore} onPage={(p) => { setSp({ page: String(p) }); window.scrollTo({ top: 0 }); }} />}
        </>
      )}
    </div>
  );
}
