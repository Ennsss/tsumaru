import { Hono, type Context } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import { eq, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Env } from "../auth/middleware.js";
import type { Db } from "../db/client.js";
import { users } from "../db/schema.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { COOKIE, SESSION_TTL_MS, createSession, destroySession } from "../auth/session.js";

const registerSchema = z.object({
  email: z.string().email().max(254).transform((s) => s.toLowerCase()),
  username: z.string().regex(/^[a-z0-9_]{3,24}$/, "username must be 3-24 chars: a-z 0-9 _"),
  password: z.string().min(8, "password must be at least 8 chars").max(200),
});
const loginSchema = z.object({
  email: z.string().email().max(254).transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(200),
});

export const authRoutes = new Hono<Env>();

function setSession(c: Context<Env>, db: Db, userId: string) {
  const s = createSession(db, userId);
  setCookie(c, COOKIE, s.id, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: SESSION_TTL_MS / 1000, secure: process.env.NODE_ENV === "production" });
}

authRoutes.post("/register", async (c) => {
  const parsed = registerSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, 400);
  const { email, username, password } = parsed.data;
  const db = c.get("db");
  const clash = db.select({ email: users.email, username: users.username }).from(users)
    .where(or(eq(users.email, email), eq(users.username, username))).get();
  if (clash) return c.json({ error: clash.email === email ? "email already registered" : "username taken" }, 409);
  const id = randomUUID();
  db.insert(users).values({ id, email, username, passwordHash: await hashPassword(password), createdAt: Date.now() }).run();
  setSession(c, db, id);
  return c.json({ user: { id, email, username } }, 201);
});

authRoutes.post("/login", async (c) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "invalid" }, 400);
  const db = c.get("db");
  const u = db.select().from(users).where(eq(users.email, parsed.data.email)).get();
  if (!u || !(await verifyPassword(u.passwordHash, parsed.data.password))) return c.json({ error: "invalid email or password" }, 401);
  setSession(c, db, u.id);
  return c.json({ user: { id: u.id, email: u.email, username: u.username } });
});

authRoutes.post("/logout", (c) => {
  const sid = c.get("sessionId");
  if (sid) destroySession(c.get("db"), sid);
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});

authRoutes.get("/me", (c) => c.json({ user: c.get("user") }));
