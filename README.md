<div align="center">

<img src="public/favicon.svg" alt="Syntax logo" width="64" height="64" />

# Syntax

**Client-side AI chat and developer workspace powered by Google Gemini**

[![CI and Deploy](https://github.com/Adel-dev-2001/syntax/actions/workflows/deploy.yml/badge.svg)](https://github.com/Adel-dev-2001/syntax/actions/workflows/deploy.yml)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

[Live App](https://adel-dev-2001.github.io/syntax/) | [Architecture](docs/ARCHITECTURE.md) | [Security](SECURITY.md) | [Contributing](CONTRIBUTING.md)

Built by [Adel Mohamed](https://github.com/Adel-dev-2001)

</div>

---

## Why Syntax?

**Syntax** is a static, browser-only interface over the Google Gemini API (not a custom LLM). It is designed so developers and students can bring their own API key and work directly with Gemini without a backend proxy, manual model switching, or leaving the chat to test generated code:

- **Privacy by architecture:** No backend server, no analytics, and zero hosting cost. Your Gemini API key stays in `sessionStorage` by default (cleared when you close the browser) and is sent directly to Google via the `x-goog-api-key` header, never in URLs.
- **Automatic model discovery and failover:** Queries Google's live model catalog, probes candidates in parallel for both free-tier and paid keys, automatically routes to the highest responsive model, and fails over silently across verified backups on `429` rate limits or `503` demand spikes.
- **Safe in-chat code execution:** Runs HTML, SVG, and Canvas previews (standalone `css` blocks are not previewed) inside an opaque-origin `sandbox="allow-scripts allow-forms allow-modals"` iframe (without `allow-same-origin`, with fullscreen, restart, and pause controls) and executes JavaScript inside a `sandbox="allow-scripts"` Blob Web Worker with a 5-second infinite-loop timeout under an allowlisted Content Security Policy (limited defense-in-depth; see [SECURITY.md](SECURITY.md)).
- **Arabic/English RTL-aware rendering and portable exports:** English UI chrome with per-block `dir="auto"` Arabic/English RTL rendering in chat content, instant Stop/interrupt generation, local custom instructions and memory, and sanitized print-to-PDF exports (with Markdown fallback).

## Screenshots

<table align="center">
  <tr>
    <th align="center">Light Workspace</th>
    <th align="center">Dark Workspace</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/welcome-light.jpg" alt="Syntax light mode welcome screen" width="400" /></td>
    <td align="center"><img src="docs/screenshots/welcome-dark.jpg" alt="Syntax dark mode welcome screen" width="400" /></td>
  </tr>
  <tr>
    <th align="center">In-Chat Code Generation</th>
    <th align="center">Interactive Sandboxed Live Preview</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/chat-code-workspace.jpg" alt="Syntax generating HTML5 Nokia 3310 Snake code with Live App toggle" width="400" /></td>
    <td align="center"><img src="docs/screenshots/live-html-preview.jpg" alt="Interactive Nokia 3310 Snake game running inside Syntax preview sandbox" width="400" /></td>
  </tr>
  <tr>
    <th align="center">API Key Privacy Defaults</th>
    <th align="center">Live Model Verification</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings-setup.png" alt="Syntax Settings with Remember key disabled by default and no key saved" width="400" /></td>
    <td align="center"><img src="docs/screenshots/settings-connected.png" alt="Syntax Settings showing verified Gemini 4 Helium engine and standby failover" width="400" /></td>
  </tr>
</table>

## Key Features

- **Streaming Gemini chat:** Smooth SSE token streaming, Stop/interrupt button (`AbortController`), mid-stream message editing, and real error bubbles with Retry.
- **Zero-config Gemini engine:** Parallel live model verification, 4-hour fingerprinted cache, escalating cooldowns (`65s -> 5m -> 20m`), and automatic daily quota reset at midnight Pacific Time.
- **Live preview and JS runner:** Isolated HTML, SVG, and Canvas preview sandbox (standalone `css` blocks are not previewed; curated CDN allowlist) and a dedicated Blob Web Worker for JavaScript execution without `eval`.
- **Conversation tools:** Searchable sidebar (`Ctrl+K` / `Cmd+K` when the sidebar is open), pinning, renaming, image attachments (PNG, JPEG, WebP, GIF up to 10 MB, up to 15 per message), context-aware tab titles, and sanitized print-to-PDF exports (with Markdown fallback).
- **Defense-in-depth defaults:** Click-to-load deferral for remote HTTP(S) markdown images (`http://` is blocked by CSP `img-src`), isolated `syntax_*` storage resets that never touch other apps on the same origin, and an allowlisted CSP (limited defense-in-depth; see [SECURITY.md](SECURITY.md)).

## Architecture and Security

Syntax is built with React 18, TypeScript (strict mode), Vite, and Tailwind CSS. Production source files under `src/` stay modular (at or below 350 lines each) and are verified by a Vitest unit/component test suite and Playwright end-to-end browser tests (run on Chromium in GitHub Actions) that gate deployment.

- Read **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for deep details on parallel model probing, cooldown recovery, streaming abort handling, and sandbox isolation.
- Read **[SECURITY.md](SECURITY.md)** for the threat model, CSP allowlist boundaries, and vulnerability reporting instructions.

## Quick Start

Requires Node.js `22.22.2+` (or `24.15+` / `26+`).

```bash
npm install
npm run dev
```

Open Settings, paste a free-tier or paid API key from [Google AI Studio](https://aistudio.google.com/app/apikey), click **Test key**, and start chatting. Without a key, Syntax responds locally with onboarding instructions and makes zero network requests.

### Verification Commands

```bash
npm run format:check   # Prettier check
npm run typecheck      # TypeScript strict check (tsc --noEmit)
npm run lint           # ESLint static analysis
npm run spellcheck     # CSpell across source, docs, and metadata
npm test               # Vitest unit and component test suite
npm run build          # Production Vite build + sitemap update
npm run e2e            # Playwright browser tests (Chromium in CI; Firefox/WebKit locally)
```

## Project Structure

```text
syntax/
├── .github/
│   ├── ISSUE_TEMPLATE/            # Bug report and feature request templates
│   └── workflows/deploy.yml       # Quality gate, E2E checks, and GitHub Pages deploy
├── docs/
│   ├── ARCHITECTURE.md            # Model routing, streaming, and sandbox design
│   └── screenshots/               # Workspace and sandbox screenshots
├── e2e/                           # Playwright browser end-to-end tests
├── public/                        # Icons, manifest, robots.txt, sitemap.xml
├── scripts/                       # PNG icon generator and sitemap updater
├── src/
│   ├── components/                # Chat UI, sandboxed code blocks, Settings, Sidebar
│   ├── hooks/                     # Session, settings, sync, quota, stream, and abort hooks
│   ├── services/                  # Gemini API pipeline, PDF export, storage, logger
│   ├── utils/documentTitle.ts     # Dynamic browser tab title formatter
│   └── types/chat.ts              # Shared TypeScript interfaces
├── CODE_OF_CONDUCT.md             # Community standards
├── CONTRIBUTING.md                # Local setup and contribution guidelines
├── SECURITY.md                    # Security model and vulnerability reporting
└── index.html                     # CSP, metadata, JSON-LD, noscript fallback
```

## Scope and Limitations

- **Gemini-only today:** Syntax currently connects exclusively to Google's Gemini API (`generativelanguage.googleapis.com`).
- **Google-enforced quotas:** Free-tier and paid rate limits are enforced per Google Cloud project by Google AI Studio (consumer Google One subscriptions do not apply to API keys).
- **Browser-local storage:** Because there is no backend, stored data lives in your browser profile. Avoid enabling **Remember key on this device** on shared machines.
- **No media generation:** Direct image generation, video generation, and live web browsing are not supported.

## Roadmap

- **Multi-provider adapters:** Pluggable client-side adapters to support additional OpenAI-compatible or Anthropic-compatible endpoints alongside Google Gemini.
- **Expanded cross-browser CI:** Add automated WebKit/Safari verification alongside Chromium in GitHub Actions.
- **Workspace portability:** One-click JSON backup/restore for conversations, memory items, and custom instructions.
- **Streaming code ergonomics:** Optional line-diff view when iterating on generated code snippets.

## Development Disclosure

Syntax was designed, tested, and reviewed by Adel Mohamed, using AI coding assistants extensively for implementation, refactoring, tests, and documentation. Every release is verified through TypeScript strict checking, ESLint, Prettier, CSpell, Vitest, Playwright E2E tests, and manual testing.

## Contributing and License

Contributions, bug reports, and security feedback are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening a pull request.

Released under the [MIT License](LICENSE).
