import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { requireAuth, type Env } from "../auth/middleware.js";
import { bookmarks, comments, history, listItems, lists, readingProgress, users } from "../db/schema.js";

const mangaRef = z.object({ title: z.string().min(1).max(300), cover: z.string().url().max(1000).nullable().optional() });

async function body<T extends z.ZodTypeAny>(c: any, schema: T): Promise<z.infer<T> | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => ({})));
  return parsed.success ? parsed.data : null;
}

/* ---------------- bookmarks ---------------- */
export const bookmarkRoutes = new Hono<Env>().use("*", requireAuth);

bookmarkRoutes.get("/", (c) => {
  const rows = c.get("db").select().from(bookmarks).where(eq(bookmarks.userId, c.get("user")!.id)).orderBy(desc(bookmarks.createdAt)).all();
  return c.json({ items: rows });
});
bookmarkRoutes.get("/:source/:id", (c) => {
  const row = c.get("db").select().from(bookmarks).where(and(eq(bookmarks.userId, c.get("user")!.id), eq(bookmarks.sourceId, c.req.param("source")), eq(bookmarks.mangaId, c.req.param("id")))).get();
  return c.json({ bookmarked: !!row });
});
bookmarkRoutes.put("/:source/:id", async (c) => {
  const b = await body(c, mangaRef);
  if (!b) return c.json({ error: "title required" }, 400);
  c.get("db").insert(bookmarks).values({ userId: c.get("user")!.id, sourceId: c.req.param("source"), mangaId: c.req.param("id"), title: b.title, cover: b.cover ?? null, createdAt: Date.now() })
    .onConflictDoNothing().run();
  return c.json({ bookmarked: true });
});
bookmarkRoutes.delete("/:source/:id", (c) => {
  c.get("db").delete(bookmarks).where(and(eq(bookmarks.userId, c.get("user")!.id), eq(bookmarks.sourceId, c.req.param("source")), eq(bookmarks.mangaId, c.req.param("id")))).run();
  return c.json({ bookmarked: false });
});

/* ---------------- progress + history ---------------- */
export const progressRoutes = new Hono<Env>().use("*", requireAuth);

const progressSchema = z.object({
  sourceId: z.string().min(1), mangaId: z.string().min(1), mangaTitle: z.string().min(1).max(300), cover: z.string().nullable().optional(),
  chapterId: z.string().min(1), chapterLabel: z.string().max(200), page: z.number().int().min(0), pageCount: z.number().int().min(0),
});

progressRoutes.get("/", (c) => {
  const rows = c.get("db").select().from(readingProgress).where(eq(readingProgress.userId, c.get("user")!.id)).orderBy(desc(readingProgress.updatedAt)).limit(100).all();
  return c.json({ items: rows });
});
progressRoutes.get("/:source/:mangaId", (c) => {
  const row = c.get("db").select().from(readingProgress).where(and(eq(readingProgress.userId, c.get("user")!.id), eq(readingProgress.sourceId, c.req.param("source")), eq(readingProgress.mangaId, c.req.param("mangaId")))).get();
  const read = c.get("db").select({ chapterId: history.chapterId, completed: history.completed }).from(history)
    .where(and(eq(history.userId, c.get("user")!.id), eq(history.sourceId, c.req.param("source")), eq(history.mangaId, c.req.param("mangaId")))).all();
  return c.json({ progress: row ?? null, read });
});
progressRoutes.put("/", async (c) => {
  const p = await body(c, progressSchema);
  if (!p) return c.json({ error: "invalid progress" }, 400);
  const db = c.get("db"); const userId = c.get("user")!.id; const now = Date.now();
  const completed = p.pageCount > 0 && p.page >= p.pageCount - 1 ? 1 : 0;
  db.insert(readingProgress).values({ userId, ...p, cover: p.cover ?? null, updatedAt: now })
    .onConflictDoUpdate({ target: [readingProgress.userId, readingProgress.sourceId, readingProgress.mangaId], set: { chapterId: p.chapterId, chapterLabel: p.chapterLabel, page: p.page, pageCount: p.pageCount, mangaTitle: p.mangaTitle, cover: p.cover ?? null, updatedAt: now } }).run();
  db.insert(history).values({ id: randomUUID(), userId, sourceId: p.sourceId, mangaId: p.mangaId, mangaTitle: p.mangaTitle, cover: p.cover ?? null, chapterId: p.chapterId, chapterLabel: p.chapterLabel, readAt: now, completed })
    .onConflictDoUpdate({ target: [history.userId, history.sourceId, history.chapterId], set: { readAt: now, completed: sql`max(${history.completed}, ${completed})` } }).run();
  return c.json({ ok: true, completed: !!completed });
});
/** Mark a chapter read without opening it (e.g. when opening the *next* chapter, the previous one counts as read). */
progressRoutes.post("/mark-read", async (c) => {
  const p = await body(c, progressSchema.pick({ sourceId: true, mangaId: true, mangaTitle: true, cover: true, chapterId: true, chapterLabel: true }));
  if (!p) return c.json({ error: "invalid" }, 400);
  c.get("db").insert(history).values({ id: randomUUID(), userId: c.get("user")!.id, ...p, cover: p.cover ?? null, readAt: Date.now(), completed: 1 })
    .onConflictDoUpdate({ target: [history.userId, history.sourceId, history.chapterId], set: { completed: 1 } }).run();
  return c.json({ ok: true });
});

export const historyRoutes = new Hono<Env>().use("*", requireAuth);
historyRoutes.get("/", (c) => {
  const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1); const size = 50;
  const rows = c.get("db").select().from(history).where(eq(history.userId, c.get("user")!.id)).orderBy(desc(history.readAt)).limit(size + 1).offset((page - 1) * size).all();
  return c.json({ items: rows.slice(0, size), page, hasMore: rows.length > size });
});
historyRoutes.delete("/:id", (c) => {
  c.get("db").delete(history).where(and(eq(history.id, c.req.param("id")), eq(history.userId, c.get("user")!.id))).run();
  return c.json({ ok: true });
});
historyRoutes.delete("/", (c) => {
  c.get("db").delete(history).where(eq(history.userId, c.get("user")!.id)).run();
  c.get("db").delete(readingProgress).where(eq(readingProgress.userId, c.get("user")!.id)).run();
  return c.json({ ok: true });
});

/* ---------------- lists ---------------- */
export const listRoutes = new Hono<Env>();
const listSchema = z.object({ name: z.string().min(1).max(100), description: z.string().max(1000).optional().default(""), isPublic: z.boolean().optional().default(false) });

function listWithItems(db: any, id: string) {
  const l = db.select().from(lists).where(eq(lists.id, id)).get();
  if (!l) return null;
  const owner = db.select({ username: users.username }).from(users).where(eq(users.id, l.userId)).get();
  const items = db.select().from(listItems).where(eq(listItems.listId, id)).orderBy(desc(listItems.addedAt)).all();
  return { ...l, isPublic: !!l.isPublic, owner: owner?.username ?? "?", items };
}

listRoutes.get("/", requireAuth, (c) => {
  const db = c.get("db");
  const mine = db.select().from(lists).where(eq(lists.userId, c.get("user")!.id)).orderBy(desc(lists.updatedAt)).all();
  const counts = Object.fromEntries(db.select({ listId: listItems.listId, n: sql<number>`count(*)` }).from(listItems)
    .where(mine.length ? inArray(listItems.listId, mine.map((l) => l.id)) : sql`0`).groupBy(listItems.listId).all().map((r) => [r.listId, r.n]));
  return c.json({ items: mine.map((l) => ({ ...l, isPublic: !!l.isPublic, count: counts[l.id] ?? 0 })) });
});
listRoutes.get("/containing/:source/:mangaId", requireAuth, (c) => {
  const rows = c.get("db").select({ listId: listItems.listId }).from(listItems).innerJoin(lists, eq(lists.id, listItems.listId))
    .where(and(eq(lists.userId, c.get("user")!.id), eq(listItems.sourceId, c.req.param("source")), eq(listItems.mangaId, c.req.param("mangaId")))).all();
  return c.json({ listIds: rows.map((r) => r.listId) });
});
listRoutes.post("/", requireAuth, async (c) => {
  const b = await body(c, listSchema);
  if (!b) return c.json({ error: "name required" }, 400);
  const id = randomUUID(); const now = Date.now();
  c.get("db").insert(lists).values({ id, userId: c.get("user")!.id, name: b.name, description: b.description, isPublic: b.isPublic ? 1 : 0, createdAt: now, updatedAt: now }).run();
  return c.json(listWithItems(c.get("db"), id), 201);
});
listRoutes.get("/:id", (c) => {
  const l = listWithItems(c.get("db"), c.req.param("id"));
  if (!l) return c.json({ error: "not found" }, 404);
  const user = c.get("user");
  if (!l.isPublic && l.userId !== user?.id) return c.json({ error: "not found" }, 404);
  return c.json({ ...l, isOwner: l.userId === user?.id });
});
listRoutes.patch("/:id", requireAuth, async (c) => {
  const b = await body(c, listSchema.partial());
  if (!b) return c.json({ error: "invalid" }, 400);
  const db = c.get("db");
  const l = db.select().from(lists).where(and(eq(lists.id, c.req.param("id")), eq(lists.userId, c.get("user")!.id))).get();
  if (!l) return c.json({ error: "not found" }, 404);
  db.update(lists).set({ ...(b.name !== undefined && { name: b.name }), ...(b.description !== undefined && { description: b.description }), ...(b.isPublic !== undefined && { isPublic: b.isPublic ? 1 : 0 }), updatedAt: Date.now() }).where(eq(lists.id, l.id)).run();
  return c.json(listWithItems(db, l.id));
});
listRoutes.delete("/:id", requireAuth, (c) => {
  c.get("db").delete(lists).where(and(eq(lists.id, c.req.param("id")), eq(lists.userId, c.get("user")!.id))).run();
  return c.json({ ok: true });
});
listRoutes.put("/:id/items/:source/:mangaId", requireAuth, async (c) => {
  const b = await body(c, mangaRef);
  if (!b) return c.json({ error: "title required" }, 400);
  const db = c.get("db");
  const l = db.select().from(lists).where(and(eq(lists.id, c.req.param("id")), eq(lists.userId, c.get("user")!.id))).get();
  if (!l) return c.json({ error: "not found" }, 404);
  db.insert(listItems).values({ listId: l.id, sourceId: c.req.param("source"), mangaId: c.req.param("mangaId"), title: b.title, cover: b.cover ?? null, addedAt: Date.now() }).onConflictDoNothing().run();
  db.update(lists).set({ updatedAt: Date.now() }).where(eq(lists.id, l.id)).run();
  return c.json({ ok: true });
});
listRoutes.delete("/:id/items/:source/:mangaId", requireAuth, (c) => {
  const db = c.get("db");
  const l = db.select().from(lists).where(and(eq(lists.id, c.req.param("id")), eq(lists.userId, c.get("user")!.id))).get();
  if (!l) return c.json({ error: "not found" }, 404);
  db.delete(listItems).where(and(eq(listItems.listId, l.id), eq(listItems.sourceId, c.req.param("source")), eq(listItems.mangaId, c.req.param("mangaId")))).run();
  return c.json({ ok: true });
});

/* ---------------- comments ---------------- */
export const commentRoutes = new Hono<Env>();
const commentSchema = z.object({ body: z.string().trim().min(1).max(2000) });
const lastPost = new Map<string, number>();
const COMMENT_COOLDOWN_MS = 10_000;

commentRoutes.get("/:type/:source/:id", (c) => {
  const type = c.req.param("type");
  if (type !== "manga" && type !== "chapter") return c.json({ error: "bad type" }, 400);
  const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1); const size = 30;
  const rows = c.get("db").select({ id: comments.id, body: comments.body, createdAt: comments.createdAt, userId: comments.userId, username: users.username })
    .from(comments).innerJoin(users, eq(users.id, comments.userId))
    .where(and(eq(comments.targetType, type), eq(comments.sourceId, c.req.param("source")), eq(comments.targetId, c.req.param("id"))))
    .orderBy(desc(comments.createdAt)).limit(size + 1).offset((page - 1) * size).all();
  return c.json({ items: rows.slice(0, size), page, hasMore: rows.length > size });
});
commentRoutes.post("/:type/:source/:id", requireAuth, async (c) => {
  const type = c.req.param("type");
  if (type !== "manga" && type !== "chapter") return c.json({ error: "bad type" }, 400);
  const b = await body(c, commentSchema);
  if (!b) return c.json({ error: "comment must be 1-2000 characters" }, 400);
  const user = c.get("user")!;
  const last = lastPost.get(user.id) ?? 0;
  if (Date.now() - last < COMMENT_COOLDOWN_MS) return c.json({ error: "slow down: one comment every 10 seconds" }, 429);
  lastPost.set(user.id, Date.now());
  const row = { id: randomUUID(), userId: user.id, targetType: type, sourceId: c.req.param("source"), targetId: c.req.param("id"), body: b.body, createdAt: Date.now() };
  c.get("db").insert(comments).values(row).run();
  return c.json({ ...row, username: user.username }, 201);
});
commentRoutes.delete("/:commentId", requireAuth, (c) => {
  const res = c.get("db").delete(comments).where(and(eq(comments.id, c.req.param("commentId")), eq(comments.userId, c.get("user")!.id))).run();
  return res.changes ? c.json({ ok: true }) : c.json({ error: "not found" }, 404);
});

/** test hook */
export function _resetCommentCooldowns() { lastPost.clear(); }
