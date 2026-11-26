import { Dispatch, MutableRefObject, RefObject, SetStateAction, useCallback } from 'react';
import { AppSettings, ChatMessage, ChatSession, GeminiModelInfo } from '../types/chat';
import { StorageService } from '../services/storageService';
import { AddToastFn } from './useToasts';
import { useChatNotifications } from './chat/useChatNotifications';
import { useChatTurnExecutor } from './chat/useChatTurnExecutor';

export { computeTypewriterStep } from './chat/typewriterReveal';

interface UseChatStreamParams {
  sessions: ChatSession[];
  setSessions: Dispatch<SetStateAction<ChatSession[]>>;
  activeSessionId: string | null;
  setActiveSessionId: Dispatch<SetStateAction<string | null>>;
  activeSessionIdRef: MutableRefObject<string | null>;
  displayMessages: ChatMessage[];
  persistSessions: (nextSessions: ChatSession[]) => void;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  setAvailableModels?: Dispatch<SetStateAction<GeminiModelInfo[]>>;
  scrollContainerRef: RefObject<HTMLDivElement>;
  addToast: AddToastFn;
}

/**
 * Coordinates chat message submission, retries, editing, and assistant streaming
 * for the active conversation session.
 */
export function useChatStream({
  sessions: _sessions,
  setSessions,
  activeSessionId,
  setActiveSessionId,
  activeSessionIdRef,
  displayMessages,
  persistSessions,
  settings,
  settingsRef,
  setAndPersistSettings,
  availableModelsRef,
  setAvailableModels,
  scrollContainerRef,
  addToast,
}: UseChatStreamParams) {
  void _sessions;
  const handleModelResponseNotifications = useChatNotifications({
    availableModelsRef,
    setAvailableModels,
    settingsRef,
    setAndPersistSettings,
    addToast,
  });

  const { loadingSessionIds, thinkingSessionIds, executeChatTurn, stopChatTurn } =
    useChatTurnExecutor({
      setSessions,
      activeSessionIdRef,
      persistSessions,
      settings,
      scrollContainerRef,
      addToast,
      handleModelResponseNotifications,
    });

  const handleStopGenerating = useCallback(() => {
    const targetId = activeSessionIdRef.current;
    if (targetId) {
      stopChatTurn(targetId);
    }
  }, [activeSessionIdRef, stopChatTurn]);

  const ensureOnline = useCallback(
    (description: string): boolean => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        addToast('warning', 'No internet connection', description);
        return false;
      }
      return true;
    },
    [addToast]
  );

  const handleSendMessage = useCallback(
    async (text: string, images?: string[]) => {
      if (!text && (!images || images.length === 0)) return;
      if (!ensureOnline('You appear to be offline. Please check your connection.')) return;

      let targetSessionId = activeSessionId;
      if (targetSessionId && loadingSessionIds[targetSessionId]) return;
      const baseMessages = displayMessages;

      const userMessage: ChatMessage = {
        id: `msg_user_${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: Date.now(),
        images,
      };

      const newMessagesList = [...baseMessages, userMessage];

      if (!targetSessionId) {
        const newId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const title = text.length > 28 ? `${text.substring(0, 28)}...` : text || 'New conversation';

        const newSession: ChatSession = {
          id: newId,
          title,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: newMessagesList,
          model: settings.apiKey.trim() ? settings.selectedModel : 'Local onboarding',
        };

        activeSessionIdRef.current = newId;
        setSessions((prev) => {
          const updated = [newSession, ...prev];
          persistSessions(updated);
          return updated;
        });
        setActiveSessionId(newId);
        StorageService.setActiveSessionId(newId);
        targetSessionId = newId;
      } else {
        const existingId = targetSessionId;
        setSessions((prev) => {
          const targetSession = prev.find((s) => s.id === existingId);
          const remainingSessions = prev.filter((s) => s.id !== existingId);
          const updatedSession: ChatSession = targetSession
            ? { ...targetSession, updatedAt: Date.now(), messages: newMessagesList }
            : {
                id: existingId,
                title:
                  text.length > 28 ? `${text.substring(0, 28)}...` : text || 'New conversation',
                createdAt: Date.now(),
                updatedAt: Date.now(),
                messages: newMessagesList,
                model: settings.apiKey.trim() ? settings.selectedModel : 'Local onboarding',
              };
          const updated = [updatedSession, ...remainingSessions];
          persistSessions(updated);
          return updated;
        });
      }

      void executeChatTurn(targetSessionId, newMessagesList);
    },
    [
      activeSessionId,
      activeSessionIdRef,
      displayMessages,
      ensureOnline,
      executeChatTurn,
      loadingSessionIds,
      persistSessions,
      setActiveSessionId,
      setSessions,
      settings.apiKey,
      settings.selectedModel,
    ]
  );

  const handleRetryMessage = useCallback(
    async (errorMessageId: string) => {
      if (!activeSessionId || loadingSessionIds[activeSessionId]) return;
      if (!ensureOnline('Check your internet connection and click Retry.')) return;

      const errIndex = displayMessages.findIndex((m) => m.id === errorMessageId);
      if (errIndex === -1) return;

      const cleanHistory = displayMessages.slice(0, errIndex).filter((m) => !m.error);
      const lastUserMsg = [...cleanHistory].reverse().find((m) => m.role === 'user');
      if (!lastUserMsg) return;

      const targetSessionId = activeSessionId;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId ? { ...s, updatedAt: Date.now(), messages: cleanHistory } : s
        )
      );

      void executeChatTurn(targetSessionId, cleanHistory);
    },
    [
      activeSessionId,
      displayMessages,
      ensureOnline,
      executeChatTurn,
      loadingSessionIds,
      setSessions,
    ]
  );

  const handleEditMessage = useCallback(
    async (messageId: string, newContent: string) => {
      const trimmed = newContent.trim();
      if (!trimmed) return;
      if (!activeSessionId) return;
      if (!ensureOnline('You appear to be offline. Please check your connection.')) return;

      const msgIndex = displayMessages.findIndex((m) => m.id === messageId);
      if (msgIndex === -1) return;

      const targetMsg = displayMessages[msgIndex];
      if (targetMsg.content === trimmed) return;

      if (loadingSessionIds[activeSessionId]) {
        stopChatTurn(activeSessionId);
      }

      const previousMessages = displayMessages.slice(0, msgIndex);
      const updatedUserMsg: ChatMessage = {
        ...targetMsg,
        content: trimmed,
        timestamp: Date.now(),
      };

      const newMessagesList = [...previousMessages, updatedUserMsg];
      const targetSessionId = activeSessionId;

      setSessions((prev) => {
        const target = prev.find((s) => s.id === targetSessionId);
        const others = prev.filter((s) => s.id !== targetSessionId);
        if (target) {
          const updated = [
            { ...target, updatedAt: Date.now(), messages: newMessagesList },
            ...others,
          ];
          persistSessions(updated);
          return updated;
        }
        return prev;
      });

      await executeChatTurn(targetSessionId, newMessagesList);
    },
    [
      activeSessionId,
      displayMessages,
      ensureOnline,
      executeChatTurn,
      loadingSessionIds,
      persistSessions,
      setSessions,
      stopChatTurn,
    ]
  );

  return {
    loadingSessionIds,
    thinkingSessionIds,
    handleSendMessage,
    handleStopGenerating,
    handleRetryMessage,
    handleEditMessage,
  };
}
