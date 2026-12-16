# Syntax Architecture

This document covers the internal engineering details of **Syntax**, including live Gemini model discovery, parallel probing, failover and cooldown recovery, streaming cancellation, and sandbox isolation.

## 1. Model Discovery and Ranking

Syntax discovers eligible models dynamically instead of relying on a static list (keeping only two unverified `SEED_MODELS` entries in `src/services/gemini/config.ts` as an initial fallback). When you click **Test key**, or during throttled background sync (5-minute interval, 2-minute throttled window focus, browser reconnect, and daily quota reset), `src/services/gemini/discovery.ts` queries Google's `/v1beta/models` endpoint (up to 5 pages via `nextPageToken`, with in-flight calls deduplicated).

`src/services/gemini/modelCatalog.ts` filters out non-chat endpoints (image, `veo`/video, audio, TTS, live/realtime, embedding, robotics, and `custom`-segment tools) and ranks eligible `gemini-*` models (`2.0+` supporting `generateContent`) by:

1. Dynamic `-latest` aliases placed last (primary sort key, so versioned models always rank ahead of `-latest` aliases).
2. Version number (`major -> minor -> patch`).
3. Release stability (stable aliases preferred over previews/`exp` and dated snapshots).
4. Same-version tier priority (`['pro', 'flash', 'flash-lite']`, and elemental releases ordered Carbon, Argon, Neon, Hydrogen).

## 2. Parallel Live Probing and Cooldowns

`src/services/gemini/probe.ts` verifies real access against Google's `generateContent` endpoint:

1. **Auth fast-fail:** Probes the `#1` flagship candidate alone first so HTTP `401` responses, explicit invalid-key errors (`API key not valid` / `API_KEY_INVALID`), or unsupported-region `400` responses fail in a single request (generic `403` responses without invalid-key text are treated as unavailable for that model).
2. **Parallel verification:** Probes up to 18 remaining versioned candidates in parallel in canonical highest-to-lowest order without guessing free-tier vs paid status from `#1` alone. Every model is evaluated strictly by Google's real response.
3. **Adaptive probe timeouts:** Standard Flash and Flash-Lite models use a `7s` timeout (`PROBE_TIMEOUT_MS`), while large Gemini 4+ and Pro models get a `15s` timeout (`PROBE_LARGE_TIMEOUT_MS`) so cold-start reasoning models are not falsely dropped.
4. **Lightweight probe payload:** Uses `maxOutputTokens: 16`, omits legacy `temperature`, and sends `thinkingLevel: 'low'` uniformly on Gemini 3+ and 4+ models (falling back cleanly to `maxOutputTokens: 32` without `thinkingConfig` if a model returns HTTP 400).
5. **Overload retention and capping:**
   - Models returning `429` with `limit: 0` (no quota on the active billing tier), per-model `403` restrictions (without `API_KEY_INVALID`), or `404` retired responses are excluded immediately and pruned if encountered during chat.
   - Models returning `503` (Google high demand) or exceeding their probe timeout while backups confirm are retained in canonical priority order on a short overload cooldown (`65s`), while chat immediately activates the highest live `200 OK` model and recovers automatically once demand eases.
   - When capping the pool to `VERIFICATION_TARGET_COUNT` (10), at least 3 confirmed live `200 OK` models are guaranteed and remaining slots are trimmed only from the lowest-ranked tail.

### Caching and Daily Quota Reset

- Verified model lists are cached under a non-reversible truncated `SHA-256` key fingerprint (16 hex characters; the raw key is never written to cache metadata) with a 4-hour TTL (`VERIFIED_CACHE_TTL_MS`).
- Rapid repeat **Test key** clicks within 10 minutes clear stale temporary cooldowns and send a single ping to the highest non-daily-limited model; later clicks run a fresh parallel scan.
- Per-minute rate limits (`RPM`) and `503` overloads use escalating cooldowns (`65s -> 5m -> 20m`). Daily exhaustion (`RPD`) rests until midnight Pacific Time (`America/Los_Angeles`), monitored by `src/hooks/useQuotaResetMonitor.ts`.

## 3. Streaming, Failover, and Stop Cancellation

- **Client chokepoint:** Every Google API call passes through `src/services/gemini/client.ts`, which injects `x-goog-api-key` and refuses any path containing `?key=` or `&key=`.
- **Chat payload:** Gemini 3+ chat requests omit `maxOutputTokens` so Google applies each model's full native output limit. Gemini 4+ requests omit unsupported `temperature` and use `thinkingLevel: 'low'` with automatic HTTP 400 fallback.
- **SSE parsing and mid-stream failover:** `src/services/gemini/stream.ts` parses Server-Sent Events line-by-line with both a 45-second first-visible-token deadline and a 45-second idle timeout. Both HTTP status errors and embedded JSON errors inside opened `200 OK` streams trigger failover before any visible token is emitted.
- **User cancellation (`Stop generating`):** `src/hooks/chat/useChatTurnExecutor.ts` maintains a per-session `AbortController` and monotonic turn ID. Clicking **Stop** (or editing and resending mid-stream) aborts both in-flight `fetch` and active SSE `ReadableStream` reads immediately without triggering failover, cooldowns, or error bubbles, and freezes already-streamed partial text cleanly via `src/hooks/chat/streamSmoother.ts`.

## 4. Security and Sandbox Isolation

- **Content Security Policy:** Defined in `index.html` as an allowlisted policy (limited defense-in-depth; see `SECURITY.md`). It omits `'unsafe-eval'` (blocking `eval` and `new Function`), blocks scripts from non-allowlisted third-party origins, and allows `blob:` Web Workers. Because inline previews and Gemini/preview fetches require `'unsafe-inline'`, `img-src https:`, and `connect-src https:`, CSP alone does not block outbound `https:` connections; Syntax itself includes no analytics or telemetry code.
- **HTML, SVG, and Canvas preview:** Rendered inside an opaque-origin `<iframe sandbox="allow-scripts allow-forms allow-modals">` (`src/components/codeblock/PreviewFrame.tsx` and `src/components/codeblock/sandboxHtml.ts`) without `allow-same-origin` or `allow-top-navigation` (standalone `css` blocks are not previewed). In-chat `srcdoc` previews inherit the page CSP from `index.html`, and the new-tab `blob:` wrapper embeds a matching CSP meta tag with `form-action 'none'`. The `script-src` allowlist permits 7 CDN origins (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdn.tailwindcss.com`, `code.jquery.com`, `ajax.googleapis.com`, `esm.sh`), alongside `fonts.googleapis.com` and `fonts.gstatic.com` for stylesheets and fonts.
- **JavaScript runner:** Executes user snippets inside a hidden `sandbox="allow-scripts"` iframe that spawns an isolated `blob:` Web Worker (`src/components/codeblock/useSandboxRunner.ts` and `src/components/codeblock/sandboxHtml.ts`) with a 5-second watchdog termination timer so infinite loops never freeze the UI thread.
- **Markdown and PDF export:** Remote HTTP(S) markdown images are deferred behind an explicit click-to-load prompt (`referrerPolicy="no-referrer"`, with `http://` images blocked by CSP `img-src`). Print-to-PDF builds sanitized HTML inside a hidden iframe with its own restrictive CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src data:;`) in `src/services/pdfExportService.ts` and `src/services/pdf/markdownToPrintHtml.ts`, omitting remote image URLs and external font `@import` rules.
- **Storage isolation:** All browser storage keys use the `syntax_*` prefix (`src/services/storageKeys.ts`). Clear history and Factory reset remove only `syntax_*` keys and never call `localStorage.clear()`.

## 5. Quality Gates and CI

`.github/workflows/deploy.yml` runs two blocking jobs before GitHub Pages deployment (`needs: [quality, e2e]`):

1. `quality`: `format:check`, `typecheck`, `lint`, `spellcheck` (source, docs, and metadata), `test` (Vitest unit and component test suite), `npm audit --omit=dev --audit-level=high`, and `build`.
2. `e2e`: builds the production bundle and runs the Playwright end-to-end suite on Chromium against `vite preview` (verifying CSP enforcement, JS worker isolation, HTML sandbox behavior, dark mode boot, SSE streaming, Stop cancellation, failover, RTL layout, and storage isolation).
