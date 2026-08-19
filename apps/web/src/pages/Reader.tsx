import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, mangaHref, readHref, type ChapterData } from "../lib/api";
import { useAuth } from "../lib/auth";
import { usePref } from "../lib/theme";
import { Comments } from "../components/Comments";
import { ErrorState, Spinner } from "../components/ui";

type Mode = "strip" | "paged";
type Fit = "width" | "height" | "original";

export default function Reader() {
  const { source = "", chapterId = "" } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [mode, setMode] = usePref<Mode>("reader-mode", "strip");
  const [fit, setFit] = usePref<Fit>("reader-fit", "width");
  const [showBar, setShowBar] = useState(true);

  const q = useQuery({ queryKey: ["chapter", source, chapterId, !!user], queryFn: () => api<ChapterData>(`/api/chapter/${source}/${chapterId}`), staleTime: 5 * 60_000 });
  const d = q.data;
  const pages = useMemo(() => (d ? d.pages.map((u) => (d.proxy ? `/api/img?u=${encodeURIComponent(u)}` : u)) : []), [d]);

  // current page: from ?page= (1-based) or saved progress
  const initial = Math.max(0, (Number(sp.get("page")) || (d?.progress?.page ?? 0) + 1) - 1);
  const [page, setPage] = useState(initial);
  useEffect(() => { if (d) setPage(Math.min(initial, Math.max(0, d.pages.length - 1))); }, [d?.chapterId]); // eslint-disable-line react-hooks/exhaustive-deps

  // progress sync (debounced)
  const saveTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!user || !d || !d.mangaId) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api("/api/progress", { method: "PUT", json: { sourceId: source, mangaId: d.mangaId, mangaTitle: d.mangaTitle, cover: null, chapterId, chapterLabel: d.label, page, pageCount: d.pages.length } })
        .then(() => { qc.invalidateQueries({ queryKey: ["home"] }); qc.invalidateQueries({ queryKey: ["progress", source, d.mangaId] }); }).catch(() => {});
    }, 600);
    return () => { if (saveTimer.current) window.clearTimeout(saveTimer.current); };
  }, [page, user, d, source, chapterId, qc]);

  // keep ?page= in the URL (replace, no history spam)
  useEffect(() => {
    if (!d) return;
    const cur = sp.get("page");
    if (cur !== String(page + 1)) { const next = new URLSearchParams(sp); next.set("page", String(page + 1)); setSp(next, { replace: true }); }
  }, [page, d]); // eslint-disable-line react-hooks/exhaustive-deps

  // preload next 3 pages
  useEffect(() => {
    pages.slice(page + 1, page + 4).forEach((u) => { const img = new Image(); img.src = u; });
  }, [page, pages]);

  const goChapter = useCallback((id: string | null) => { if (id) nav(readHref(source, id)); }, [nav, source]);
  const markCurrentRead = useCallback(() => {
    if (!user || !d?.mangaId) return;
    api("/api/progress/mark-read", { method: "POST", json: { sourceId: source, mangaId: d.mangaId, mangaTitle: d.mangaTitle, chapterId, chapterLabel: d.label } }).catch(() => {});
  }, [user, d, source, chapterId]);
  const nextChapter = useCallback(() => { markCurrentRead(); goChapter(d?.next ?? null); }, [markCurrentRead, goChapter, d]);

  const next = useCallback(() => {
    if (!d) return;
    if (page < d.pages.length - 1) setPage((p) => p + 1);
    else if (d.next) nextChapter();
  }, [d, page, nextChapter]);
  const prev = useCallback(() => {
    if (!d) return;
    if (page > 0) setPage((p) => p - 1);
    else if (d.prev) goChapter(d.prev);
  }, [d, page, goChapter]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA" || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight" || (e.key === " " && mode === "paged")) { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
      else if (e.key === "m") setMode(mode === "strip" ? "paged" : "strip");
      else if (e.key === "h") setShowBar((s) => !s);
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, mode, setMode]);

  // strip mode: track which page is in view
  const stripRefs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (mode !== "strip" || !d) return;
    const obs = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (vis) { const idx = Number((vis.target as HTMLElement).dataset.idx); if (!Number.isNaN(idx)) setPage(idx); }
    }, { threshold: [0.25, 0.5, 0.75] });
    stripRefs.current.forEach((el) => el && obs.observe(el));
    return () => obs.disconnect();
  }, [mode, d, pages.length]);
  // strip mode: scroll to initial page once
  const scrolledOnce = useRef(false);
  useEffect(() => {
    if (mode !== "strip" || !d || scrolledOnce.current) return;
    scrolledOnce.current = true;
    if (initial > 0) setTimeout(() => stripRefs.current[initial]?.scrollIntoView({ block: "start" }), 50);
  }, [mode, d, initial]);
  useEffect(() => { scrolledOnce.current = false; }, [chapterId]);

  if (q.isLoading) return <Spinner />;
  if (q.error || !d) return <div className="p-6"><ErrorState error={q.error ?? new Error("Chapter unavailable")} retry={() => q.refetch()} /></div>;

  const fitClass = fit === "width" ? "w-full max-w-[900px]" : fit === "height" ? "h-[calc(100dvh-3rem)] w-auto max-w-full" : "max-w-none";
  const atEnd = page >= d.pages.length - 1;

  return (
    <div className="-mx-4 -my-6 min-h-dvh bg-bg">
      {/* top bar */}
      <div className={`sticky top-0 z-20 border-b border-border bg-bg/95 backdrop-blur transition-transform ${showBar ? "" : "-translate-y-full"}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <Link to={d.mangaId ? mangaHref(source, d.mangaId) : "/"} className="truncate font-bold hover:text-accent" data-testid="reader-title">{d.mangaTitle || "Back"}</Link>
          <span className="text-muted">/</span>
          <span className="truncate text-muted" data-testid="reader-chapter">{d.label}</span>
          <span className="ml-auto text-xs text-muted" data-testid="reader-page">{page + 1} / {d.pages.length}</span>
          <div className="flex items-center gap-1">
            <button className="btn-ghost px-2 py-1 text-xs" disabled={!d.prev} onClick={() => goChapter(d.prev)} title="Previous chapter">Prev</button>
            <button className="btn-ghost px-2 py-1 text-xs" disabled={!d.next} onClick={nextChapter} title="Next chapter" data-testid="next-chapter">Next</button>
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setMode(mode === "strip" ? "paged" : "strip")} title="Toggle reading mode (m)">{mode === "strip" ? "Strip" : "Paged"}</button>
            <select value={fit} onChange={(e) => setFit(e.target.value as Fit)} className="rounded-lg bg-bg-3 px-2 py-1 text-xs" title="Image size">
              <option value="width">Fit width</option><option value="height">Fit height</option><option value="original">Original</option>
            </select>
          </div>
        </div>
      </div>

      {mode === "strip" ? (
        <div className="mx-auto flex flex-col items-center" onClick={() => setShowBar((s) => !s)}>
          {pages.map((u, i) => (
            <div key={u} data-idx={i} ref={(el) => { stripRefs.current[i] = el; }} className="flex w-full justify-center">
              <img src={u} alt={`Page ${i + 1}`} loading={i < 3 ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" className={`${fitClass} h-auto`} style={{ minHeight: 200 }} data-testid="page-img" />
            </div>
          ))}
        </div>
      ) : (
        <div className="relative mx-auto flex min-h-[calc(100dvh-3rem)] select-none items-start justify-center">
          <button className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize" onClick={prev} aria-label="Previous page" />
          <button className="absolute inset-y-0 right-0 w-1/3 cursor-e-resize" onClick={next} aria-label="Next page" />
          <img src={pages[page]} alt={`Page ${page + 1}`} decoding="async" referrerPolicy="no-referrer" className={`${fitClass} h-auto`} data-testid="page-img" onClick={() => setShowBar((s) => !s)} />
        </div>
      )}

      {/* end-of-chapter panel */}
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        {(mode === "strip" || atEnd) && (
          <div className="rounded-2xl border border-border bg-bg-2 p-6 text-center">
            <div className="text-lg font-bold">End of {d.label}</div>
            <div className="mt-4 flex justify-center gap-3">
              <button className="btn-ghost" disabled={!d.prev} onClick={() => goChapter(d.prev)}>Previous chapter</button>
              {d.next ? <button className="btn-accent" onClick={nextChapter} data-testid="next-chapter-end">Next chapter</button> : <span className="btn-ghost opacity-60">Latest chapter</span>}
            </div>
            {d.mangaId && <Link to={mangaHref(source, d.mangaId)} className="mt-3 inline-block text-sm text-muted hover:text-accent">Back to series</Link>}
          </div>
        )}
        <Comments type="chapter" sourceId={source} targetId={chapterId} />
      </div>
    </div>
  );
}
