<div align="center">
  <img src="public/favicon.svg" alt="Syntax logo" width="84" />
  <h1>Syntax</h1>
  <p>Client-side AI chat and developer workspace for Google Gemini.</p>
  <p>
    Built by <a href="https://github.com/Adel-dev-2001">Adel Mohamed</a> ·
    <a href="https://adel-dev-2001.github.io/syntax/">Live App</a> ·
    <a href="SECURITY.md">Security</a> ·
    <a href="LICENSE">MIT License</a>
  </p>
</div>

## Overview

Syntax is a static, client-side web app for chatting with Google Gemini models and testing code snippets in the browser. Bring your own free-tier or billing-enabled API key. Conversations stay in your browser, and requests go directly over HTTPS to `generativelanguage.googleapis.com` with no intermediate server.

## What it does

- Streams responses over Server-Sent Events (SSE) with a 45-second response/first-token deadline and a 45-second idle timeout. If a model hits HTTP 429 (rate limit), returns HTTP 503 (high demand), or stalls before emitting visible text, Syntax fails over silently in the background to the next available model (without burning duplicate RPM/RPD quota on busy endpoints) and restores higher-priority models once cooldowns clear.
- Discovers live Gemini 2.0+ chat models directly from Google for both free and paid keys instead of locking you to a hardcoded model list.
- Renders live HTML, CSS, SVG, and Canvas previews inside a sandboxed iframe, and executes standalone JavaScript snippets inside an isolated Web Worker with a 5,000 ms timeout.
- Manages multiple conversations in a searchable sidebar (`Ctrl+K` / `Cmd+K`) with pinning, renaming, image attachments (PNG, JPEG, WebP, GIF up to 10 MB), context-aware browser tab titles (fixed as `Syntax` when idle, updating to the open chat or Settings section), and vector PDF export with automatic Markdown download fallback if the print frame cannot be created.
- Supports custom system instructions, a user background profile, cross-chat local memory notes, bundled `@fontsource` fonts (Inter Variable and Fira Code), and zero-flicker light and dark themes.

## Getting started

Requires Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (Node 24 LTS recommended) and npm `9+`.

```bash
git clone https://github.com/Adel-dev-2001/syntax.git
cd syntax
npm install
npm run dev
```

Open `http://localhost:5173`, or build the static production bundle into `dist/` with `npm run build`.

## Setting up an API key

1. Create a free-tier or paid API key in [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Open Settings -> General & API inside Syntax.
3. Paste the key into the Google Gemini API key field and click Test key.
4. Leave Remember key on this device unchecked to keep the key in `sessionStorage` (cleared when the browser closes), or check it to persist the key in `localStorage`.
5. Click Save changes.

## Model discovery, failover, and limits

Syntax does not hardcode a fixed list of models. When you test your key, or during throttled background sync (5-minute interval, 2-minute throttled window focus, browser reconnect, and daily quota reset), it queries Google's `/v1beta/models` endpoint (up to 5 pages via `nextPageToken`, with concurrent calls deduplicated) and filters out non-chat models such as image, video, audio, TTS, live/realtime, embedding, and robotics endpoints.

Eligible `gemini-*` models (`2.0+` supporting `generateContent`) are ranked descending by version (`major -> minor -> patch`), preferring stable aliases over previews and dated snapshots, ordering same-version tiers as `['pro', 'flash', 'flash-lite']` (and Gemini 4 elemental releases as Carbon, Argon, Neon, Hydrogen), and keeping `-latest` aliases last.

Ranked candidates are probed sequentially one at a time (up to 24 models) and probing stops immediately as soon as the first live `200 OK` model confirms, keeping up to 9 remaining catalog models marked as standby (`probed: false`) in the failover pool. By default, Settings runs in `Auto (Recommended)`: paid keys confirm their top flagship model on the first probe (staying in canonical flagship order even across transient `503` spikes), while free keys confirmed via `limit: 0` pivot immediately to fast, high-quota Flash-Lite and Flash models while keeping free flagship reasoning models (such as Gemini 4 Hydrogen and Gemini 3.8/3.7/3.6/3.5 Flash) right behind them in the curated lineup. Users can also pick any available model directly from the `Model preference` dropdown in Settings with zero waiting; Syntax tries the pinned model first during chat and falls back silently to standby models if Google servers are busy. Probes use `maxOutputTokens: 16`, a 7-second timeout, no legacy `temperature`, and `thinkingLevel: 'low'` uniformly across Gemini 3+ and 4+ models (avoiding `400` rejections on models that do not accept `minimal`, and falling back cleanly to `maxOutputTokens: 32` without `thinkingConfig` if a model rejects it with HTTP 400). Re-testing an already-verified same-day key clears stale temporary cooldowns and sends a single lightweight ping to the highest non-daily-limited model instead of re-probing the catalog.

- On a free-tier key, paid-only models returning HTTP 429 with `limit: 0`, restricted per-model HTTP 403 endpoints (without `API_KEY_INVALID`), and retired 404 endpoints are skipped during discovery and pruned automatically if encountered later during chat failover, so Syntax stays on working models without burning quota across lower tiers.
- On a billing-enabled paid key, the top flagship model confirms on the very first probe and stops immediately with zero unnecessary requests.
- If a top model returns HTTP 503 (Google high demand) or exceeds the 7-second probe timeout while a backup confirms, it fails over immediately without burning extra free-tier RPM/RPD on retries and stays at its canonical top slot on a short cooldown so chat uses a live `200 OK` model right away and recovers automatically once demand eases.
- Chat requests on Gemini 3+ models omit `maxOutputTokens` so Google applies each model's full native output ceiling without cutting long responses short; Gemini 4+ requests also omit unsupported `temperature` and select `thinkingLevel: 'low'` in `Auto` mode or `thinkingLevel: 'medium'` when a Gemini 4 model is manually pinned (with automatic HTTP 400 fallback). Both HTTP status errors and late embedded errors inside opened `200 OK` SSE streams trigger clean failover, every assistant reply displays a subtle badge identifying the model that generated it, and any successful `200 OK` probe or reply immediately clears stale cooldown state for that model.

Verified model lists are stored in canonical priority order under a non-reversible truncated `SHA-256` key fingerprint (16 hex characters; the key itself is never written to the cache) with a 4-hour TTL and daily invalidation at midnight Pacific Time (`America/Los_Angeles`). Per-minute rate limits (`RPM`) and `503` overloads use escalating cooldowns (`65s -> 5m -> 20m`) and recover automatically on subsequent requests once cooldown expires. Daily exhaustion (`RPD`) rests until midnight Pacific Time, when cooldowns and cached probes reset together.

Limitations: if live verification fails due to network errors or server issues, Syntax shows fallback seed models clearly marked Unverified in Settings. Quotas are enforced per Google Cloud project by Google AI Studio (consumer Google One plans do not apply to API keys). Direct image and video generation are not supported.

## Privacy and security

All local state is stored under `syntax_*` keys (`sessionStorage` by default for the API key; `localStorage` for chats, settings, and memory). Reset data in Settings -> Data controls deletes only `syntax_*` keys and leaves other apps on the same origin untouched. Conversation exports omit API keys, settings, and error-only bubbles.

API calls send the `x-goog-api-key` header directly from the browser (`?key=` query strings are never used). Because Syntax has no backend, anyone with access to your browser profile or DevTools can inspect keys active in memory or storage; keeping Remember key on this device disabled limits persistence across sessions on shared origins such as `adel-dev-2001.github.io`.

External HTTP(S) image URLs in assistant replies stay blocked behind an explicit Load external image button, and print/PDF exports strip external font imports and remote image URLs.

Interactive previews run inside `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin` or `allow-top-navigation`. Standalone JavaScript runs inside a Blob Web Worker inside a `sandbox="allow-scripts"` iframe (5,000 ms timeout) without `eval` or `new Function`. The document CSP restricts `script-src`, `style-src`, and `font-src` to explicit CDN origins (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdn.tailwindcss.com`, `code.jquery.com`, `ajax.googleapis.com`, `esm.sh`, `fonts.googleapis.com`, `fonts.gstatic.com`), while permitting `img-src https:`, `connect-src https:`, and `'unsafe-inline'` for preview execution. Because `'unsafe-inline'` and `connect-src https:` remain enabled, CSP is a limited defense-in-depth boundary and does not by itself prevent XSS or data exfiltration inside open previews. Review generated code before running it, and see [SECURITY.md](SECURITY.md) for full details.

## Project layout

```text
syntax/
├── .github/workflows/deploy.yml   # Quality gate, E2E checks, and GitHub Pages deploy
├── e2e/                           # Playwright browser end-to-end tests
├── public/                        # Icons, manifest, robots.txt, sitemap.xml
├── scripts/                       # PNG icon generator and sitemap updater
├── src/
│   ├── components/
│   │   ├── chat/                  # Markdown renderer, welcome view, message and chat modals
│   │   ├── codeblock/             # Sandboxed HTML/Canvas preview and Web Worker JS runner
│   │   ├── settings/              # General, ModelRoutingCard, Instructions, Memory, Data
│   │   ├── sidebar/               # Sidebar header, search input, collapse control
│   │   └── *.tsx                  # ChatHeader, ChatInput, ChatMessage, Sidebar, modals
│   ├── hooks/
│   │   ├── chat/                  # System prompt builder, notifications, typewriter, turn runner
│   │   └── *.ts                   # Session, settings, sync, quota, modal, and stream hooks
│   ├── services/
│   │   ├── gemini/                # Config, errors, client, catalog, probe, stream, chat
│   │   ├── pdf/                   # Markdown-to-HTML print layout builder
│   │   └── *.ts                   # logger, safeStorage, storageKeys, storageService, pdf
│   ├── utils/documentTitle.ts     # Dynamic browser tab title formatter
│   └── types/chat.ts              # Shared TypeScript interfaces
├── playwright.config.ts           # Playwright test configuration
├── SECURITY.md                    # Vulnerability reporting and security notes
└── index.html                     # CSP, metadata, JSON-LD, noscript fallback
```

## Scripts

| Script                 | Purpose                                          |
| :--------------------- | :----------------------------------------------- |
| `npm run dev`          | Start Vite development server                    |
| `npm run typecheck`    | Run TypeScript compiler (`tsc --noEmit`)         |
| `npm run lint`         | Run ESLint with strict error rules               |
| `npm run format:check` | Verify Prettier formatting                       |
| `npm test`             | Run Vitest unit and component tests              |
| `npm run e2e`          | Run Playwright browser E2E suite on built bundle |
| `npm run spellcheck`   | Run CSpell across source, docs, and manifests    |
| `npm run build`        | Update sitemap, typecheck, and build `dist/`     |
| `npm run preview`      | Preview production build locally                 |

## Status and contributing

Syntax (`v1.0.0`) is maintained by Adel Mohamed under the [MIT License](LICENSE). Every deployment to GitHub Pages runs `typecheck`, `lint`, `format:check`, `test`, `spellcheck`, `build`, `npm audit --omit=dev --audit-level=high`, and Chromium E2E checks. Pull requests are welcome; run those local checks cleanly before opening a PR.
