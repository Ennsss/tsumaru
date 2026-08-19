/**
 * Live source health check: `npm run check:sources`.
 * Hits each adapter's endpoints against the real sites and prints OK/FAIL per endpoint.
 * Exit code 1 if any primary-source endpoint fails. This is the "scraper broke" alarm.
 */
import { SourceRegistry } from "./registry.js";

const reg = new SourceRegistry(null);
let failures = 0;

async function check(label: string, fn: () => Promise<string>) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    console.log(`OK   ${label.padEnd(34)} ${String(Date.now() - t0).padStart(5)}ms  ${detail}`);
  } catch (e: any) {
    failures++;
    console.log(`FAIL ${label.padEnd(34)} ${String(Date.now() - t0).padStart(5)}ms  ${e?.message ?? e}`);
  }
}

for (const s of reg.sources) {
  console.log(`\n== ${s.name} (${s.id})`);
  const need = (n: number, what: string) => { if (n < 1) throw new Error(`no ${what}`); return n; };
  let firstId = "";
  await check(`${s.id} trending`, async () => { const r = await s.trending(); firstId = r.items[0]?.id ?? ""; return `${need(r.items.length, "items")} items, first="${r.items[0]?.title}"`; });
  await check(`${s.id} popular`, async () => `${need((await s.popular()).items.length, "items")} items`);
  await check(`${s.id} mostFollowed`, async () => `${need((await s.mostFollowed()).items.length, "items")} items`);
  await check(`${s.id} recentlyUpdated`, async () => { const r = await s.recentlyUpdated(); return `${need(r.items.length, "items")} items, latest="${r.items[0]?.title}" ${r.items[0]?.latestChapter ?? ""}`; });
  await check(`${s.id} recentlyAdded`, async () => `${need((await s.recentlyAdded()).items.length, "items")} items`);
  let searchId = "";
  await check(`${s.id} search "one piece"`, async () => { const r = await s.search({ q: "one piece" }); searchId = r.items[0]?.id ?? ""; return `${need(r.items.length, "items")} items, first="${r.items[0]?.title}"`; });
  await check(`${s.id} quickSearch`, async () => `${need((await s.quickSearch("naruto")).length, "items")} items`);
  const id = searchId || firstId;
  let chapterId = "";
  await check(`${s.id} manga`, async () => { const m = await s.manga(id); if (!m.title) throw new Error("no title"); return `"${m.title}" tags=${m.tags.length} desc=${m.description.length}ch`; });
  await check(`${s.id} chapters`, async () => {
    // fall back to the trending title when the searched one has no readable chapters (e.g. licensed titles on MangaDex)
    let c = await s.chapters(id); let used = id;
    if (!c.length && firstId && firstId !== id) { c = await s.chapters(firstId); used = firstId; }
    chapterId = c[Math.min(c.length - 1, 5)]?.id ?? "";
    return `${need(c.length, "chapters")} chapters for ${used}, latest="${c[0]?.label}"`;
  });
  await check(`${s.id} pages`, async () => { const p = await s.pages(chapterId); return `${need(p.pages.length, "pages")} pages, manga="${p.mangaTitle}" ${p.label}`; });
  await check(`${s.id} page image fetch`, async () => {
    const p = await s.pages(chapterId);
    const res = await fetch(p.pages[0], { headers: { "user-agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`image ${res.status}`);
    const buf = await res.arrayBuffer();
    return `${res.status} ${res.headers.get("content-type")} ${buf.byteLength} bytes`;
  });
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
