import { createContext, useContext, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { api, type User } from "./api";

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  register(email: string, username: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ user: User | null }>("/api/auth/me"), staleTime: 60_000 });
  const refresh = async () => { await qc.invalidateQueries(); };
  const value: AuthCtx = {
    user: me.data?.user ?? null,
    loading: me.isLoading,
    async login(email, password) { await api("/api/auth/login", { method: "POST", json: { email, password } }); await refresh(); },
    async register(email, username, password) { await api("/api/auth/register", { method: "POST", json: { email, username, password } }); await refresh(); },
    async logout() { await api("/api/auth/logout", { method: "POST" }); qc.clear(); await qc.invalidateQueries({ queryKey: ["me"] }); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

/** Redirects logged-out users to /login?next=<current> (spec done-condition 5). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="p-8 text-center text-muted">Loading...</div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}
