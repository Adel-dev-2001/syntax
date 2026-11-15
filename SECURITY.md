# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

## Reporting a vulnerability

If you discover a security vulnerability in Syntax, please report it responsibly by opening a private security advisory in the GitHub repository (`Security` tab -> `Advisories` -> `Report a vulnerability`) or contacting the repository owner at https://github.com/Adel-dev-2001.

Please avoid posting exploit details in public issues until a fix or mitigation has been released.

## Security architecture & known limitations

Syntax is a static, client-side web application with no backend server. Understanding its client-side security boundaries is essential when handling API keys and running generated code:

1. **API key storage and transmission**
   - By default (`DEFAULT_REMEMBER_API_KEY = false`), your Gemini API key is kept only in `sessionStorage` and is cleared when the browser session closes.
   - If you explicitly enable **Remember key on this device**, the key is stored in browser `localStorage` so it persists across restarts.
   - Requests send the API key via the `x-goog-api-key` HTTP header directly to `https://generativelanguage.googleapis.com` rather than in query parameters (`?key=`).
   - Like any pure client-side web app hosted on shared GitHub Pages (`adel-dev-2001.github.io`), API keys accessible in browser JavaScript cannot be hidden from browser DevTools or malicious browser extensions/XSS running on the same origin.

2. **Sandboxed HTML, SVG, Canvas, and JavaScript previews**
   - Interactive previews run inside an opaque-origin `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin` or `allow-top-navigation`, isolating DOM/storage access from the main Syntax shell.
   - Standalone JavaScript snippets execute inside a Blob Web Worker inside an isolated `sandbox="allow-scripts"` iframe (`5000 ms` limit via `worker.terminate()`) by wrapping user code between static prefix/suffix strings without `eval` or `new Function`, keeping the main UI thread responsive and honoring strict CSP without `'unsafe-eval'`.
   - **CSP allowlist & trade-off**: The top-level `<meta http-equiv="Content-Security-Policy">` restricts `script-src`, `style-src`, and `font-src` to explicit CDN origins (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdn.tailwindcss.com`, `code.jquery.com`, `ajax.googleapis.com`, `esm.sh`, `fonts.googleapis.com`, `fonts.gstatic.com`), while leaving `img-src https:` (click-to-load remote images) and `connect-src https:` (Google Gemini API calls and preview network requests) plus `'unsafe-inline'` for inline preview code. CSP provides limited defense-in-depth only: because `'unsafe-inline'` and `connect-src https:` remain enabled, CSP alone does not prevent XSS or data exfiltration inside open previews.

3. **External images and exports**
   - External HTTP(S) image links in assistant replies require an explicit **Load external image** click before fetching.
   - HTML print/PDF exports strip external font `@import` calls and omit remote image URLs so offline/printed archives do not trigger unexpected external requests.
