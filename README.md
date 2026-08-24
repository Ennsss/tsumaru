# Tsumaru

Self-hosted manga reader + community features (an Atsumaru-style app). React SPA + Node API.
Content is fetched live from third-party sources (WeebCentral, MangaDex) - personal/dev use only.

## Run

```
npm install
npm run dev        # API on :3001, web on :5173
```

## Verify

```
npm test               # API integration + parser tests (offline, recorded fixtures)
npm run test:e2e       # Playwright: full user journey against live WeebCentral
npm run check:sources  # live per-endpoint OK/FAIL - run this when pages look broken
npm run crawl          # crawl the WeebCentral series index (~10.6k) into the local catalog
```

The API auto-crawls the catalog in the background on boot when it is empty or older than 24 h
(disable with `CATALOG_AUTOCRAWL=0`). With the catalog populated, search and the popular /
most-followed / recently-added browse tabs are served from the local DB and keep working when
WeebCentral is down; trending, recently-updated, chapters, and pages stay live. Status:
`GET /api/catalog/status`; manual trigger: `POST /api/catalog/crawl`.

Spec and decisions: `specs/atsumaru-clone.md`.

## Deploy

The production stack serves the React app and API from one container, persists
SQLite in a Docker volume, creates daily backups, and publishes through a
Cloudflare Tunnel. See [DEPLOYMENT.md](DEPLOYMENT.md) for the free Oracle Cloud
setup and automatic GitHub deployment.
