import { describe, it, expect } from "vitest";
import { testApp, register, ONE_PIECE, CH_1190 } from "./helpers.js";
import { _resetCommentCooldowns } from "../src/routes/user.js";

const ref = { title: "One Piece", cover: "https://temp.compsci88.com/cover/normal/x.webp" };
const prog = (page: number, chapterId = CH_1190, label = "Chapter 1190") => ({ sourceId: "weebcentral", mangaId: ONE_PIECE, mangaTitle: "One Piece", cover: null, chapterId, chapterLabel: label, page, pageCount: 17 });

describe("bookmarks", () => {
  it("requires auth", async () => {
    const t = testApp();
    expect((await t.req("GET", "/api/bookmarks")).status).toBe(401);
  });
  it("add / check / list / remove", async () => {
    const t = testApp(); await register(t);
    expect((await t.req("GET", `/api/bookmarks/weebcentral/${ONE_PIECE}`)).json.bookmarked).toBe(false);
    expect((await t.req("PUT", `/api/bookmarks/weebcentral/${ONE_PIECE}`, ref)).json.bookmarked).toBe(true);
    await t.req("PUT", `/api/bookmarks/weebcentral/${ONE_PIECE}`, ref); // idempotent
    const list = await t.req("GET", "/api/bookmarks");
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({ mangaId: ONE_PIECE, title: "One Piece" });
    expect((await t.req("DELETE", `/api/bookmarks/weebcentral/${ONE_PIECE}`)).json.bookmarked).toBe(false);
    expect((await t.req("GET", "/api/bookmarks")).json.items).toHaveLength(0);
  });
  it("is per-user", async () => {
    const t = testApp(); await register(t, 1);
    await t.req("PUT", `/api/bookmarks/weebcentral/${ONE_PIECE}`, ref);
    await t.req("POST", "/api/auth/logout"); await register(t, 2);
    expect((await t.req("GET", "/api/bookmarks")).json.items).toHaveLength(0);
  });
});

describe("progress + history", () => {
  it("upserts progress, records history, marks completed at last page", async () => {
    const t = testApp(); await register(t);
    let r = await t.req("PUT", "/api/progress", prog(3));
    expect(r.json).toEqual({ ok: true, completed: false });
    r = await t.req("PUT", "/api/progress", prog(16));
    expect(r.json.completed).toBe(true);
    const p = await t.req("GET", "/api/progress");
    expect(p.json.items).toHaveLength(1);
    expect(p.json.items[0]).toMatchObject({ chapterId: CH_1190, page: 16, pageCount: 17 });
    const h = await t.req("GET", "/api/history");
    expect(h.json.items).toHaveLength(1); // same chapter twice -> one history row
    expect(h.json.items[0].completed).toBe(1);
    const per = await t.req("GET", `/api/progress/weebcentral/${ONE_PIECE}`);
    expect(per.json.progress.page).toBe(16);
    expect(per.json.read).toEqual([{ chapterId: CH_1190, completed: 1 }]);
  });
  it("continue reading = one row per series, newest first; history newest first; home exposes it", async () => {
    const t = testApp(); await register(t);
    await t.req("PUT", "/api/progress", prog(2, "CHAPTER_A", "Chapter 1"));
    await new Promise((r) => setTimeout(r, 5));
    await t.req("PUT", "/api/progress", { ...prog(1, "CHAPTER_B", "Chapter 1"), mangaId: "OTHER", mangaTitle: "Other" });
    const p = await t.req("GET", "/api/progress");
    expect(p.json.items.map((i: any) => i.mangaId)).toEqual(["OTHER", ONE_PIECE]);
    const h = await t.req("GET", "/api/history");
    expect(h.json.items.map((i: any) => i.chapterId)).toEqual(["CHAPTER_B", "CHAPTER_A"]);
    const home = await t.req("GET", "/api/home");
    expect(home.json.continueReading).toHaveLength(2);
    await t.req("POST", "/api/progress/mark-read", { sourceId: "weebcentral", mangaId: ONE_PIECE, mangaTitle: "One Piece", chapterId: "CHAPTER_A", chapterLabel: "Chapter 1" });
    expect((await t.req("GET", `/api/progress/weebcentral/${ONE_PIECE}`)).json.read).toEqual([{ chapterId: "CHAPTER_A", completed: 1 }]);
    await t.req("DELETE", `/api/history/${h.json.items[0].id}`);
    expect((await t.req("GET", "/api/history")).json.items).toHaveLength(1);
    await t.req("DELETE", "/api/history");
    expect((await t.req("GET", "/api/history")).json.items).toHaveLength(0);
    expect((await t.req("GET", "/api/progress")).json.items).toHaveLength(0);
  });
  it("validates body", async () => {
    const t = testApp(); await register(t);
    expect((await t.req("PUT", "/api/progress", { nope: 1 })).status).toBe(400);
  });
});

describe("lists", () => {
  it("create, add items, public vs private visibility, edit, delete", async () => {
    const t = testApp(); await register(t, 1);
    const created = await t.req("POST", "/api/lists", { name: "Favourites" });
    expect(created.status).toBe(201);
    const id = created.json.id;
    expect((await t.req("PUT", `/api/lists/${id}/items/weebcentral/${ONE_PIECE}`, ref)).json.ok).toBe(true);
    expect((await t.req("GET", "/api/lists")).json.items[0]).toMatchObject({ name: "Favourites", count: 1, isPublic: false });
    expect((await t.req("GET", `/api/lists/containing/weebcentral/${ONE_PIECE}`)).json.listIds).toEqual([id]);
    // private: other user / anon cannot see
    const mineCookie = t.jar.get("sid")!;
    t.jar.clear();
    expect((await t.req("GET", `/api/lists/${id}`)).status).toBe(404);
    t.jar.set("sid", mineCookie);
    // make public
    const patched = await t.req("PATCH", `/api/lists/${id}`, { isPublic: true, description: "hi" });
    expect(patched.json).toMatchObject({ isPublic: true, description: "hi" });
    t.jar.clear();
    const pub = await t.req("GET", `/api/lists/${id}`);
    expect(pub.status).toBe(200);
    expect(pub.json.items).toHaveLength(1);
    expect(pub.json.isOwner).toBe(false);
    expect(pub.json.owner).toBe("user1");
    // other user cannot edit
    await register(t, 2);
    expect((await t.req("PATCH", `/api/lists/${id}`, { name: "hax" })).status).toBe(404);
    expect((await t.req("DELETE", `/api/lists/${id}`)).json.ok).toBe(true); // no-op for non-owner
    t.jar.clear(); t.jar.set("sid", mineCookie);
    expect((await t.req("DELETE", `/api/lists/${id}/items/weebcentral/${ONE_PIECE}`)).json.ok).toBe(true);
    expect((await t.req("GET", `/api/lists/${id}`)).json.items).toHaveLength(0);
    await t.req("DELETE", `/api/lists/${id}`);
    expect((await t.req("GET", `/api/lists/${id}`)).status).toBe(404);
  });
});

describe("comments", () => {
  it("post / list / delete own only / rate limit / length", async () => {
    _resetCommentCooldowns();
    const t = testApp(); await register(t, 1);
    const path = `/api/comments/manga/weebcentral/${ONE_PIECE}`;
    expect((await t.req("POST", path, { body: "" })).status).toBe(400);
    expect((await t.req("POST", path, { body: "x".repeat(2001) })).status).toBe(400);
    const c1 = await t.req("POST", path, { body: "Great chapter" });
    expect(c1.status).toBe(201);
    expect(c1.json.username).toBe("user1");
    expect((await t.req("POST", path, { body: "again" })).status).toBe(429);
    const list = await t.req("GET", path);
    expect(list.json.items).toHaveLength(1);
    expect(list.json.items[0]).toMatchObject({ body: "Great chapter", username: "user1" });
    // anon can read, cannot post
    const mine = t.jar.get("sid")!; t.jar.clear();
    expect((await t.req("GET", path)).json.items).toHaveLength(1);
    expect((await t.req("POST", path, { body: "anon" })).status).toBe(401);
    // other user cannot delete
    await register(t, 2);
    expect((await t.req("DELETE", `/api/comments/${c1.json.id}`)).status).toBe(404);
    t.jar.clear(); t.jar.set("sid", mine);
    expect((await t.req("DELETE", `/api/comments/${c1.json.id}`)).json.ok).toBe(true);
    expect((await t.req("GET", path)).json.items).toHaveLength(0);
    expect((await t.req("GET", `/api/comments/weird/weebcentral/x`)).status).toBe(400);
  });
});
