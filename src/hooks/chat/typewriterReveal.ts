import { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import { ChatMessage, ChatSession } from '../../types/chat';

/**
 * Computes how many characters to advance on a 16ms (~60fps) tick so streamed
 * SSE bursts glide smoothly like natural typing while long code blocks still catch up.
 */
export function computeTypewriterStep(remainingChars: number, isStreamComplete: boolean): number {
  if (remainingChars <= 0) return 0;
  if (isStreamComplete) {
    return Math.min(18, Math.max(2, Math.ceil(remainingChars / 14)));
  }
  return Math.min(6, Math.max(1, Math.ceil(remainingChars / 20)));
}

interface RevealLocalMessageParams {
  targetSessionId: string;
  msgId: string;
  historyMessages: ChatMessage[];
  fullText: string;
  modelName: string;
  latencyMs?: number;
  estimatedTokens?: number;
  setSessions: Dispatch<SetStateAction<ChatSession[]>>;
  persistSessions: (nextSessions: ChatSession[]) => void;
  activeSessionIdRef: MutableRefObject<string | null>;
  scrollContainerRef: RefObject<HTMLDivElement>;
  signal?: AbortSignal;
  registerCleanup?: (cleanup: () => void) => () => void;
}

/**
 * Smooth progressive typewriter reveal for non-streamed / local onboarding replies.
 */
export async function revealLocalMessageToSession({
  targetSessionId,
  msgId,
  historyMessages,
  fullText,
  modelName,
  latencyMs,
  estimatedTokens,
  setSessions,
  persistSessions,
  activeSessionIdRef,
  scrollContainerRef,
  signal,
  registerCleanup,
}: RevealLocalMessageParams): Promise<void> {
  if (signal?.aborted) return;
  const initialAssistantMsg: ChatMessage = {
    id: msgId,
    role: 'assistant',
    content: '',
    timestamp: Date.now(),
    model: modelName,
    latencyMs,
    tokensEstimated: estimatedTokens,
    isStreaming: true,
  };

  setSessions((prev) => {
    const target = prev.find((s) => s.id === targetSessionId);
    const others = prev.filter((s) => s.id !== targetSessionId);
    if (target) {
      return [
        {
          ...target,
          updatedAt: Date.now(),
          messages: [...historyMessages, initialAssistantMsg],
        },
        ...others,
      ];
    }
    return prev;
  });

  const isCurrentlyViewed = activeSessionIdRef.current === targetSessionId;
  const isTabHidden = typeof document !== 'undefined' && document.hidden;

  const commitFinalContent = () => {
    setSessions((prev) => {
      const updated = prev.map((s) =>
        s.id === targetSessionId
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === msgId ? { ...m, content: fullText, isStreaming: false } : m
              ),
            }
          : s
      );
      persistSessions(updated);
      return updated;
    });
  };

  if (!isCurrentlyViewed || isTabHidden) {
    commitFinalContent();
    return;
  }

  const totalChars = fullText.length;
  let charIndex = 0;

  await new Promise<void>((resolve) => {
    let settled = false;
    let unregisterCleanup: (() => void) | undefined;

    const cleanupTimers = () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      signal?.removeEventListener('abort', handleAbort);
      unregisterCleanup?.();
      unregisterCleanup = undefined;
    };

    const settle = () => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      resolve();
    };

    const handleAbort = () => {
      const partialText = fullText.slice(0, charIndex);
      setSessions((prev) => {
        const updated = prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                messages: partialText
                  ? s.messages.map((m) =>
                      m.id === msgId ? { ...m, content: partialText, isStreaming: false } : m
                    )
                  : s.messages.filter((m) => m.id !== msgId),
              }
            : s
        );
        persistSessions(updated);
        return updated;
      });
      settle();
    };

    const finishImmediately = () => {
      commitFinalContent();
      settle();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        finishImmediately();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    signal?.addEventListener('abort', handleAbort, { once: true });

    const intervalId = setInterval(() => {
      if (activeSessionIdRef.current !== targetSessionId || document.hidden) {
        finishImmediately();
        return;
      }

      const step = computeTypewriterStep(totalChars - charIndex, true);
      charIndex = Math.min(totalChars, charIndex + step);
      const currentSlice = fullText.slice(0, charIndex);
      const isDone = charIndex >= totalChars;

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === msgId ? { ...m, content: currentSlice, isStreaming: !isDone } : m
                ),
              }
            : s
        )
      );

      if (activeSessionIdRef.current === targetSessionId && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }

      if (isDone) {
        setSessions((prev) => {
          persistSessions(prev);
          return prev;
        });
        settle();
      }
    }, 16);

    unregisterCleanup = registerCleanup?.(settle);
  });
}
