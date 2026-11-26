import { useCallback, useEffect, useRef } from 'react';
import { JS_RUNNER_TIMEOUT_MS, SANDBOX_MESSAGE_TYPES } from './constants';
import { buildJsWorkerRunnerHtml } from './sandboxHtml';

export interface SandboxExecutionResult {
  logs: string[];
  isError: boolean;
}

export function useSandboxRunner() {
  const activeCleanupsRef = useRef<Set<() => void>>(new Set());

  useEffect(() => {
    const cleanups = activeCleanupsRef.current;
    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
      cleanups.clear();
    };
  }, []);

  const executeSandboxedJavaScript = useCallback(
    (snippet: string): Promise<SandboxExecutionResult> => {
      return new Promise((resolve) => {
        const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const runnerIframe = document.createElement('iframe');
        runnerIframe.setAttribute('sandbox', 'allow-scripts');
        runnerIframe.style.display = 'none';
        runnerIframe.setAttribute('aria-hidden', 'true');

        let settled = false;

        const cleanup = () => {
          activeCleanupsRef.current.delete(abortOnUnmount);
          window.removeEventListener('message', handleRunnerMessage);
          clearTimeout(fallbackTimer);
          if (document.body.contains(runnerIframe)) {
            document.body.removeChild(runnerIframe);
          }
        };

        const abortOnUnmount = () => {
          if (!settled) {
            settled = true;
            cleanup();
            resolve({ logs: [], isError: false });
          }
        };

        // Defensive ceiling slightly above the iframe's internal worker timeout.
        const fallbackTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanup();
            resolve({
              logs: [`Error: Execution timed out after ${JS_RUNNER_TIMEOUT_MS}ms.`],
              isError: true,
            });
          }
        }, JS_RUNNER_TIMEOUT_MS + 750);

        const handleRunnerMessage = (event: MessageEvent) => {
          if (event.source !== runnerIframe.contentWindow) return;
          const payload = event.data as
            { type?: string; runId?: string; logs?: unknown; isError?: unknown } | undefined;
          if (
            !payload ||
            payload.type !== SANDBOX_MESSAGE_TYPES.JS_RESULT ||
            payload.runId !== runId
          ) {
            return;
          }

          if (!settled) {
            settled = true;
            cleanup();
            resolve({
              logs: Array.isArray(payload.logs) ? (payload.logs as string[]) : [],
              isError: Boolean(payload.isError),
            });
          }
        };

        activeCleanupsRef.current.add(abortOnUnmount);
        window.addEventListener('message', handleRunnerMessage);
        runnerIframe.srcdoc = buildJsWorkerRunnerHtml();

        runnerIframe.onload = () => {
          // Target origin is '*' because sandboxed srcdoc iframes have an opaque ('null') origin.
          runnerIframe.contentWindow?.postMessage(
            { type: SANDBOX_MESSAGE_TYPES.EXEC_JS, runId, code: snippet },
            '*'
          );
        };

        document.body.appendChild(runnerIframe);
      });
    },
    []
  );

  return { executeSandboxedJavaScript };
}
