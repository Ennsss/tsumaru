import { Hono } from "hono";
import { logger } from "hono/logger";
import type { Db } from "./db/client.js";
import { attachUser, type Env } from "./auth/middleware.js";
import { authRoutes } from "./routes/auth.js";
import { contentRoutes } from "./routes/content.js";
import { bookmarkRoutes, commentRoutes, historyRoutes, listRoutes, progressRoutes } from "./routes/user.js";
import { SourceRegistry } from "./sources/registry.js";
import { SourceError } from "./sources/types.js";

export interface AppOptions { log?: boolean; registry?: SourceRegistry }

export function createApp(db: Db, opts: AppOptions = {}) {
  const registry = opts.registry ?? new SourceRegistry(db);
  const app = new Hono<Env>();
  if (opts.log) app.use(logger());
  app.use("*", async (c, next) => { c.set("db", db); await next(); });
  app.use("*", attachUser);
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/auth", authRoutes);
  app.route("/api", contentRoutes(registry));
  app.route("/api/bookmarks", bookmarkRoutes);
  app.route("/api/progress", progressRoutes);
  app.route("/api/history", historyRoutes);
  app.route("/api/lists", listRoutes);
  app.route("/api/comments", commentRoutes);
  app.notFound((c) => c.json({ error: "not found" }, 404));
  app.onError((err, c) => {
    if (err instanceof SourceError) return c.json({ error: err.message, source: err.sourceId }, err.status as 404 | 502);
    console.error(err);
    return c.json({ error: err.message || "internal error" }, 500);
  });
  return app;
}
