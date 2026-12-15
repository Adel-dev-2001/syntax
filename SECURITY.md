# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |

## Reporting a vulnerability

If you find a security issue in Syntax, report it privately through GitHub Security Advisories (`Security` tab -> `Advisories` -> `Report a vulnerability`) or contact the maintainer on [GitHub](https://github.com/Adel-dev-2001).

Please wait until a fix or mitigation is published before sharing exploit details publicly.

## Security architecture and limitations

Syntax is a static client-side web application with no backend server. Keep these boundaries in mind when storing API keys or running generated code:

1. API key storage and transport
   - By default (`DEFAULT_REMEMBER_API_KEY = false`), the Gemini API key is stored only in `sessionStorage` and cleared when the browser session ends.
   - Enabling Remember key on this device persists the key in `localStorage`.
   - Requests send the key in the `x-goog-api-key` HTTP header directly to `https://generativelanguage.googleapis.com` rather than in `?key=` query strings.
   - As with any pure client-side app hosted on shared GitHub Pages (`adel-dev-2001.github.io`), any key accessible to browser JavaScript can be read via browser DevTools, extensions, or same-origin XSS.

2. Sandboxed HTML, SVG, Canvas, and JavaScript execution
   - Interactive previews run inside an opaque-origin `<iframe sandbox="allow-scripts allow-forms allow-modals">` without `allow-same-origin` or `allow-top-navigation`, isolating DOM and storage access from the main Syntax shell.
   - Standalone JavaScript snippets run inside a Blob Web Worker inside an isolated `sandbox="allow-scripts"` iframe (terminated after 5,000 ms via `worker.terminate()`) by wrapping code between static prefix and suffix strings without `eval` or `new Function`, keeping the UI thread responsive under CSP without `'unsafe-eval'`.
   - CSP allowlist and trade-off: the `<meta http-equiv="Content-Security-Policy">` tag restricts `script-src`, `style-src`, and `font-src` to explicit CDN origins (`cdnjs.cloudflare.com`, `cdn.jsdelivr.net`, `unpkg.com`, `cdn.tailwindcss.com`, `code.jquery.com`, `ajax.googleapis.com`, `esm.sh`, `fonts.googleapis.com`, `fonts.gstatic.com`), while keeping `img-src https:` (click-to-load remote images), `connect-src https:` (Gemini requests and preview fetches), and `'unsafe-inline'` for inline preview snippets. CSP is a limited defense-in-depth boundary here and does not alone prevent XSS or data exfiltration inside open previews.

3. External images and conversation exports
   - External HTTP(S) image links in assistant messages require an explicit Load external image click before fetching.
   - Print and PDF exports strip external font `@import` rules and omit remote image URLs so exported documents do not trigger unexpected external requests.
