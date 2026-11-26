import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatMessage, ChatSession } from '../types/chat';
import { StorageService } from '../services/storageService';
import { safeStorage } from '../services/safeStorage';
import { STORAGE_KEYS } from '../services/storageKeys';
import { AddToastFn } from './useToasts';

const EMPTY_MESSAGES: ChatMessage[] = [];

function loadInitialSessions(): {
  sessions: ChatSession[];
  activeSessionId: string | null;
} {
  const validSessions = StorageService.getSessions();

  let activeSessionId: string | null = null;
  if (validSessions.length > 0) {
    const storedActiveId = StorageService.getActiveSessionId();
    const exists = validSessions.find((s) => s.id === storedActiveId);
    activeSessionId = exists ? exists.id : null;
  }

  return { sessions: validSessions, activeSessionId };
}

export function useSessions(addToast: AddToastFn) {
  const [initialData] = useState(loadInitialSessions);
  const [sessions, setSessions] = useState<ChatSession[]>(initialData.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialData.activeSessionId
  );
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  const lastQuotaToastAtRef = useRef<number>(0);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    const saved = safeStorage.get(STORAGE_KEYS.SIDEBAR_STATE, 'local');
    if (saved !== null) {
      return saved === 'true';
    }
    return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
  });

  const persistSessions = useCallback(
    (nextSessions: ChatSession[]) => {
      const result = StorageService.saveSessions(nextSessions);
      if (!result.ok && result.quotaExceeded) {
        const now = Date.now();
        if (now - lastQuotaToastAtRef.current > 4000) {
          lastQuotaToastAtRef.current = now;
          queueMicrotask(() => {
            addToast(
              'warning',
              'Browser storage full',
              'Conversation history exceeded storage limits. Remove large images or delete older chats.'
            );
          });
        }
      }
      return result;
    },
    [addToast]
  );

  const activeSession = activeSessionId
    ? sessions.find((s) => s.id === activeSessionId) || null
    : null;

  const displayMessages = activeSession ? activeSession.messages : EMPTY_MESSAGES;

  const handleNewSession = useCallback(() => {
    if (!activeSessionId) return;
    if (activeSession && activeSession.messages.length === 0) return;

    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    StorageService.setActiveSessionId('');
  }, [activeSessionId, activeSession]);

  const handleSelectSession = useCallback((id: string) => {
    activeSessionIdRef.current = id;
    setActiveSessionId(id);
    StorageService.setActiveSessionId(id);
  }, []);

  const handleDeleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== id);
        persistSessions(filtered);
        return filtered;
      });

      if (activeSessionId === id) {
        activeSessionIdRef.current = null;
        setActiveSessionId(null);
        StorageService.setActiveSessionId('');
      }
    },
    [activeSessionId, persistSessions]
  );

  const handleTogglePin = useCallback(
    (sessionId: string) => {
      setSessions((prev) => {
        const updated = prev.map((s) => (s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s));
        persistSessions(updated);
        return updated;
      });
    },
    [persistSessions]
  );

  const handleRenameSession = useCallback(
    (sessionId: string, newTitle: string) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return false;
      setSessions((prev) => {
        const updated = prev.map((s) =>
          s.id === sessionId ? { ...s, title: trimmed, updatedAt: Date.now() } : s
        );
        persistSessions(updated);
        return updated;
      });
      return true;
    },
    [persistSessions]
  );

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      safeStorage.set(STORAGE_KEYS.SIDEBAR_STATE, String(next), 'local');
      return next;
    });
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setSidebarOpen(false);
    safeStorage.set(STORAGE_KEYS.SIDEBAR_STATE, 'false', 'local');
  }, []);

  const resetAllSessionsState = useCallback(() => {
    activeSessionIdRef.current = null;
    setSessions([]);
    setActiveSessionId(null);
  }, []);

  return {
    sessions,
    setSessions,
    activeSessionId,
    setActiveSessionId,
    activeSessionIdRef,
    activeSession,
    displayMessages,
    sidebarOpen,
    persistSessions,
    handleNewSession,
    handleSelectSession,
    handleDeleteSession,
    handleTogglePin,
    handleRenameSession,
    handleToggleSidebar,
    handleCloseSidebar,
    resetAllSessionsState,
  };
}
