import { describe, expect, it } from "vitest";
import { testApp } from "./helpers.js";

const credentials = { email: "secure@x.test", username: "secure_user", password: "password123" };

describe("application security", () => {
  it("sets browser security headers and a source-aware CSP", async () => {
    const response = await testApp().req("GET", "/api/health");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("permissions-policy")).toContain("camera=()");
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self' data: blob: https:");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("rejects cross-site mutations and permits a same-origin write", async () => {
    const t = testApp();
    const blocked = await t.req("POST", "/api/auth/register", credentials, { origin: "https://evil.example" });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error).toBe("origin not allowed");

    const fetchMetadataBlocked = await t.req("POST", "/api/auth/register", credentials, { "sec-fetch-site": "cross-site" });
    expect(fetchMetadataBlocked.status).toBe(403);

    const allowed = await t.req("POST", "/api/auth/register", credentials, { origin: "http://localhost" });
    expect(allowed.status).toBe(201);
  });

  it("rate-limits repeated login attempts per client address", async () => {
    const t = testApp({ authRateLimits: { login: { limit: 2, windowMs: 60_000 } } });
    const body = { email: "missing@x.test", password: "wrong-password" };
    expect((await t.req("POST", "/api/auth/login", body)).status).toBe(401);
    expect((await t.req("POST", "/api/auth/login", body)).status).toBe(401);
    const limited = await t.req("POST", "/api/auth/login", body);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();

    const otherClient = await t.req("POST", "/api/auth/login", body, { "cf-connecting-ip": "203.0.113.10" });
    expect(otherClient.status).toBe(401);
  });
});
