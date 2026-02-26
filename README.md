# Engrave Studio

Next.js app for AI-assisted engraving generation (PNG + SVG) with streamed pipeline logs.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment setup

Copy `.env.example` to `.env.local` and configure:

### Required

- `GEMINI_API_KEY` - prompt enhancement + generation scripts
- `ENGRAVE_DOWNLOAD_TOKEN_SECRET` - HMAC secret for signed download URLs (set this in production)

### Optional

- `REPLICATE_API_KEY` - enables 2x upscale stage
- `ENGRAVE_API_TOKEN` - protects API routes (`x-api-token` or `Authorization: Bearer ...`)
- `ENGRAVE_STORAGE_DIR` - private output directory (default: `.runtime-temp/engrave`)
- `DOWNLOAD_TOKEN_TTL_SECONDS` - signed download URL lifetime (default: `600`)
- `RATE_LIMIT_MAX_REQUESTS` / `RATE_LIMIT_WINDOW_MS` - tune throttling (default `8` per `60s`)
- `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` - enable persistent rate limiting across instances

## Phase-2 hardening changes

- Generated artifacts are now stored in a private runtime directory (not in `/public`).
- API now returns signed, short-lived download URLs (`/api/download?token=...`) instead of direct `/temp/...` links.
- `/api/download` verifies HMAC signature + expiry and enforces safe path resolution (blocks traversal).
- Rate limiting now prefers Upstash Redis when configured, with automatic in-memory fallback.

## Deployment notes

- Ensure the runtime storage directory is writable by your app process.
- If deploying multiple instances, configure Upstash Redis so throttling is shared.
- Rotate `ENGRAVE_DOWNLOAD_TOKEN_SECRET` carefully: existing signed links become invalid immediately.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run lint
```
