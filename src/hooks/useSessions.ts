import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatMessage, ChatSession } from '../types/chat';
import { StorageService } from '../services/storageService';
import { safeStorage } from '../services/safeStorage';
import { STORAGE_KEYS } from '../services/storageKeys';
import { AddToastFn } from './useToasts';

function loadInitialSessions(): {
  sessions: ChatSession[];
  activeSessionId: string | null;
} {
  const rawSessions = StorageService.getSessions();
  const validSessions = rawSessions.filter((s) => s.messages && s.messages.length > 0);
  if (validSessions.length !== rawSessions.length) {
    StorageService.saveSessions(validSessions);
  }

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
  const [currentDraftMessages, setCurrentDraftMessages] = useState<ChatMessage[]>([]);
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
          addToast(
            'warning',
            'Browser storage full',
            'Conversation history exceeded storage limits. Remove large images or delete older chats.'
          );
        }
      }
      return result;
    },
    [addToast]
  );

  // Collapse sidebar on small mobile screens if user has no saved preference yet
  useEffect(() => {
    const savedSidebar = safeStorage.get(STORAGE_KEYS.SIDEBAR_STATE, 'local');
    if (savedSidebar === null && typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }, []);

  const activeSession = activeSessionId
    ? sessions.find((s) => s.id === activeSessionId) || null
    : null;

  const displayMessages = activeSession ? activeSession.messages : currentDraftMessages;

  const handleNewSession = useCallback(() => {
    if (!activeSessionId && currentDraftMessages.length === 0) return;
    if (activeSession && activeSession.messages.length === 0) return;

    setActiveSessionId(null);
    setCurrentDraftMessages([]);
    StorageService.setActiveSessionId('');
  }, [activeSessionId, activeSession, currentDraftMessages.length]);

  const handleSelectSession = useCallback((id: string) => {
    setActiveSessionId(id);
    StorageService.setActiveSessionId(id);
    setCurrentDraftMessages([]);
  }, []);

  const handleDeleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== id);
        persistSessions(filtered);
        return filtered;
      });

      if (activeSessionId === id) {
        setActiveSessionId(null);
        setCurrentDraftMessages([]);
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
    setSessions([]);
    setActiveSessionId(null);
    setCurrentDraftMessages([]);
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
