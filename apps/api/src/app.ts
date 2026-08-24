import { Hono } from "hono";
import { logger } from "hono/logger";
import { serveStatic } from "@hono/node-server/serve-static";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "./db/client.js";
import { attachUser, type Env } from "./auth/middleware.js";
import { authRoutes } from "./routes/auth.js";
import { contentRoutes } from "./routes/content.js";
import { bookmarkRoutes, commentRoutes, historyRoutes, listRoutes, progressRoutes } from "./routes/user.js";
import { SourceRegistry } from "./sources/registry.js";
import { SourceError } from "./sources/types.js";
import { appSecurityHeaders, mutationOriginGuard, rateLimit, type RateLimitOptions } from "./security.js";

const here = dirname(fileURLToPath(import.meta.url));
const isApiPath = (path: string) => path === "/api" || path.startsWith("/api/");

export interface AppOptions {
  log?: boolean;
  registry?: SourceRegistry;
  /** Override the compiled SPA directory. Set false to disable static serving. */
  webRoot?: string | false;
  authRateLimits?: {
    login?: RateLimitOptions;
    register?: RateLimitOptions;
  };
}

export function createApp(db: Db, opts: AppOptions = {}) {
  const registry = opts.registry ?? new SourceRegistry(db);
  const app = new Hono<Env>();
  const webRoot = opts.webRoot === false
    ? undefined
    : opts.webRoot ?? (process.env.NODE_ENV === "production" ? resolve(here, "../../web/dist") : undefined);

  if (opts.log) app.use(logger());
  app.use("*", appSecurityHeaders());

  // Serve immutable frontend assets before auth/database middleware. Browser
  // routes that do not map to a file fall through to the SPA fallback below.
  if (webRoot) {
    const staticFiles = serveStatic({ root: webRoot });
    app.use("*", async (c, next) => {
      if (isApiPath(c.req.path) || !["GET", "HEAD"].includes(c.req.method)) return next();
      const response = await staticFiles(c, next);
      if (response?.ok) {
        response.headers.set(
          "Cache-Control",
          c.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        );
      }
      return response;
    });
  }

  app.use("/api/*", mutationOriginGuard());
  app.use("/api/auth/login", rateLimit(opts.authRateLimits?.login ?? { limit: 10, windowMs: 10 * 60_000 }));
  app.use("/api/auth/register", rateLimit(opts.authRateLimits?.register ?? { limit: 5, windowMs: 60 * 60_000 }));
  app.use("/api/*", async (c, next) => { c.set("db", db); await next(); });
  app.use("/api/*", attachUser);
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/auth", authRoutes);
  app.route("/api", contentRoutes(registry));
  app.route("/api/bookmarks", bookmarkRoutes);
  app.route("/api/progress", progressRoutes);
  app.route("/api/history", historyRoutes);
  app.route("/api/lists", listRoutes);
  app.route("/api/comments", commentRoutes);

  if (webRoot) {
    const spaIndex = serveStatic({ path: resolve(webRoot, "index.html") });
    app.get("*", async (c, next) => {
      if (isApiPath(c.req.path) || extname(c.req.path)) return next();
      const accept = c.req.header("accept");
      if (accept && !accept.includes("text/html") && !accept.includes("*/*")) return next();
      return spaIndex(c, next);
    });
  }

  app.notFound((c) => c.json({ error: "not found" }, 404));
  app.onError((err, c) => {
    if (err instanceof SourceError) return c.json({ error: err.message, source: err.sourceId }, err.status as 404 | 502);
    console.error(err);
    return c.json({ error: err.message || "internal error" }, 500);
  });
  return app;
}
