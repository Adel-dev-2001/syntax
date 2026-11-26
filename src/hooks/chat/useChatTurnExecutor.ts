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
import {
  DEFAULT_FREE_MODELS,
  GeminiChatResponse,
  GeminiError,
  sendGeminiChat,
} from '../../services/geminiApi';
import { AppSettings, ChatMessage, ChatSession } from '../../types/chat';
import { AddToastFn } from '../useToasts';
import { buildSystemInstructionFromSettings } from './buildSystemInstruction';
import { createStreamSmoother } from './streamSmoother';
import { revealLocalMessageToSession } from './typewriterReveal';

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
 * while tracking per-session loading, thinking, and user-initiated cancellation.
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
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const activeTurnIdRef = useRef<Map<string, number>>(new Map());
  const turnSeqRef = useRef(0);

  useEffect(() => {
    const cleanups = activeCleanupsRef.current;
    const controllers = abortControllersRef.current;
    return () => {
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
      for (const cleanup of cleanups) {
        cleanup();
      }
      cleanups.clear();
    };
  }, []);

  const stopChatTurn = useCallback((sessionId: string) => {
    const controller = abortControllersRef.current.get(sessionId);
    if (controller) {
      controller.abort();
    }
  }, []);

  const executeChatTurn = useCallback(
    async (targetSessionId: string, historyMessages: ChatMessage[]) => {
      const priorController = abortControllersRef.current.get(targetSessionId);
      if (priorController) {
        priorController.abort();
      }

      const turnId = ++turnSeqRef.current;
      const abortController = new AbortController();
      activeTurnIdRef.current.set(targetSessionId, turnId);
      abortControllersRef.current.set(targetSessionId, abortController);
      const isCurrentTurn = () => activeTurnIdRef.current.get(targetSessionId) === turnId;

      setLoadingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));
      setThinkingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));

      const msgId = `msg_ai_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      const clearThinking = () => {
        if (!isCurrentTurn()) return;
        setThinkingSessionIds((prev) => {
          if (!prev[targetSessionId]) return prev;
          const copy = { ...prev };
          delete copy[targetSessionId];
          return copy;
        });
      };

      const upsertAssistantMessage = (
        content: string,
        modelName: string,
        isStreaming: boolean,
        persistToStorage: boolean,
        extra?: Partial<ChatMessage>
      ) => {
        if (!isCurrentTurn()) return;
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

        if (activeSessionIdRef.current === targetSessionId && scrollContainerRef.current) {
          const el = scrollContainerRef.current;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 220) {
            el.scrollTop = el.scrollHeight;
          }
        }
      };

      const smoother = createStreamSmoother({
        targetSessionId,
        initialModel: settings.selectedModel || FALLBACK_MODEL_ID,
        activeSessionIdRef,
        signal: abortController.signal,
        registerCleanup: (fn) => {
          activeCleanupsRef.current.add(fn);
          return () => activeCleanupsRef.current.delete(fn);
        },
        upsertMessage: upsertAssistantMessage,
      });

      const handleLiveToken = (accumulatedText: string, activeModelId: string) => {
        if (abortController.signal.aborted || !isCurrentTurn()) return;
        clearThinking();
        smoother.pushText(accumulatedText, activeModelId);
      };

      try {
        const response = await sendGeminiChat({
          apiKey: settings.apiKey,
          model: settings.selectedModel,
          messages: historyMessages,
          systemInstruction: buildSystemInstructionFromSettings(settings),
          temperature: settings.temperature,
          stream: settings.streamResponse !== false,
          signal: abortController.signal,
          onToken: handleLiveToken,
        });

        if (abortController.signal.aborted || !isCurrentTurn()) {
          smoother.stopAndKeepPartial();
          return;
        }

        clearThinking();
        handleModelResponseNotifications(response);

        const finalModel = response.modelUsed || settings.selectedModel || FALLBACK_MODEL_ID;

        if (smoother.hasBubble()) {
          await smoother.finish(response.text, finalModel, {
            latencyMs: response.latencyMs,
            tokensEstimated: response.estimatedTokens,
          });
        } else {
          await revealLocalMessageToSession({
            targetSessionId,
            msgId,
            historyMessages,
            fullText: response.text,
            modelName: finalModel,
            latencyMs: response.latencyMs,
            estimatedTokens: response.estimatedTokens,
            setSessions,
            persistSessions,
            activeSessionIdRef,
            scrollContainerRef,
            signal: abortController.signal,
            registerCleanup: (fn) => {
              activeCleanupsRef.current.add(fn);
              return () => activeCleanupsRef.current.delete(fn);
            },
          });
        }
      } catch (err: unknown) {
        const isUserAbort =
          (err instanceof GeminiError && err.kind === 'aborted') || abortController.signal.aborted;
        clearThinking();

        if (isUserAbort) {
          if (isCurrentTurn()) {
            smoother.stopAndKeepPartial();
          } else {
            smoother.dispose();
          }
          return;
        }

        smoother.dispose();
        if (!isCurrentTurn()) return;

        const errMessage =
          err instanceof Error ? err.message : 'Unable to connect to Google Gemini servers.';
        const errorKind = err instanceof GeminiError ? err.kind : 'server';
        addToast('warning', 'Request failed', errMessage);

        if (smoother.hasBubble()) {
          const partialText = smoother.getTargetText();
          upsertAssistantMessage(partialText, smoother.getLatestModel(), false, true, {
            latencyMs: 0,
            tokensEstimated: Math.round(partialText.length / 4),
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
        smoother.dispose();
        if (abortControllersRef.current.get(targetSessionId) === abortController) {
          abortControllersRef.current.delete(targetSessionId);
        }
        if (isCurrentTurn()) {
          clearThinking();
          setLoadingSessionIds((prev) => {
            if (!prev[targetSessionId]) return prev;
            const copy = { ...prev };
            delete copy[targetSessionId];
            return copy;
          });
        }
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

  return { loadingSessionIds, thinkingSessionIds, executeChatTurn, stopChatTurn };
}
