import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Logo } from "../components/Layout";

function useNext() {
  const [sp] = useSearchParams();
  const next = sp.get("next") ?? "/";
  return next.startsWith("/") ? next : "/";
}

export function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const next = useNext();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={next} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(email, password); nav(next, { replace: true }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Welcome back">
      <form onSubmit={submit} className="space-y-3">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="input" autoComplete="email" name="email" />
        <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="input" autoComplete="current-password" name="password" />
        {err && <div className="text-sm text-accent" role="alert">{err}</div>}
        <button className="btn-accent w-full" disabled={busy}>Sign in</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">No account? <Link to={`/register?next=${encodeURIComponent(next)}`} className="text-accent">Register</Link></p>
    </AuthShell>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const nav = useNavigate();
  const next = useNext();
  const [email, setEmail] = useState(""); const [username, setUsername] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={next} replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await register(email, username.toLowerCase(), password); nav(next, { replace: true }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Create your account">
      <form onSubmit={submit} className="space-y-3">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="input" autoComplete="email" name="email" />
        <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username (3-24 chars: a-z 0-9 _)" className="input" pattern="[A-Za-z0-9_]{3,24}" autoComplete="username" name="username" />
        <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (8+ chars)" className="input" autoComplete="new-password" name="password" />
        {err && <div className="text-sm text-accent" role="alert">{err}</div>}
        <button className="btn-accent w-full" disabled={busy}>Register</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">Already registered? <Link to={`/login?next=${encodeURIComponent(next)}`} className="text-accent">Sign in</Link></p>
    </AuthShell>
  );
}

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-10 w-full max-w-sm rounded-2xl border border-border bg-bg-2 p-6 shadow-xl">
      <div className="mb-6 flex flex-col items-center gap-3"><Logo /><h1 className="text-xl font-bold">{title}</h1></div>
      {children}
    </div>
  );
}
