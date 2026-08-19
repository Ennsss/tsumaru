import { Hono } from "hono";
import { logger } from "hono/logger";
import type { Db } from "./db/client.js";
import { attachUser, type Env } from "./auth/middleware.js";
import { authRoutes } from "./routes/auth.js";

export function createApp(db: Db, opts: { log?: boolean } = {}) {
  const app = new Hono<Env>();
  if (opts.log) app.use(logger());
  app.use("*", async (c, next) => { c.set("db", db); await next(); });
  app.use("*", attachUser);
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/auth", authRoutes);
  app.notFound((c) => c.json({ error: "not found" }, 404));
  app.onError((err, c) => { console.error(err); return c.json({ error: err.message || "internal error" }, 500); });
  return app;
}
