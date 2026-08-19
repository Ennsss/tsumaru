import { Link } from "react-router-dom";
import { mangaHref, readHref, timeAgo, type MangaSummary, type Progress } from "../lib/api";
import type { ReactNode } from "react";

export function Spinner({ className = "" }: { className?: string }) {
  return <div className={`flex justify-center py-10 ${className}`}><div className="h-8 w-8 animate-spin rounded-full border-2 border-bg-4 border-t-accent" /></div>;
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = (error as Error)?.message ?? "Something went wrong";
  return (
    <div className="rounded-xl border border-border bg-bg-2 p-6 text-center">
      <div className="text-lg font-semibold">Couldn't load this</div>
      <div className="mt-1 text-sm text-muted">{msg}</div>
      {retry && <button className="btn-ghost mt-4" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted">{children}</div>;
}

export function Cover({ src, alt, className = "" }: { src: string | null | undefined; alt: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-lg bg-bg-3 ${className}`} style={{ aspectRatio: "2/3" }}>
      {src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : <div className="flex h-full items-center justify-center text-xs text-muted">no cover</div>}
    </div>
  );
}

export function SeriesCard({ m, subtitle }: { m: MangaSummary; subtitle?: ReactNode }) {
  return (
    <Link to={mangaHref(m.sourceId, m.id)} className="card-hover group block w-36 shrink-0 sm:w-40" title={m.title}>
      <Cover src={m.cover} alt={m.title} />
      <div className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-accent">{m.title}</div>
      <div className="mt-0.5 truncate text-xs text-muted">
        {subtitle ?? (m.latestChapter ? <>{m.latestChapter}{m.updatedAt ? ` - ${timeAgo(m.updatedAt)}` : ""}</> : m.status ?? m.type ?? "")}
      </div>
    </Link>
  );
}

export function ProgressCard({ p }: { p: Progress }) {
  const pct = p.pageCount ? Math.round(((p.page + 1) / p.pageCount) * 100) : 0;
  return (
    <Link to={readHref(p.sourceId, p.chapterId, p.page)} className="card-hover group block w-36 shrink-0 sm:w-40" title={`${p.mangaTitle} - ${p.chapterLabel}`}>
      <div className="relative">
        <Cover src={p.cover} alt={p.mangaTitle} />
        <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-accent">{p.mangaTitle}</div>
      <div className="mt-0.5 truncate text-xs text-muted">{p.chapterLabel} - p.{p.page + 1}{p.pageCount ? `/${p.pageCount}` : ""}</div>
    </Link>
  );
}

export function Row({ title, href, children, action }: { title: string; href?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold sm:text-xl">{href ? <Link to={href} className="hover:text-accent">{title}</Link> : title}</h2>
        {action ?? (href && <Link to={href} className="text-sm font-medium text-muted hover:text-accent">See more</Link>)}
      </div>
      <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">{children}</div>
    </section>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">{children}</div>;
}

export function GridCard({ m, subtitle }: { m: MangaSummary; subtitle?: ReactNode }) {
  return (
    <Link to={mangaHref(m.sourceId, m.id)} className="card-hover group block" title={m.title}>
      <Cover src={m.cover} alt={m.title} />
      <div className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-accent">{m.title}</div>
      <div className="mt-0.5 truncate text-xs text-muted">{subtitle ?? (m.latestChapter ?? m.status ?? m.type ?? "")}</div>
    </Link>
  );
}

export function Pager({ page, hasMore, onPage }: { page: number; hasMore: boolean; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-center gap-3 py-6">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="text-sm text-muted">Page {page}</span>
      <button className="btn-ghost" disabled={!hasMore} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl border border-border bg-bg-2 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h3 className="text-lg font-bold">{title}</h3><button className="text-muted hover:text-text" onClick={onClose} aria-label="Close">x</button></div>
        {children}
      </div>
    </div>
  );
}
