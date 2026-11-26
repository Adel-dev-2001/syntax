import { MutableRefObject } from 'react';
import { ChatMessage } from '../../types/chat';
import { computeTypewriterStep } from './typewriterReveal';

interface CreateStreamSmootherParams {
  targetSessionId: string;
  initialModel: string;
  activeSessionIdRef: MutableRefObject<string | null>;
  signal: AbortSignal;
  registerCleanup: (cleanup: () => void) => () => void;
  upsertMessage: (
    content: string,
    modelName: string,
    isStreaming: boolean,
    persistToStorage: boolean,
    extra?: Partial<ChatMessage>
  ) => void;
}

export interface StreamSmoother {
  pushText: (accumulatedText: string, modelId: string) => void;
  finish: (finalText: string, finalModel: string, extra?: Partial<ChatMessage>) => Promise<void>;
  stopAndKeepPartial: () => void;
  dispose: () => void;
  hasBubble: () => boolean;
  getLatestModel: () => string;
  getTargetText: () => string;
}

/**
 * Smoothly paces streamed SSE text at ~60fps while supporting instant user cancellation
 * that freezes output cleanly at the current character position.
 */
export function createStreamSmoother({
  targetSessionId,
  initialModel,
  activeSessionIdRef,
  signal,
  registerCleanup,
  upsertMessage,
}: CreateStreamSmootherParams): StreamSmoother {
  let hasCreatedBubble = false;
  let targetText = '';
  let displayedLength = 0;
  let latestModel = initialModel;
  let completed = false;
  let finalExtra: Partial<ChatMessage> | undefined;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let drainResolve: (() => void) | null = null;
  let removeVisibilityListener: (() => void) | null = null;
  let unregisterCleanup: (() => void) | null = null;
  let frozenPartial = false;

  const dispose = () => {
    unregisterCleanup?.();
    unregisterCleanup = null;
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (removeVisibilityListener) {
      removeVisibilityListener();
      removeVisibilityListener = null;
    }
    signal.removeEventListener('abort', handleAbort);
    if (drainResolve) {
      const resolveFn = drainResolve;
      drainResolve = null;
      resolveFn();
    }
  };

  const flushAndFinish = () => {
    displayedLength = targetText.length;
    upsertMessage(targetText, latestModel, false, true, finalExtra);
    dispose();
  };

  const stopAndKeepPartial = () => {
    if (frozenPartial) return;
    frozenPartial = true;
    const hadBubble = hasCreatedBubble;
    const partial = targetText.slice(0, displayedLength) || targetText;
    dispose();
    if (hadBubble && partial) {
      upsertMessage(partial, latestModel, false, true);
    }
  };

  const handleAbort = () => {
    stopAndKeepPartial();
  };

  const startLoop = () => {
    if (intervalId) return;
    unregisterCleanup = registerCleanup(dispose);
    signal.addEventListener('abort', handleAbort, { once: true });

    if (typeof document !== 'undefined') {
      const onVisChange = () => {
        if (document.hidden && completed) {
          flushAndFinish();
        }
      };
      document.addEventListener('visibilitychange', onVisChange);
      removeVisibilityListener = () =>
        document.removeEventListener('visibilitychange', onVisChange);
    }

    intervalId = setInterval(() => {
      if (signal.aborted) {
        stopAndKeepPartial();
        return;
      }
      const isViewed = activeSessionIdRef.current === targetSessionId;
      const isHidden = typeof document !== 'undefined' && document.hidden;

      if (!isViewed || isHidden) {
        if (completed) {
          flushAndFinish();
        } else if (displayedLength < targetText.length) {
          displayedLength = targetText.length;
          upsertMessage(targetText, latestModel, true, false);
        }
        return;
      }

      const remaining = targetText.length - displayedLength;
      if (remaining > 0) {
        const step = computeTypewriterStep(remaining, completed);
        displayedLength = Math.min(targetText.length, displayedLength + step);
        const doneAll = completed && displayedLength >= targetText.length;
        upsertMessage(
          targetText.slice(0, displayedLength),
          latestModel,
          !doneAll,
          doneAll,
          doneAll ? finalExtra : undefined
        );
        if (doneAll) {
          dispose();
        }
      } else if (completed) {
        flushAndFinish();
      }
    }, 16);
  };

  return {
    pushText(accumulatedText: string, modelId: string) {
      if (signal.aborted || frozenPartial) return;
      targetText = accumulatedText;
      latestModel = modelId;
      if (!hasCreatedBubble) {
        hasCreatedBubble = true;
        displayedLength = Math.min(2, targetText.length);
        upsertMessage(targetText.slice(0, displayedLength), latestModel, true, false);
        startLoop();
      }
    },
    async finish(finalText: string, finalModel: string, extra?: Partial<ChatMessage>) {
      if (signal.aborted || frozenPartial) {
        stopAndKeepPartial();
        return;
      }
      targetText = finalText;
      latestModel = finalModel;
      finalExtra = extra;

      const isViewed = activeSessionIdRef.current === targetSessionId;
      const isHidden = typeof document !== 'undefined' && document.hidden;

      if (!isViewed || isHidden || displayedLength >= targetText.length) {
        flushAndFinish();
        return;
      }
      completed = true;
      await new Promise<void>((resolve) => {
        drainResolve = resolve;
      });
    },
    stopAndKeepPartial,
    dispose,
    hasBubble: () => hasCreatedBubble,
    getLatestModel: () => latestModel,
    getTargetText: () => targetText,
  };
}
