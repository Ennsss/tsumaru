import { useSyncExternalStore } from "react";

export const THEMES = [
  { id: "slate", name: "Slate", color: "#1d1e20", accent: "#ff6b4a" },
  { id: "midnight", name: "Midnight", color: "#000000", accent: "#7c8cff" },
  { id: "dusk", name: "Dusk", color: "#171a21", accent: "#f5b451" },
  { id: "graphite", name: "Graphite", color: "#121212", accent: "#4ade80" },
  { id: "plum", name: "Plum", color: "#1c181d", accent: "#e879f9" },
  { id: "ash", name: "Ash", color: "#1a1816", accent: "#f97316" },
  { id: "jade", name: "Jade", color: "#1a1e1d", accent: "#2dd4bf" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const KEY = "tsumaru-theme";
const listeners = new Set<() => void>();

function current(): ThemeId {
  const t = (document.documentElement.dataset.theme ?? "slate") as ThemeId;
  return THEMES.some((x) => x.id === t) ? t : "slate";
}

export function setTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  const meta = document.querySelector("meta[name='theme-color']");
  const t = THEMES.find((x) => x.id === id);
  if (meta && t) meta.setAttribute("content", t.color);
  listeners.forEach((l) => l());
}

export function useTheme(): [ThemeId, (id: ThemeId) => void] {
  const theme = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, current, () => "slate" as ThemeId);
  return [theme, setTheme];
}

/** Small persisted-preference helper (reader settings etc.) */
export function usePref<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const k = `tsumaru-${key}`;
  const get = () => { try { return (localStorage.getItem(k) as T) ?? fallback; } catch { return fallback; } };
  const val = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, get, () => fallback);
  const set = (v: T) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } listeners.forEach((l) => l()); };
  return [val, set];
}
