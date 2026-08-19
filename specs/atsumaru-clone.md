# SPEC: Tsumaru — full-stack Atsumaru (atsu.moe) clone

STATUS: implemented
BUCKET: heavy (auth + persistent user data + third-party scraping)
DATE: 2026-08-20

## 0. Decisions already made (interview)

| Topic | Decision |
|---|---|
| Content source | **WeebCentral** via reverse-engineered HTMX endpoints (primary); **MangaDex** official API as second adapter (metadata/covers/non-EN). Pluggable `Source` adapter interface so more sites can be added. |
| DB | **SQLite now** (better-sqlite3) through **Drizzle ORM**; schema kept Postgres-compatible; `docker-compose.yml` for Postgres shipped but not verified (Docker not installed here). |
| Auth | Email + password, argon2id hashes, httpOnly cookie sessions (30 days, sliding). No email verify / reset in v1. |
| v1 features | Home, browse/search, manga detail, chapter reader, bookmarks, history + reading progress ("Continue Reading"), comments (manga + chapter), custom lists (public/private), theme switcher (slate/midnight/dusk/graphite/plum/ash/jade). |
| Look | Close visual clone of atsu.moe's structure/palette; own name **Tsumaru**, own logo — no copied assets. |
| Verification | Vitest API integration tests + one Playwright smoke flow. |

### Verified WeebCentral endpoints (2026-08-20, plain fetch + browser UA, no Cloudflare)

| Need | Endpoint |
|---|---|
| Hot/trending | `GET /hot-series?sort=weekly_views\|monthly_views\|total_views` |
| Latest / recently added | `GET /latest-updates/{page}`, `GET /recently-added/{page}` |
| Browse/search | `GET /search/data?limit=32&offset=0&text=&sort=Popularity&order=Descending&official=Any&display_mode=Full+Display` (+ genre/status params) |
| Quick search | `POST /search/simple?location=main` form `text=` |
| Series | `GET /series/{id}/{slug}` |
| Chapters | `GET /series/{id}/full-chapter-list` (One Piece → 1190) |
| Pages | `GET /chapters/{id}/images?is_prev=False&current_page=1&reading_style=long_strip` + `HX-Request: true` → `<img src>` on `scans-hot.planeptune.us` (200 with or without Referer) |

### Decisions from the grill round (2026-08-20)

| Topic | Decision |
|---|---|
| Catalogue | On-demand fetch from WeebCentral through a cache (no background crawl). Home/browse/search are WeebCentral's endpoints; their outage → error state. |
| Identity | Manga keyed by `(sourceId, mangaId)`; no cross-source merging. Bookmarks/history/lists/comments all reference that pair. |
| Images | Browser loads pages straight from the source CDN; `/api/img?u=` proxy exists behind `IMAGE_PROXY=1` fallback flag. |
| "Top Rated" | Dropped. Tab is **Most Followed** (`sort=Subscribers`). Browse tabs: trending, popular, most-followed, recently-updated, recently-added. |
| Progress | `reading_progress(user, source, manga, chapter, page, updatedAt)` upserted on page change. Chapter is *read* at its last page or when the next chapter opens. **Continue Reading** = per-series latest progress, newest first, deep-linking to chapter+page. **History** = every chapter opened, newest first. |
| Accounts | Register with email + unique username (3–24 chars, `[a-z0-9_]`) + password (≥8). Username shown on comments/lists. |
| Reader | Long-strip + paged modes; ←/→/space nav; preload next 3 pages; auto-advance prompt at last page; fit-width/fit-height/original zoom persisted in localStorage. |
| Comments | Flat list newest-first; post + delete own; 1 post / 10 s per user; ≤2000 chars; no edit/report/admin. |
| Dev UX | `npm run dev` starts API (3001) + web (5173, proxies `/api`) via `concurrently`. |

## 1. Done-condition

All true on a fresh clone with `npm install && npm run dev`:

1. `http://localhost:5173/` shows Home with rows **Trending**, **Popular**, **Recently Updated**, **Recently Added**, each filled with real WeebCentral series cards (cover, title, latest chapter). Logged-in users with progress also see **Continue Reading**.
2. `/browse/trending|popular|most-followed|recently-updated|recently-added` paginated grids; `/search?q=one piece` returns WeebCentral results; filters: genre, status, sort.
3. `/manga/:sourceId/:mangaId` shows cover, title, alt titles, author, status, tags, description, bookmark button, full chapter list (One Piece → ≥1000 chapters), comments.
4. `/read/:sourceId/:chapterId` renders all page images of the chapter (proxied through our API), long-strip and paged modes, prev/next chapter, progress saved on page change when logged in.
5. `/login`, `/register`: a logged-out user hitting `/bookmarks`, `/history`, `/lists` is redirected to `/login?next=…` and lands back after login; session survives reload and server restart.
6. `/bookmarks` lists bookmarked series; `/history` lists read chapters newest-first with continue links; `/lists` create/edit/delete lists, add/remove manga; public lists viewable logged-out at `/list/:id`.
7. Comments: logged-in users post/delete own comments on manga and chapter pages; logged-out see them read-only.
8. Theme switcher in the nav persists across reloads (localStorage) and applies the 7 named palettes.
9. If WeebCentral is unreachable, pages render an error state (not a crash) and MangaDex-sourced content still works.

## 2. Verification

**Command:** `npm test` (vitest in `apps/api` against a temp SQLite file, source adapters parsed from recorded HTML fixtures) then `npm run test:e2e` (Playwright against real servers + real WeebCentral).

**Expected:**
- Vitest all green; suites: `auth` (register/login/logout/session), `bookmarks`, `history+progress`, `comments`, `lists`, `sources/weebcentral` parser (fixtures), `sources/mangadex` mapper.
- Playwright `smoke.spec.ts`: register → search "one piece" → open series → open first chapter → ≥1 image with naturalWidth > 0 → bookmark → `/bookmarks` shows it → `/history` shows chapter → logout → `/bookmarks` redirects to login. Output `1 passed`.
- `npm run check:sources` hits live WeebCentral + MangaDex and prints per-endpoint OK/FAIL — the scraper-broke detector.

**Not covered by this:** visual fidelity to atsu.moe (manual eyeball), Postgres path, load/perf, mobile beyond basic responsiveness, WeebCentral rate-limit behaviour under sustained use.

## 3. Blast radius

New monorepo layout in `D:\code\my-ts-app` (replaces the hello-world scaffold):

```
package.json               npm workspaces; root scripts dev / test / test:e2e / check:sources
apps/api/                  Hono on Node 24, Drizzle + better-sqlite3, zod
  src/index.ts             server bootstrap (PORT 3001)
  src/db/                  schema.ts, client.ts, migrate.ts, drizzle/ migrations
  src/auth/                argon2id, sessions, cookie middleware
  src/routes/              auth, browse, search, manga, reader (image proxy), bookmarks, history, lists, comments, sources
  src/sources/             Source interface, registry, weebcentral/, mangadex/, cache
  test/                    vitest + fixtures/ (recorded HTML)
apps/web/                  Vite + React 19 + TS, React Router, TanStack Query, Tailwind
  src/pages/               Home, Browse, Search, Manga, Reader, Login, Register, Bookmarks, History, Lists, List, NotFound
  src/components/          Nav, SeriesCard, Row, ChapterList, ReaderControls, ThemeSwitcher, CommentThread
  src/themes.css           7 palettes as CSS vars on [data-theme]
e2e/                       Playwright config + smoke.spec.ts
docker-compose.yml         Postgres 16 (unverified here)
specs/atsumaru-clone.md    this file
```

**DB tables:** users, sessions, bookmarks, reading_progress, history, lists, list_items, comments, source_cache.

**Must not change:** nothing outside `D:\code\my-ts-app`. No global installs. No writes to WeebCentral/MangaDex (read-only GETs + the simple-search POST).

## 4. Disconfirming result

- WeebCentral starts returning 403/Cloudflare challenges to plain `fetch` → the reverse-engineered-endpoints approach is wrong for this site; fall back to headless-browser scraping or another site. Signal: `check:sources` fails on ≥2 endpoints for >1 day.
- `scans-hot.planeptune.us` starts enforcing Referer/signed URLs → proxy with spoofed Referer (small) or source is dead (big).
- Drizzle SQLite↔Postgres divergence forces schema forks → drop the "swap later" story, pick one.

## 5. Alternatives rejected

- **MangaDex-only** — live check: One Piece 6 EN chapters, JJK 3, Solo Leveling 24. Licensed EN titles are gutted. Kept as secondary adapter only.
- **Headless-browser scraping** — 50–100× heavier per request; unnecessary today (no anti-bot observed). Fallback in §4.
- **Next.js full-stack** — separate SPA + API matches atsu.moe's real architecture and keeps the adapter layer server-only and unit-testable.
- **Postgres now** — Docker absent; unverifiable here. Drizzle keeps the swap cheap.
- **Scrape atsu.moe itself** — private, auth-gated API; it's the target, not a source.

## 6. State and irreversibility

- [ ] No persistent writes — **local SQLite `apps/api/data/tsumaru.db` + migrations**; dev-only, gitignored, deletable.
- [ ] No external calls — **read-only HTTP to weebcentral.com, planeptune.us, api.mangadex.org**. No mail/payments. ASSUMED (unconfirmed): WeebCentral tolerates our rate; we cap at 4 req/s with caching (lists 5 min, series 1 h, chapter pages 24 h).
- [x] Fully revertible with `git revert` (code); DB file not tracked.

Recovery: delete `apps/api/data/*.db`, rerun migrations. No production system involved.

**Heavy gate — needs your explicit OK before build:** (a) scraping WeebCentral is your call and carries ToS/copyright risk for any public deployment; (b) passwords stored locally (argon2id).

## 7. Out of scope (v1)

Forums/community, groups, friends/followers, notifications, badges/leaderboard, downloads/offline, Discord/Google/AniList OAuth, MangaBaka sync, email verification/password reset, admin/mod tools, premium, novels, adult-mode filtering (WeebCentral content shown as-is), PWA/service worker, Postgres verification, deployment config, i18n. Mobile gets basic responsiveness only.

---

## Amendment A — catalog crawl (2026-08-20, user-requested upgrade)

Supersedes the "on-demand only" catalogue decision. Hybrid model:

- New `catalog` table (per source): id pair, title, cover, year, status, type, authors/tags (joined text), official/adult flags, `popularityRank`, `followersRank`, `crawledAt`. ~10,650 WeebCentral rows (measured 2026-08-20); chapters/pages/trending/recently-updated stay live.
- Crawler pages `/search/data` (32/page) twice - sort=Popularity then sort=Subscribers - recording rank; ~670 requests at 4 req/s, ~3 min. `npm run crawl` manual; API auto-crawls in the background on boot when the catalog is empty or older than 24 h. `GET /api/catalog/status`, `POST /api/catalog/crawl`.
- `/api/search` and `/api/browse/popular|most-followed|recently-added` serve from the local catalog when populated (title LIKE search ranked by popularity, tag/status/type filters, recently-added = ULID id desc); they fall back to live scraping when the catalog is empty or the sort needs live data (updated). MangaDex queries stay live.
- Done-condition: with the crawl complete, `/api/catalog/status` reports >10,000 series; search for "one piece" returns One Piece from the DB with WeebCentral unreachable (cache cleared); vitest covers crawler upsert + local search; the e2e smoke still passes.
- Rollback: `DELETE FROM catalog` (or drop the table) restores pure on-demand behaviour.
- **VERIFIED 2026-08-20**: real crawl stored 10,650 series (666 pages, 886 s, both rank passes complete); `/api/catalog/status` reports them; with `source_cache` cleared, search/browse answered from the DB in <100 ms server-side; 37/37 vitest, e2e smoke 1 passed.

## Deviations

- **Root tsconfig/scaffold replaced** by npm workspaces (`apps/api`, `apps/web`) as planned; the hello-world scaffold from the first session was deleted.
- **MangaDex page-URL cache TTL** cut from 24 h to 10 min: at-home image URLs expire (~15 min), a 24 h cache would serve dead links.
- **Playwright user agent** pinned to a normal Chrome UA: planeptune.us (Cloudflare) serves challenges to the default `HeadlessChrome` UA, which Chromium's ORB then blocks (`ERR_BLOCKED_BY_ORB`). Real browsers are unaffected - verified images load with a standard UA. This is adjacent to disconfirming-result 2 but is a headless-only artifact, not hotlink protection; `IMAGE_PROXY=1` remains the fallback.
- **Vite 8 binds IPv6-only** by default on this machine; `server.host: true` + explicit `127.0.0.1` proxy target.
- **Tailwind v4** cannot `@apply` custom classes; button/input utilities are plain CSS on the theme variables.
- **check:sources** falls back to the trending title when the searched title has no readable chapters (MangaDex licensed-title gutting - the exact reason WeebCentral is primary).

## Known gaps

- **Postgres path unverified** (Docker absent). `docker-compose.yml` shipped; the Drizzle schema avoids SQLite-only types, but the swap needs the pg driver + a migration regen.
- **MangaDex reader labels**: chapters without numbers ("Oneshot") get weaker prev/next ordering.
- **Comment rate limit is in-memory** - resets on API restart, not shared across instances.
- **Adult content unfiltered** (spec 7): WeebCentral results shown as-is.
- **Visual fidelity** verified by eyeball on home/series/reader only; mobile is basic-responsive, not polished.
- **WeebCentral sustained-rate behaviour unknown**; limiter is 4 req/s + caching, untested under load.
- **Not verified**: gallery-scale pagination edge cases (page > available), non-Latin search terms.
