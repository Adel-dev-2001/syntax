import React, { useState, useRef, useEffect, useMemo } from 'react';
import { logger } from '../services/logger';
import {
  LANGUAGE_EXTENSIONS,
  NON_RUNNABLE_LANGUAGES,
  RunOutput,
  SANDBOX_MESSAGE_TYPES,
  ViewTab,
} from './codeblock/constants';
import { buildNewTabWrapperHtml, getExecutableHtml } from './codeblock/sandboxHtml';
import { useSandboxRunner } from './codeblock/useSandboxRunner';
import { PreviewFrame } from './codeblock/PreviewFrame';
import { CodeBlockToolbar } from './codeblock/CodeBlockToolbar';

interface CodeBlockProps {
  language: string;
  code: string;
  isStreaming?: boolean;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ language, code, isStreaming = false }) => {
  const [activeTab, setActiveTab] = useState<ViewTab>('code');
  const [copied, setCopied] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [output, setOutput] = useState<RunOutput | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fullscreenIframeRef = useRef<HTMLIFrameElement>(null);
  const mountedRef = useRef(true);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { executeSandboxedJavaScript } = useSandboxRunner();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    };
  }, []);

  const scheduleIframeFocus = (delayMs: number) => {
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      (isFullscreen ? fullscreenIframeRef.current : iframeRef.current)?.focus();
    }, delayMs);
  };

  const cleanLang = (language || '').toLowerCase().trim();

  const isInteractiveApp = useMemo(() => {
    if (NON_RUNNABLE_LANGUAGES.has(cleanLang)) return false;
    if (cleanLang === 'html' || cleanLang === 'svg') return true;
    if (/<!doctype\s+html/i.test(code) || /<html[\s>]/i.test(code)) return true;
    if (code.includes('<canvas') && (code.includes('<script') || code.includes('getContext('))) {
      return true;
    }
    return false;
  }, [cleanLang, code]);

  const isRunnableScript = useMemo(() => {
    if (isInteractiveApp) return false;
    if (cleanLang === 'javascript' || cleanLang === 'js') {
      if (
        code.includes('require(') ||
        code.includes('import express') ||
        code.includes("from 'react'")
      ) {
        return false;
      }
      return true;
    }
    return false;
  }, [isInteractiveApp, cleanLang, code]);

  const canRun = isInteractiveApp || isRunnableScript;

  const executableHtml = useMemo(
    () => (isInteractiveApp ? getExecutableHtml(code) : ''),
    [isInteractiveApp, code]
  );

  useEffect(() => {
    if (activeTab === 'preview' && isInteractiveApp) {
      const target = isFullscreen ? fullscreenIframeRef.current : iframeRef.current;
      if (target) {
        if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
        focusTimerRef.current = setTimeout(() => {
          target.focus();
        }, 100);
      }
    }
  }, [activeTab, refreshKey, isInteractiveApp, isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
        setIsPaused(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      const fromInline =
        iframeRef.current?.contentWindow && e.source === iframeRef.current.contentWindow;
      const fromFullscreen =
        fullscreenIframeRef.current?.contentWindow &&
        e.source === fullscreenIframeRef.current.contentWindow;
      if (!fromInline && !fromFullscreen) return;

      const msgType =
        e.data && typeof e.data === 'object' ? (e.data as { type?: unknown }).type : null;
      if (msgType === SANDBOX_MESSAGE_TYPES.EXIT_FULLSCREEN) {
        setIsFullscreen(false);
        setIsPaused(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopied(false);
      }, 2000);
    } catch (err: unknown) {
      logger.error('Failed to copy code:', err instanceof Error ? err.message : err);
    }
  };

  const handleDownload = () => {
    try {
      const ext = LANGUAGE_EXTENSIONS[cleanLang] || 'txt';
      const filename = ext === 'Dockerfile' ? 'Dockerfile' : `syntax-snippet.${ext}`;
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      logger.error('Failed to download code snippet:', err instanceof Error ? err.message : err);
    }
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    const msg = {
      type: next ? SANDBOX_MESSAGE_TYPES.PAUSE : SANDBOX_MESSAGE_TYPES.RESUME,
    };
    // Target origin is '*' because sandboxed srcdoc iframes have an opaque ('null') origin.
    const activeIframe = isFullscreen ? fullscreenIframeRef.current : iframeRef.current;
    activeIframe?.contentWindow?.postMessage(msg, '*');
  };

  const handleSetFullscreen = (next: boolean) => {
    setIsFullscreen(next);
    setIsPaused(false);
  };

  const handleOpenNewTab = () => {
    try {
      const wrapperHtml = buildNewTabWrapperHtml(code);
      const blob = new Blob([wrapperHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: unknown) {
      logger.error('Failed to open preview in new tab:', err instanceof Error ? err.message : err);
    }
  };

  const executeJsSnippet = async () => {
    if (isRunning) return;
    setIsRunning(true);
    const startTime = performance.now();
    try {
      const result = await executeSandboxedJavaScript(code);
      if (!mountedRef.current) return;
      const durationMs = Math.round((performance.now() - startTime) * 10) / 10;
      setOutput({
        text:
          result.logs.length > 0 ? result.logs.join('\n') : '[Execution completed with no output]',
        isError: result.isError,
        durationMs,
      });
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setOutput({
        text: `Error: ${err instanceof Error ? err.message : 'Execution failed'}`,
        isError: true,
        durationMs: Math.round(performance.now() - startTime),
      });
    } finally {
      if (mountedRef.current) {
        setIsRunning(false);
        setActiveTab('preview');
      }
    }
  };

  const handleSwitchToRun = async () => {
    if (activeTab === 'preview' || isRunning) return;
    setIsPaused(false);

    if (isInteractiveApp) {
      setActiveTab('preview');
      setRefreshKey((k) => k + 1);
      scheduleIframeFocus(100);
      return;
    }

    if (isRunnableScript) {
      await executeJsSnippet();
    }
  };

  const handleRestart = () => {
    if (isRunning) return;
    setRefreshKey((k) => k + 1);
    setIsPaused(false);
    if (isRunnableScript) {
      void executeJsSnippet();
    } else {
      scheduleIframeFocus(50);
    }
  };

  return (
    <div
      dir="ltr"
      className="my-3 w-full rounded-2xl overflow-hidden bg-[#161720] shadow-lg shadow-black/5 dark:shadow-[0_4px_30px_rgba(0,0,0,0.5),0_0_25px_rgba(99,102,241,0.06)] select-text font-mono text-xs text-left transition-all"
    >
      <CodeBlockToolbar
        cleanLang={cleanLang}
        canRun={canRun}
        isStreaming={isStreaming}
        isInteractiveApp={isInteractiveApp}
        activeTab={activeTab}
        isRunning={isRunning}
        isPaused={isPaused}
        copied={copied}
        onSelectCodeTab={() => setActiveTab('code')}
        onSelectRunTab={() => void handleSwitchToRun()}
        onRestart={handleRestart}
        onTogglePause={handleTogglePause}
        onFullscreen={() => handleSetFullscreen(true)}
        onOpenNewTab={handleOpenNewTab}
        onDownload={handleDownload}
        onCopy={() => void handleCopy()}
      />

      {(!canRun || activeTab === 'code') && (
        <div className="p-4 overflow-x-auto text-[13px] leading-relaxed text-[#e6edf3] font-mono">
          <div className="flex min-w-full">
            <div
              className="pr-3.5 mr-3.5 text-right select-none text-zinc-600 dark:text-zinc-600 font-mono text-xs border-r border-white/10 flex flex-col flex-shrink-0"
              aria-hidden="true"
            >
              {code.split('\n').map((_, i) => (
                <span key={i} className="h-[21px] leading-[21px]">
                  {i + 1}
                </span>
              ))}
            </div>

            <pre className="flex-1 font-mono font-normal overflow-visible m-0 p-0 text-[13px] leading-[21px]">
              <code className="block leading-[21px]">{code}</code>
            </pre>
          </div>
        </div>
      )}

      {canRun && activeTab === 'preview' && (
        <PreviewFrame
          isInteractiveApp={isInteractiveApp}
          cleanLang={cleanLang}
          executableHtml={executableHtml}
          refreshKey={refreshKey}
          isPaused={isPaused}
          isFullscreen={isFullscreen}
          output={output}
          iframeRef={iframeRef}
          fullscreenIframeRef={fullscreenIframeRef}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onOpenNewTab={handleOpenNewTab}
          onExitFullscreen={() => handleSetFullscreen(false)}
        />
      )}
    </div>
  );
};
