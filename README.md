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
```

Spec and decisions: `specs/atsumaru-clone.md`.
