<div align="center">

  <img src="public/favicon.svg" alt="Syntax logo" width="84" />

# Syntax

**AI Chat & Developer Workspace for Gemini**

Built by [**Adel Mohamed**](https://github.com/Adel-dev-2001) · [Live App](https://adel-dev-2001.github.io/syntax/) · [Security Policy](SECURITY.md) · [MIT License](LICENSE)

</div>

---

## Overview

Syntax is a free, client-side AI chat and developer workspace powered by Google Gemini. Bring your own API key. Chats are stored in your browser. Requests go directly from your browser over HTTPS to `generativelanguage.googleapis.com` without an intermediate backend server.

## Features

- **Google Gemini streaming & failover:** Server-Sent Events (SSE) token streaming with idle abort timeouts and automatic fallback when a model returns `HTTP 429` or `404`.
- **Sandboxed code previews:** Interactive previews for HTML, SVG, Canvas, and CSS snippets, plus a standalone JavaScript runner inside an isolated Web Worker with a 5,000 ms timeout.
- **Session management & exports:** Multi-session sidebar with search (`Ctrl+K` / `Cmd+K`), pinning, renaming, image attachments (PNG, JPEG, WebP, GIF up to 10 MB), and print-ready vector PDF export. If the print frame cannot be created, the app downloads the conversation as Markdown instead.
- **Custom instructions & memory:** Configurable system guidelines in **Settings -> Instructions**, user background context, and cross-session memory notes.
- **Self-hosted typography & themes:** Bundled `@fontsource` Inter Variable, Fira Code, and Outfit fonts with zero-flicker light/dark theme initialization.

## Quick start

### Prerequisites

- **Node.js** `^22.22.2 || ^24.15.0 || >=26.0.0` (`24 LTS` recommended)
- **npm** `9+`

```bash
git clone https://github.com/Adel-dev-2001/syntax.git
cd syntax
npm install
npm run dev
```

Open `http://localhost:5173` in your browser, or create a production build in `dist/` with:

```bash
npm run build
```

## Configure an API key

1. Create a free-tier API key in [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Open **Settings -> General & API** in Syntax.
3. Paste your key into **Google Gemini API key** and click **Test key**.
4. Leave **Remember key on this device** unchecked for session-only storage (`sessionStorage`), or enable it to persist the key in `localStorage`.
5. Click **Save changes**.

## Privacy

- All data is stored under `syntax_*` keys in your browser (`sessionStorage` by default for the API key; `localStorage` for sessions, preferences, and memory).
- Conversation exports (PDF, and the Markdown fallback) never include your API key or settings and omit error-only bubbles.
- External HTTP(S) image URLs in markdown responses are blocked behind an explicit **Load external image** click-to-load prompt, and print/PDF exports strip external font imports and remote image URLs.
- **Reset data** in **Settings -> Data controls** deletes only `syntax_*` keys across `localStorage` and `sessionStorage`, leaving data from other apps on the same origin intact.

## Security model and limitations

- **Client-side execution:** Syntax has no backend. API requests send `x-goog-api-key` headers directly from the browser (`?key=` query strings are never used). Anyone with access to your browser profile or DevTools can read keys active in memory/storage.
- **GitHub Pages shared origin:** On `adel-dev-2001.github.io`, `localStorage` is scoped to the origin. Keeping **Remember key on this device** unchecked limits exposure across browser sessions.
- **Iframe sandboxing & CSP trade-off:** Interactive previews run in `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin` or `allow-top-navigation`. Standalone JavaScript snippets execute inside a Blob Web Worker inside an isolated `sandbox="allow-scripts"` iframe (`5000 ms` limit) without calling `eval` or `new Function`. The top-level `<meta http-equiv="Content-Security-Policy">` restricts `script-src`, `style-src`, and `font-src` to explicit CDN allowlists (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdn.tailwindcss.com`, `code.jquery.com`, `ajax.googleapis.com`, `esm.sh`, `fonts.googleapis.com`, `fonts.gstatic.com`), while keeping `img-src https:` (click-to-load remote images) and `connect-src https:` (Gemini requests and preview fetches) plus `'unsafe-inline'` for inline preview snippets. CSP here is a limited defense-in-depth boundary: because `'unsafe-inline'` and `connect-src https:` remain permitted, CSP alone does not prevent XSS or data exfiltration inside open previews. Always review generated code before running it. See [SECURITY.md](SECURITY.md) for details.

## How model discovery works and its limits

1. When you test your key or during periodic live sync (`90s` interval, window focus, and browser reconnect), Syntax queries Google's `/v1beta/models` endpoint (paginating `nextPageToken` up to 5 pages) and filters out non-chat models (such as image, video, audio, or embedding models).
2. Models are ranked semantically (`major -> minor -> patch`), preferring stable aliases and sorting tiers by `['flash', 'flash-lite', 'pro']`.
3. Up to 12 top candidates are probed in staggered pairs (`maxOutputTokens: 1`), caching up to 6 verified working endpoints per non-reversible truncated `SHA-256` key fingerprint (`16` hex characters computed solely to invalidate stale model caches; the API key itself is not stored with the cache).
4. **Limitations:** If live probes fail due to network errors or unexpected server responses, Syntax surfaces fallback seed models flagged **Unverified** in Settings rather than falsely claiming live verification. Daily quota exhaustion timers reset heuristically at midnight Pacific Time (`America/Los_Angeles`); actual quota availability depends on Google AI Studio. Direct image and video generation are not supported.

## Project status

Syntax (`v1.0.0`) is an open-source, MIT-licensed client-side workspace maintained by Adel Mohamed. Automated CI checks (`typecheck`, `lint`, `format:check`, `test`, `spellcheck`, `build`, and `npm audit --omit=dev --audit-level=high`) gate every deployment to GitHub Pages.

## Project structure

```text
syntax/
├── .github/workflows/deploy.yml   # Quality gate, E2E verification, & Pages deploy
├── e2e/                           # Playwright browser end-to-end test suite
├── public/                        # SVG/PNG icons, manifest, robots, sitemap
├── scripts/                       # PNG icon generator & sitemap date updater
├── src/
│   ├── components/
│   │   ├── chat/                  # Markdown renderer, welcome view, message & chat modals
│   │   ├── codeblock/             # Sandboxed HTML/Canvas & Web Worker runner + toolbar
│   │   ├── settings/              # General, ModelRoutingCard, Instructions, Memory, Data
│   │   ├── sidebar/               # Sidebar header, search input, & collapse control
│   │   └── *.tsx                  # ChatHeader, ChatInput, ChatMessage, Sidebar, etc.
│   ├── hooks/
│   │   ├── chat/                  # Prompt builder, notifications, typewriter, turn runner
│   │   └── *.ts                   # Session, settings, sync, quota, modal & stream hooks
│   ├── services/
│   │   ├── gemini/                # Config, errors, client, catalog, probe, stream, chat
│   │   ├── pdf/                   # Markdown-to-HTML print layout builder
│   │   └── *.ts                   # logger, safeStorage, storageKeys, storageService, pdf
│   └── types/chat.ts              # Shared TypeScript interfaces
├── playwright.config.ts           # Multi-browser E2E configuration
├── SECURITY.md                    # Vulnerability reporting & security notes
└── index.html                     # CSP, metadata, JSON-LD, noscript fallback
```

## Scripts

| Script                 | Purpose                                          |
| :--------------------- | :----------------------------------------------- |
| `npm run dev`          | Start Vite development server                    |
| `npm run typecheck`    | Run TypeScript compiler (`tsc --noEmit`)         |
| `npm run lint`         | Run ESLint with strict error rules               |
| `npm run format:check` | Verify Prettier code formatting                  |
| `npm test`             | Run Vitest unit & component tests                |
| `npm run e2e`          | Run Playwright browser E2E suite on built bundle |
| `npm run spellcheck`   | Run CSpell across source, docs, and manifests    |
| `npm run build`        | Update sitemap, typecheck, and build `dist/`     |
| `npm run preview`      | Preview built production bundle locally          |

## Contributing

Pull requests are welcome. Before opening a PR, run all local gates (`typecheck`, `lint`, `format:check`, `test`, `spellcheck`, and `build`) cleanly with no disabled rules.

## License

Released under the [MIT License](LICENSE).
