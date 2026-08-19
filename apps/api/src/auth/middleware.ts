import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { Db } from "../db/client.js";
import { COOKIE, validateSession } from "./session.js";

export type AuthUser = { id: string; email: string; username: string };
export type Env = { Variables: { db: Db; user: AuthUser | null; sessionId: string | null } };

export const attachUser: MiddlewareHandler<Env> = async (c, next) => {
  const sid = getCookie(c, COOKIE) ?? null;
  const user = sid ? validateSession(c.get("db"), sid) : null;
  c.set("user", user);
  c.set("sessionId", user ? sid : null);
  await next();
};

export const requireAuth: MiddlewareHandler<Env> = async (c, next) => {
  if (!c.get("user")) return c.json({ error: "unauthorized" }, 401);
  await next();
};
