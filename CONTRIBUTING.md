# Contributing to Syntax

Thank you for considering a contribution to **Syntax**. Because this is a security-focused, client-side application, pull requests are expected to stay small, focused, well-tested, and clean against all automated quality checks.

## Prerequisites

- Node.js `22.22.2+` (or `24.15+` / `26+`)
- npm (bundled with Node.js)

## Local Setup

```bash
git clone https://github.com/Adel-dev-2001/syntax.git
cd syntax
npm install
npm run dev
```

## Engineering Guidelines

- **Keep files modular:** Production files under `src/` must stay at or below 350 lines. Extract focused helper modules or hooks rather than growing monolithic files.
- **Strict TypeScript:** Avoid `any`; type error catches as `unknown` and narrow explicitly.
- **Security invariants:**
  - Never pass API keys in query strings (`?key=`); route all Gemini HTTP calls through `src/services/gemini/client.ts`.
  - Never use `eval`, `new Function`, or `innerHTML` with untrusted content.
  - Never call `localStorage.clear()` or `sessionStorage.clear()`; manage only `syntax_*` keys defined in `src/services/storageKeys.ts`.
  - Use `src/services/logger.ts` instead of raw `console.*` calls in production code.
- **Test coverage:** Add or update Vitest unit tests (and Playwright E2E tests for browser, CSP, or sandbox behavior) whenever behavior changes.

## Before Opening a Pull Request

Run the full verification suite locally and make sure every check passes:

```bash
npm run format:check
npm run typecheck
npm run lint
npm run spellcheck
npm test
npm run build
npm run e2e -- --project=chromium --workers=1
```

## Reporting Security Issues

Please do not open public issues for security vulnerabilities. Follow the private reporting process described in [SECURITY.md](SECURITY.md).
