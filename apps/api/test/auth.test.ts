import { describe, it, expect } from "vitest";
import { testApp, register } from "./helpers.js";
import { createApp } from "../src/app.js";

describe("auth", () => {
  it("registers, sets a session cookie, and /me returns the user", async () => {
    const t = testApp();
    const r = await register(t);
    expect(r.status).toBe(201);
    expect(t.jar.has("sid")).toBe(true);
    const me = await t.req("GET", "/api/auth/me");
    expect(me.json.user.username).toBe("user1");
  });

  it("rejects duplicate email/username and bad input", async () => {
    const t = testApp();
    await register(t);
    expect((await t.req("POST", "/api/auth/register", { email: "u1@x.test", username: "other", password: "password123" })).status).toBe(409);
    expect((await t.req("POST", "/api/auth/register", { email: "new@x.test", username: "user1", password: "password123" })).status).toBe(409);
    expect((await t.req("POST", "/api/auth/register", { email: "bad", username: "ok_name", password: "short" })).status).toBe(400);
  });

  it("login / logout round-trip; wrong password rejected", async () => {
    const t = testApp();
    await register(t);
    await t.req("POST", "/api/auth/logout");
    expect((await t.req("GET", "/api/auth/me")).json.user).toBeNull();
    expect((await t.req("POST", "/api/auth/login", { email: "U1@x.test", password: "nope" })).status).toBe(401);
    expect((await t.req("POST", "/api/auth/login", { email: "U1@x.test", password: "password123" })).status).toBe(200);
    expect((await t.req("GET", "/api/auth/me")).json.user.email).toBe("u1@x.test");
  });

  it("session survives a new app instance on the same db (server restart)", async () => {
    const t = testApp();
    await register(t);
    const app2 = createApp(t.db);
    const res = await app2.request("/api/auth/me", { headers: { cookie: `sid=${t.jar.get("sid")}` } });
    expect((await res.json()).user.username).toBe("user1");
  });
});
