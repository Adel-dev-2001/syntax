import {
  Dispatch,
  MutableRefObject,
  RefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { DEFAULT_FREE_MODELS, GeminiError, sendGeminiChat } from '../../services/geminiApi';
import { AppSettings, ChatMessage, ChatSession } from '../../types/chat';
import { AddToastFn } from '../useToasts';
import { GeminiChatResponse } from '../../services/geminiApi';
import { buildSystemInstructionFromSettings } from './buildSystemInstruction';
import { computeTypewriterStep, revealLocalMessageToSession } from './typewriterReveal';

const FALLBACK_MODEL_ID = DEFAULT_FREE_MODELS[0]?.id || 'gemini-3.5-flash-lite';

interface UseChatTurnExecutorParams {
  setSessions: Dispatch<SetStateAction<ChatSession[]>>;
  activeSessionIdRef: MutableRefObject<string | null>;
  persistSessions: (nextSessions: ChatSession[]) => void;
  settings: AppSettings;
  scrollContainerRef: RefObject<HTMLDivElement>;
  addToast: AddToastFn;
  handleModelResponseNotifications: (response: GeminiChatResponse) => void;
}

/**
 * Executes a single assistant response turn (streaming SSE or local fallback)
 * while tracking per-session loading and thinking states.
 */
export function useChatTurnExecutor({
  setSessions,
  activeSessionIdRef,
  persistSessions,
  settings,
  scrollContainerRef,
  addToast,
  handleModelResponseNotifications,
}: UseChatTurnExecutorParams) {
  const [loadingSessionIds, setLoadingSessionIds] = useState<Record<string, boolean>>({});
  const [thinkingSessionIds, setThinkingSessionIds] = useState<Record<string, boolean>>({});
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

  const executeChatTurn = useCallback(
    async (targetSessionId: string, historyMessages: ChatMessage[]) => {
      setLoadingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));
      setThinkingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));

      const msgId = `msg_ai_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      let hasCreatedStreamBubble = false;
      let targetStreamText = '';
      let displayedLength = 0;
      let latestStreamModel = settings.selectedModel || FALLBACK_MODEL_ID;
      let streamCompleted = false;
      let finalExtra: Partial<ChatMessage> | undefined;
      let streamIntervalId: ReturnType<typeof setInterval> | null = null;
      let drainResolve: (() => void) | null = null;
      let removeVisibilityListener: (() => void) | null = null;

      const clearThinking = () => {
        setThinkingSessionIds((prev) => {
          if (!prev[targetSessionId]) return prev;
          const copy = { ...prev };
          delete copy[targetSessionId];
          return copy;
        });
      };

      const stopSmoother = () => {
        activeCleanupsRef.current.delete(stopSmoother);
        if (streamIntervalId) {
          clearInterval(streamIntervalId);
          streamIntervalId = null;
        }
        if (removeVisibilityListener) {
          removeVisibilityListener();
          removeVisibilityListener = null;
        }
        if (drainResolve) {
          const resolveFn = drainResolve;
          drainResolve = null;
          resolveFn();
        }
      };

      const upsertAssistantMessage = (
        content: string,
        modelName: string,
        isStreaming: boolean,
        persistToStorage: boolean,
        extra?: Partial<ChatMessage>
      ) => {
        setSessions((prev) => {
          const updated = prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            const exists = s.messages.some((m) => m.id === msgId);
            const nextMessages = exists
              ? s.messages.map((m) =>
                  m.id === msgId ? { ...m, content, model: modelName, isStreaming, ...extra } : m
                )
              : [
                  ...historyMessages,
                  {
                    id: msgId,
                    role: 'assistant' as const,
                    content,
                    timestamp: Date.now(),
                    model: modelName,
                    isStreaming,
                    ...extra,
                  },
                ];
            return {
              ...s,
              updatedAt: Date.now(),
              model: persistToStorage ? modelName : s.model,
              messages: nextMessages,
            };
          });

          if (persistToStorage) {
            persistSessions(updated);
          }
          return updated;
        });

        hasCreatedStreamBubble = true;

        if (activeSessionIdRef.current === targetSessionId && scrollContainerRef.current) {
          const el = scrollContainerRef.current;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 220) {
            el.scrollTop = el.scrollHeight;
          }
        }
      };

      const flushAndFinishStream = () => {
        displayedLength = targetStreamText.length;
        upsertAssistantMessage(targetStreamText, latestStreamModel, false, true, finalExtra);
        stopSmoother();
      };

      const startSmootherLoop = () => {
        if (streamIntervalId) return;
        activeCleanupsRef.current.add(stopSmoother);

        if (typeof document !== 'undefined') {
          const onVisChange = () => {
            if (document.hidden && streamCompleted) {
              flushAndFinishStream();
            }
          };
          document.addEventListener('visibilitychange', onVisChange);
          removeVisibilityListener = () =>
            document.removeEventListener('visibilitychange', onVisChange);
        }

        streamIntervalId = setInterval(() => {
          const isViewed = activeSessionIdRef.current === targetSessionId;
          const isHidden = typeof document !== 'undefined' && document.hidden;

          if (!isViewed || isHidden) {
            if (streamCompleted) {
              flushAndFinishStream();
            } else if (displayedLength < targetStreamText.length) {
              displayedLength = targetStreamText.length;
              upsertAssistantMessage(targetStreamText, latestStreamModel, true, false);
            }
            return;
          }

          const remaining = targetStreamText.length - displayedLength;
          if (remaining > 0) {
            const step = computeTypewriterStep(remaining, streamCompleted);
            displayedLength = Math.min(targetStreamText.length, displayedLength + step);
            const doneAll = streamCompleted && displayedLength >= targetStreamText.length;
            upsertAssistantMessage(
              targetStreamText.slice(0, displayedLength),
              latestStreamModel,
              !doneAll,
              doneAll,
              doneAll ? finalExtra : undefined
            );
            if (doneAll) {
              stopSmoother();
            }
          } else if (streamCompleted) {
            flushAndFinishStream();
          }
        }, 16);
      };

      const handleLiveToken = (accumulatedText: string, activeModelId: string) => {
        clearThinking();
        targetStreamText = accumulatedText;
        latestStreamModel = activeModelId;

        if (!hasCreatedStreamBubble) {
          const initialChars = Math.min(2, targetStreamText.length);
          displayedLength = initialChars;
          upsertAssistantMessage(
            targetStreamText.slice(0, displayedLength),
            latestStreamModel,
            true,
            false
          );
          startSmootherLoop();
        }
      };

      try {
        const explicitModel = settings.preferredModelId?.trim() || '';
        const targetModel = explicitModel || settings.selectedModel;
        const response = await sendGeminiChat({
          apiKey: settings.apiKey,
          model: targetModel,
          messages: historyMessages,
          systemInstruction: buildSystemInstructionFromSettings(settings),
          temperature: settings.temperature,
          pinnedModel: Boolean(explicitModel),
          stream: settings.streamResponse !== false,
          onToken: handleLiveToken,
        });

        clearThinking();
        handleModelResponseNotifications(response);

        const finalModel = response.modelUsed || settings.selectedModel || FALLBACK_MODEL_ID;
        const fallbackExtra: Partial<ChatMessage> =
          response.switchedFrom &&
          response.switchedReason &&
          response.switchedReason !== 'recovered'
            ? { switchedFrom: response.switchedFrom, switchedReason: response.switchedReason }
            : {};

        if (hasCreatedStreamBubble) {
          targetStreamText = response.text;
          latestStreamModel = finalModel;
          finalExtra = {
            latencyMs: response.latencyMs,
            tokensEstimated: response.estimatedTokens,
            ...fallbackExtra,
          };

          const isViewed = activeSessionIdRef.current === targetSessionId;
          const isHidden = typeof document !== 'undefined' && document.hidden;

          if (!isViewed || isHidden || displayedLength >= targetStreamText.length) {
            flushAndFinishStream();
          } else {
            streamCompleted = true;
            await new Promise<void>((resolve) => {
              drainResolve = resolve;
            });
          }
        } else {
          await revealLocalMessageToSession({
            targetSessionId,
            msgId,
            historyMessages,
            fullText: response.text,
            modelName: finalModel,
            latencyMs: response.latencyMs,
            estimatedTokens: response.estimatedTokens,
            extra: fallbackExtra,
            setSessions,
            persistSessions,
            activeSessionIdRef,
            scrollContainerRef,
            registerCleanup: (fn) => {
              activeCleanupsRef.current.add(fn);
              return () => activeCleanupsRef.current.delete(fn);
            },
          });
        }
      } catch (err: unknown) {
        stopSmoother();
        clearThinking();

        const errMessage =
          err instanceof Error ? err.message : 'Unable to connect to Google Gemini servers.';
        const errorKind = err instanceof GeminiError ? err.kind : 'server';
        addToast('warning', 'Request failed', errMessage);

        if (hasCreatedStreamBubble) {
          upsertAssistantMessage(targetStreamText, latestStreamModel, false, true, {
            latencyMs: 0,
            tokensEstimated: Math.round(targetStreamText.length / 4),
            interruptedReason: errMessage,
          });
        } else {
          upsertAssistantMessage(
            errMessage,
            settings.selectedModel || FALLBACK_MODEL_ID,
            false,
            false,
            {
              latencyMs: 0,
              tokensEstimated: 0,
              error: true,
              errorKind,
            }
          );
        }
      } finally {
        stopSmoother();
        clearThinking();
        setLoadingSessionIds((prev) => {
          if (!prev[targetSessionId]) return prev;
          const copy = { ...prev };
          delete copy[targetSessionId];
          return copy;
        });
      }
    },
    [
      activeSessionIdRef,
      addToast,
      handleModelResponseNotifications,
      persistSessions,
      scrollContainerRef,
      setSessions,
      settings,
    ]
  );

  return { loadingSessionIds, thinkingSessionIds, executeChatTurn };
}
