import { useQuery } from "@tanstack/react-query";
import { api, type HomeData } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ErrorState, ProgressCard, Row, SeriesCard, Spinner } from "../components/ui";

export default function Home() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["home", !!user], queryFn: () => api<HomeData>("/api/home"), staleTime: 60_000 });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data!;
  const allDown = !d.trending && !d.popular && !d.recentlyUpdated && !d.recentlyAdded;
  return (
    <div className="space-y-10">
      {d.errors.length > 0 && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm" data-testid="home-error">
          <strong>Source trouble:</strong> {allDown ? "the content source is unreachable right now." : "some rows could not be loaded."} <button className="ml-2 underline" onClick={() => q.refetch()}>Retry</button>
          <div className="mt-1 text-xs text-muted">{d.errors[0]}</div>
        </div>
      )}
      {d.continueReading.length > 0 && (
        <Row title="Continue Reading" href="/history">
          {d.continueReading.map((p) => <ProgressCard key={`${p.sourceId}:${p.mangaId}`} p={p} />)}
        </Row>
      )}
      {d.trending && <Row title="Trending" href="/browse/trending">{d.trending.map((m) => <SeriesCard key={m.id} m={m} subtitle="Hot this week" />)}</Row>}
      {d.recentlyUpdated && <Row title="Recently Updated" href="/browse/recently-updated">{d.recentlyUpdated.map((m, i) => <SeriesCard key={`${m.id}-${i}`} m={m} />)}</Row>}
      {d.popular && <Row title="Popular" href="/browse/popular">{d.popular.map((m) => <SeriesCard key={m.id} m={m} subtitle={[m.type, m.year].filter(Boolean).join(" - ")} />)}</Row>}
      {d.recentlyAdded && <Row title="Recently Added" href="/browse/recently-added">{d.recentlyAdded.map((m) => <SeriesCard key={m.id} m={m} subtitle="New series" />)}</Row>}
    </div>
  );
}
