import { JS_RUNNER_TIMEOUT_MS, SANDBOX_MESSAGE_TYPES } from './constants';
import { buildPauseInterceptorScript } from './pauseInterceptorScript';

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getExecutableHtml(code: string): string {
  const pauseInterceptorScript = buildPauseInterceptorScript();
  const hasDoctype = /<!doctype/i.test(code) || /<html[\s>]/i.test(code);

  if (hasDoctype) {
    if (/<head(?:\s[^>]*)?>/i.test(code)) {
      return code.replace(/(<head(?:\s[^>]*)?>)/i, (head) => `${head}${pauseInterceptorScript}`);
    }
    if (/<html(?:\s[^>]*)?>/i.test(code)) {
      return code.replace(
        /(<html(?:\s[^>]*)?>)/i,
        (htmlTag) => `${htmlTag}<head>${pauseInterceptorScript}</head>`
      );
    }
    return `${pauseInterceptorScript}${code}`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  ${pauseInterceptorScript}
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: auto;
      background: #0d0f17;
      color: #f1f5f9;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      user-select: none;
    }
    canvas {
      display: block;
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    svg {
      max-width: 90%;
      max-height: 90%;
    }
  </style>
</head>
<body>
  ${code}
</body>
</html>`;
}

export function buildNewTabWrapperHtml(code: string): string {
  const innerHtml = getExecutableHtml(code);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="referrer" content="no-referrer" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://cdn.tailwindcss.com https://code.jquery.com https://ajax.googleapis.com https://esm.sh; worker-src 'self' blob:; child-src 'self' blob:; frame-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; img-src 'self' data: blob: https:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'none';" />
  <title>Syntax Live Preview</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0c0d12; }
    iframe { width: 100%; height: 100%; border: 0; display: block; }
  </style>
</head>
<body>
  <iframe sandbox="allow-scripts allow-forms allow-modals" srcdoc="${escapeHtmlAttr(innerHtml)}" title="Syntax Live Preview"></iframe>
</body>
</html>`;
}

/**
 * Generates an isolated iframe runner that spawns a dedicated Blob Web Worker
 * by wrapping user code between static prefix/suffix strings (avoiding eval/new Function
 * so strict CSP without 'unsafe-eval' stays intact and while(true){} terminates cleanly).
 */
export function buildJsWorkerRunnerHtml(): string {
  const workerPrefix = [
    'var logs = [];',
    'function fmt(v) {',
    '  if (typeof v === "object" && v !== null) {',
    '    try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }',
    '  }',
    '  return String(v);',
    '}',
    'function push(prefix, args) {',
    '  if (logs.length >= 500) return;',
    '  var text = Array.prototype.slice.call(args).map(fmt).join(" ");',
    '  logs.push(prefix ? prefix + " " + text : text);',
    '}',
    'var syntaxConsole = {',
    '  log: function () { push("", arguments); },',
    '  info: function () { push("", arguments); },',
    '  warn: function () { push("[WARN]", arguments); },',
    '  error: function () { push("[ERROR]", arguments); }',
    '};',
    '(async function (console) {',
    '  "use strict";',
  ].join('\n');

  const workerSuffix = [
    '})(syntaxConsole)',
    '  .then(function (r) {',
    '    if (r !== undefined && logs.length < 500) logs.push("Return: " + fmt(r));',
    '    self.postMessage({ logs: logs, isError: false });',
    '  })',
    '  .catch(function (err) {',
    '    logs.push("Error: " + (err && err.message ? err.message : String(err)));',
    '    self.postMessage({ logs: logs, isError: true });',
    '  });',
  ].join('\n');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/></head>
<body>
<script>
(function() {
  var WORKER_PREFIX = ${JSON.stringify(workerPrefix)};
  var WORKER_SUFFIX = ${JSON.stringify(workerSuffix)};

  function sendResult(runId, logs, isError) {
    // Target origin is '*' because sandboxed srcdoc iframes have an opaque ('null') origin.
    window.parent.postMessage({
      type: '${SANDBOX_MESSAGE_TYPES.JS_RESULT}',
      runId: runId,
      logs: logs,
      isError: isError
    }, '*');
  }

  window.addEventListener('message', function(ev) {
    if (ev.source !== window.parent) return;
    if (!ev.data || ev.data.type !== '${SANDBOX_MESSAGE_TYPES.EXEC_JS}') return;

    var runId = ev.data.runId;
    var snippet = String(ev.data.code || '');

    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
      sendResult(runId, ['Error: Web Workers are unavailable in this browser environment.'], true);
      return;
    }

    var blobSource = WORKER_PREFIX + '\\n' + snippet + '\\n' + WORKER_SUFFIX;
    var blobUrl = URL.createObjectURL(new Blob([blobSource], { type: 'text/javascript' }));
    var worker;
    try {
      worker = new Worker(blobUrl);
    } catch (err) {
      URL.revokeObjectURL(blobUrl);
      sendResult(runId, ['Error: Failed to start isolated worker: ' + (err && err.message ? err.message : String(err))], true);
      return;
    }

    var settled = false;
    var timer = setTimeout(function() {
      if (!settled) {
        settled = true;
        worker.terminate();
        URL.revokeObjectURL(blobUrl);
        sendResult(runId, ['Error: Execution timed out after ${JS_RUNNER_TIMEOUT_MS}ms.'], true);
      }
    }, ${JS_RUNNER_TIMEOUT_MS});

    worker.onmessage = function(workerEv) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      var payload = workerEv.data || {};
      sendResult(runId, Array.isArray(payload.logs) ? payload.logs : [], Boolean(payload.isError));
    };

    worker.onerror = function(workerErr) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (workerErr && workerErr.preventDefault) {
        workerErr.preventDefault();
      }
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      sendResult(runId, ['Error: ' + (workerErr && workerErr.message ? workerErr.message : 'Script syntax or runtime error')], true);
    };
  });
})();
<${'/'}script>
</body>
</html>`;
}
