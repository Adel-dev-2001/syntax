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

- Streams responses over Server-Sent Events (SSE) with per-model timeouts (up to 90–120 seconds for reasoning models) and liveness tracking so slow thinking is never treated as a failure while chunks are arriving. Failures distinguish HTTP 401, 403, 404, 429, 503, and 504 with clear user-facing reasons and automatic recovery after temporary cooldowns.
- Discovers live Gemini 2.0+ chat models directly from Google for both free and paid keys, ranking them by real capability rather than alphabetically and allowing manual model pinning or automatic highest-model selection.
- Renders live HTML, CSS, SVG, and Canvas previews inside a sandboxed iframe, and executes standalone JavaScript snippets inside an isolated Web Worker with a 5,000 ms timeout.
- Manages multiple conversations in a searchable sidebar (`Ctrl+K` / `Cmd+K`) with pinning, renaming, image attachments (PNG, JPEG, WebP, GIF up to 10 MB), context-aware browser tab titles (fixed as `Syntax` when idle, updating to the open chat or Settings section), and vector PDF export with automatic Markdown download fallback if the print frame cannot be created.
- Supports custom system instructions, a user background profile, cross-chat local memory notes, bundled `@fontsource` fonts (Inter Variable, Fira Code, Outfit), and zero-flicker light and dark themes.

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

Eligible `gemini-*` models (`2.0+` supporting `generateContent`) are ranked descending by version (`major -> minor -> patch`), preferring stable aliases over previews and dated snapshots, then ordered by explicit capability tier (`frontier` Carbon/Argon/Neon, `pro`, `hydrogen`, `flash`, `flash-lite`) rather than alphabetically, keeping `-latest` aliases last. `gemini-3.7-flash` is preserved under its original ID with an inline notice that Google routes its API requests to Gemini 3.8 Flash on the backend.

Up to 36 ranked candidates are probed in batches of 3 (verifying `streamGenerateContent` with automatic fallback to `generateContent` if streaming is unsupported) until 4 live `200 OK` endpoints confirm, keeping up to 8 verified models in the failover chain. Each model uses its documented token budget (up to 65,536 output tokens on Gemini 3+ and 4+ models) and per-model timeouts (22–25s probe, 90–120s first-token, 45–60s idle for reasoning models; 15s/45s/35s for Flash-Lite), omitting legacy `temperature` on Gemini 4+ models and setting `thinkingLevel: 'low'` for probes and `'medium'` for chat with automatic HTTP 400 fallback.

- On a free-tier key, paid-only models returning HTTP 429 with `limit: 0` and retired 404 endpoints are skipped automatically, so Syntax selects the highest working free model on your project (such as Gemini 4 Hydrogen, Gemini 3.8 Flash, Gemini 3.7 Flash, or other Flash tiers).
- On a billing-enabled paid key, frontier and Pro models pass verification and are selected ahead of lighter tiers.
- Auth (401) and permission (403) failures stop immediately with explicit messages rather than silently downgrading. Transient HTTP 503 overloads retry once during verification and use short bounded cooldowns (45s–90s); temporary timeouts or HTTP 504 use a non-escalating 30-second pause and never trigger a permanent cooldown.
- Switching or deleting an API key clears all key-scoped caches, cooldowns, and in-flight syncs immediately and re-discovers models for the new key.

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
