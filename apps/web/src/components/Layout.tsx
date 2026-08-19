import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, mangaHref, qs, type MangaSummary } from "../lib/api";
import { useAuth } from "../lib/auth";
import { THEMES, useTheme } from "../lib/theme";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 64 64" className="h-8 w-8"><rect width="64" height="64" rx="14" fill="var(--bg-3)" /><path d="M14 18h36v9H37v23h-10V27H14z" fill="var(--accent)" /></svg>
      <span className="text-xl font-extrabold tracking-tight">Tsumaru</span>
    </Link>
  );
}

function QuickSearch() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const results = useQuery({
    queryKey: ["quick", debounced],
    queryFn: () => api<{ items: MangaSummary[] }>(`/api/search/quick${qs({ q: debounced })}`),
    enabled: debounced.length >= 2,
  });
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc); return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (q.trim()) { setOpen(false); nav(`/search${qs({ q: q.trim() })}`); } };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <form onSubmit={submit}>
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Search manga..." className="input" aria-label="Search" />
      </form>
      {open && debounced.length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-xl border border-border bg-bg-2 shadow-2xl">
          {results.isLoading && <div className="p-3 text-sm text-muted">Searching...</div>}
          {results.data?.items.slice(0, 8).map((m) => (
            <Link key={m.id} to={mangaHref(m.sourceId, m.id)} onClick={() => setOpen(false)} className="flex items-center gap-3 px-3 py-2 hover:bg-bg-3">
              <div className="h-12 w-9 shrink-0 overflow-hidden rounded bg-bg-3">{m.cover && <img src={m.cover} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />}</div>
              <div className="truncate text-sm font-medium">{m.title}</div>
            </Link>
          ))}
          {results.data && results.data.items.length === 0 && <div className="p-3 text-sm text-muted">No results</div>}
          <button onClick={submit} className="block w-full border-t border-border px-3 py-2 text-left text-sm text-accent hover:bg-bg-3">See all results for "{debounced}"</button>
        </div>
      )}
    </div>
  );
}

function ThemeSwitcher() {
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="btn-ghost h-9 px-3" title="Theme" aria-label="Theme">
        <span className="h-3.5 w-3.5 rounded-full" style={{ background: THEMES.find((t) => t.id === theme)?.accent }} />
        <span className="hidden sm:inline">Theme</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-bg-2 p-1 shadow-2xl" onMouseLeave={() => setOpen(false)}>
          {THEMES.map((t) => (
            <button key={t.id} onClick={() => { setTheme(t.id); setOpen(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-bg-3 ${theme === t.id ? "text-accent" : ""}`} data-theme-option={t.id}>
              <span className="h-5 w-5 rounded-full border border-border" style={{ background: `linear-gradient(135deg, ${t.color} 50%, ${t.accent} 50%)` }} />
              {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  if (!user) return <Link to="/login" className="btn-accent h-9">Sign in</Link>;
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="btn-ghost h-9 px-3" data-testid="user-menu">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-text">{user.username[0]?.toUpperCase()}</span>
        <span className="hidden sm:inline">{user.username}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-bg-2 p-1 shadow-2xl" onMouseLeave={() => setOpen(false)}>
          {[["/bookmarks", "Bookmarks"], ["/history", "History"], ["/lists", "Lists"]].map(([to, label]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm hover:bg-bg-3">{label}</Link>
          ))}
          <button onClick={async () => { setOpen(false); await logout(); nav("/"); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-bg-3" data-testid="logout">Log out</button>
        </div>
      )}
    </div>
  );
}

const navClass = ({ isActive }: { isActive: boolean }) => `rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-bg-3 ${isActive ? "text-accent" : "text-muted"}`;

export function Layout() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            <NavLink to="/browse/trending" className={navClass}>Browse</NavLink>
            {user && <NavLink to="/bookmarks" className={navClass}>Bookmarks</NavLink>}
            {user && <NavLink to="/history" className={navClass}>History</NavLink>}
            {user && <NavLink to="/lists" className={navClass}>Lists</NavLink>}
          </nav>
          <div className="ml-auto flex flex-1 items-center justify-end gap-2">
            <QuickSearch />
            <ThemeSwitcher />
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted">
        Tsumaru - a self-hosted manga reader. Content is fetched live from third-party sources.
      </footer>
    </div>
  );
}
