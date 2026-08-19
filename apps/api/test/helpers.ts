import { createDb } from "../src/db/client.js";
import { createApp } from "../src/app.js";

export function testApp() {
  const db = createDb(":memory:");
  const app = createApp(db);
  const jar = new Map<string, string>();
  async function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (jar.size) h["cookie"] = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [kv, ...attrs] = sc.split(";");
      const [k, v] = kv.split("=");
      if (attrs.some((a) => /max-age=0/i.test(a)) || v === "") jar.delete(k.trim());
      else jar.set(k.trim(), v);
    }
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: res.status, json, text };
  }
  return { db, app, req, jar };
}

export async function register(t: ReturnType<typeof testApp>, n = 1) {
  return t.req("POST", "/api/auth/register", { email: `u${n}@x.test`, username: `user${n}`, password: "password123" });
}
