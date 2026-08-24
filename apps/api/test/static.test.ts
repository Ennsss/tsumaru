import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";

const webRoot = mkdtempSync(join(tmpdir(), "tsumaru-web-"));
mkdirSync(join(webRoot, "assets"));
writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>Tsumaru production</title>");
writeFileSync(join(webRoot, "assets", "app.js"), "console.log('tsumaru')");
const app = createApp(createDb(":memory:"), { webRoot });

afterAll(() => rmSync(webRoot, { recursive: true, force: true }));

describe("production static serving", () => {
  it("serves compiled assets with immutable caching", async () => {
    const res = await app.request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("tsumaru");
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("falls back to the SPA for browser routes", async () => {
    const res = await app.request("/manga/weebcentral/example", { headers: { accept: "text/html" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Tsumaru production");
  });

  it("keeps missing API and asset responses as 404s", async () => {
    expect((await app.request("/api/does-not-exist")).status).toBe(404);
    expect((await app.request("/api")).status).toBe(404);
    const missingAsset = await app.request("/assets/does-not-exist.js");
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.headers.get("cache-control") ?? "").not.toContain("immutable");
  });
});
