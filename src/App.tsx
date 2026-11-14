import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { SettingsModal } from './components/SettingsModal';
import { RenameModal } from './components/RenameModal';
import { ChatSession, ChatMessage as ChatMessageType, AppSettings, GeminiModelInfo } from './types/chat';
import { StorageService, DEFAULT_SETTINGS } from './services/storageService';
import { ToastContainer, ToastItem } from './components/ToastContainer';
import {
  sendGeminiChat,
  GeminiChatResponse,
  getCachedAvailableModels,
  DEFAULT_FREE_MODELS,
  syncLiveModelsWithGoogle,
  buildLocalFallbackResponse,
  isForbiddenOrObsoleteModel,
  clearAllModelCooldowns,
  clearVerifiedModelsCache,
  getPacificDateKey,
  getPreferredActiveModel,
  isModelInCooldown
} from './services/geminiApi';
import { PERSONAS } from './data/personas';
import {
  Code2,
  Sparkles,
  Cpu,
  GraduationCap,
  X,
  ArrowDown
} from 'lucide-react';

const LAST_PT_DAY_KEY = 'syntax_last_pt_day_v1';

export const App: React.FC = () => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [currentDraftMessages, setCurrentDraftMessages] = useState<ChatMessageType[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [availableModels, setAvailableModels] = useState<GeminiModelInfo[]>(getCachedAvailableModels());
  const [loadingSessionIds, setLoadingSessionIds] = useState<Record<string, boolean>>({});
  const [thinkingSessionIds, setThinkingSessionIds] = useState<Record<string, boolean>>({});
  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('syntax_sidebar_state_v1');
      if (saved !== null) {
        return saved === 'true';
      }
    } catch (e) {}
    return typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
  });
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sessionToDeleteModal, setSessionToDeleteModal] = useState<ChatSession | null>(null);
  const [sessionToRename, setSessionToRename] = useState<ChatSession | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = (type: ToastItem['type'], title: string, message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleFeedScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    // Smart detection: show arrow button only when scrolled up more than 140px from bottom
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  // Network status live notifications
  useEffect(() => {
    const handleOnline = () => {
      addToast('success', 'Back Online', 'Internet connection restored.');
    };
    const handleOffline = () => {
      addToast('warning', 'Internet Disconnected', 'You are currently offline. Check your network.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initialize storage & cleanup empty sessions
  useEffect(() => {
    const loadedSettings = StorageService.getSettings();
    const cachedModels = getCachedAvailableModels();
    
    // Sanitize obsolete or non-chat model IDs to active free tier
    if (
      !loadedSettings.selectedModel ||
      loadedSettings.selectedModel === 'Syntax Onboard Engine' ||
      isForbiddenOrObsoleteModel(loadedSettings.selectedModel)
    ) {
      loadedSettings.selectedModel = cachedModels[0]?.id || 'gemini-2.5-flash';
      StorageService.saveSettings(loadedSettings);
    }
    setSettings(loadedSettings);

    const rawSessions = StorageService.getSessions();
    // Exclude empty sessions that contain zero persisted messages
    const validSessions = rawSessions.filter((s) => s.messages && s.messages.length > 0);
    setSessions(validSessions);
    StorageService.saveSessions(validSessions);

    if (validSessions.length > 0) {
      const activeId = StorageService.getActiveSessionId();
      const exists = validSessions.find((s) => s.id === activeId);
      if (exists) {
        setActiveSessionId(exists.id);
      } else {
        // Start on blank new chat
        setActiveSessionId(null);
        setCurrentDraftMessages([]);
      }
    } else {
      setActiveSessionId(null);
      setCurrentDraftMessages([]);
    }

    // Auto collapse sidebar on small mobile screens if no saved preference
    try {
      const saved = localStorage.getItem('syntax_sidebar_state_v1');
      if (saved === null && window.innerWidth < 768) {
        setSidebarOpen(false);
      }
    } catch (e) {}
  }, []);

  const availableModelsRef = useRef(availableModels);
  useEffect(() => {
    availableModelsRef.current = availableModels;
  }, [availableModels]);

  const selectedModelRef = useRef(settings.selectedModel);
  useEffect(() => {
    selectedModelRef.current = settings.selectedModel;
  }, [settings.selectedModel]);

  const hasSyncedLiveOnceRef = useRef(false);

  // Continuous Live Synchronization Engine with Google AI Studio:
  // Detects new Google models, sunset/deprecated models, or auto-switches deprecated active model.
  const runLiveSync = async () => {
    const currentKey = settings.apiKey?.trim();
    if (!currentKey) return;

    try {
      const currentModels = availableModelsRef.current;
      const currentSelected = selectedModelRef.current;

      const sync = await syncLiveModelsWithGoogle(currentKey, currentModels, currentSelected);
      if (!sync) return;

      setAvailableModels(sync.updatedModels);

      // On first sync, align selectedModel automatically to the newest ready verified model
      if (!hasSyncedLiveOnceRef.current) {
        hasSyncedLiveOnceRef.current = true;
        const preferredId = getPreferredActiveModel(sync.updatedModels);
        if (preferredId && preferredId !== currentSelected) {
          setSettings((prev) => {
            const updated = { ...prev, selectedModel: preferredId };
            StorageService.saveSettings(updated);
            return updated;
          });
        }
        return;
      }

      const newTopModel = sync.updatedModels[0];
      const topWasReleased =
        newTopModel && sync.newModelsDetected.some((m) => m.id === newTopModel.id);

      // 1. Notify user of brand-new Google model releases during active session
      if (sync.newModelsDetected && sync.newModelsDetected.length > 0) {
        sync.newModelsDetected.forEach((m) => {
          addToast(
            'success',
            'New Google Model Detected',
            `Google published ${m.name}! Added automatically to your failover pipeline.`
          );
        });
      }

      // 2. Notify user if Google sunset/removed a model during active session
      if (sync.deletedModelsDetected && sync.deletedModelsDetected.length > 0) {
        sync.deletedModelsDetected.forEach((m) => {
          addToast(
            'warning',
            'Google Model Deprecated',
            `${m.name} was sunset and removed from Google Cloud servers.`
          );
        });
      }

      // 3. Auto-upgrade to newly published flagship or auto-migrate off removed model
      if (topWasReleased && newTopModel.id !== currentSelected && !isModelInCooldown(newTopModel.id)) {
        setSettings((prev) => {
          const updated = { ...prev, selectedModel: newTopModel.id };
          StorageService.saveSettings(updated);
          return updated;
        });
        addToast(
          'success',
          'Latest Model Activated',
          `Automatically upgraded active model to ${newTopModel.name}.`
        );
      } else if (sync.fallbackModelNeeded) {
        const preferredId = getPreferredActiveModel(sync.updatedModels);
        const fallback =
          sync.updatedModels.find((m) => m.id === preferredId) || sync.fallbackModelNeeded;
        const wasDiscontinued = sync.deletedModelsDetected.some((m) => m.id === currentSelected);
        setSettings((prev) => {
          const updated = { ...prev, selectedModel: fallback.id };
          StorageService.saveSettings(updated);
          return updated;
        });
        addToast(
          wasDiscontinued ? 'warning' : 'info',
          wasDiscontinued ? 'Active Model Migrated' : 'Active Model Updated',
          wasDiscontinued
            ? `Your previous model was removed from Google servers. Switched to ${fallback.name}.`
            : `Switched to ${fallback.name} from the updated Google verified lineup.`
        );
      }
    } catch (e) {
      console.warn('Live sync check error:', e);
    }
  };

  // Background Live Sync: Runs on mount / API key change, periodically every 90s, and on browser focus
  useEffect(() => {
    hasSyncedLiveOnceRef.current = false;
    if (!settings.apiKey || !settings.apiKey.trim()) return;

    runLiveSync();

    const interval = setInterval(() => {
      runLiveSync();
    }, 90000);

    const handleFocus = () => {
      runLiveSync();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [settings.apiKey]);

  // Daily Quota Reset Monitor (Google RPD resets at Midnight Pacific Time / America/Los_Angeles)
  const lastPtDayRef = useRef<string>(getPacificDateKey());
  useEffect(() => {
    const checkDailyQuotaReset = (isInitialMount: boolean) => {
      const currentPtDay = getPacificDateKey();
      let storedPtDay: string | null = null;
      try {
        storedPtDay = localStorage.getItem(LAST_PT_DAY_KEY);
      } catch {}

      if (isInitialMount) {
        if (!storedPtDay) {
          try {
            localStorage.setItem(LAST_PT_DAY_KEY, currentPtDay);
          } catch {}
          lastPtDayRef.current = currentPtDay;
          return;
        }
        if (storedPtDay !== currentPtDay) {
          const topModel = availableModelsRef.current[0];
          const wasInFallbackOrCooldown =
            Boolean(topModel && selectedModelRef.current !== topModel.id) ||
            Boolean(topModel && isModelInCooldown(topModel.id));
          clearAllModelCooldowns();
          try {
            localStorage.setItem(LAST_PT_DAY_KEY, currentPtDay);
          } catch {}
          lastPtDayRef.current = currentPtDay;

          if (settings.apiKey?.trim() && wasInFallbackOrCooldown && topModel) {
            setSettings((prev) => {
              const updated = { ...prev, selectedModel: topModel.id };
              StorageService.saveSettings(updated);
              return updated;
            });
            addToast(
              'success',
              'Daily Quota Reset (New Day)',
              `Google daily limits reset at Midnight PT. Automatically restored ${topModel.name}.`
            );
          }
          return;
        }
        lastPtDayRef.current = currentPtDay;
        return;
      }

      if (currentPtDay !== lastPtDayRef.current) {
        lastPtDayRef.current = currentPtDay;
        try {
          localStorage.setItem(LAST_PT_DAY_KEY, currentPtDay);
        } catch {}
        clearAllModelCooldowns();

        if (settings.apiKey?.trim()) {
          const topModel = availableModelsRef.current[0];
          if (topModel) {
            setSettings((prev) => {
              const updated = { ...prev, selectedModel: topModel.id };
              StorageService.saveSettings(updated);
              return updated;
            });
          }
          addToast(
            'success',
            'Daily Quota Reset (New Day)',
            `Google free-tier daily quota reset for the new day (Midnight PT). Active model set to ${topModel?.name || 'latest model'}.`
          );
        }
      }
    };

    checkDailyQuotaReset(true);

    const timer = setInterval(() => checkDailyQuotaReset(false), 30000);
    const handleFocus = () => checkDailyQuotaReset(false);
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
    };
  }, [settings.apiKey]);

  // Strictly enforce brand name "Syntax" in browser tab
  useEffect(() => {
    document.title = 'Syntax';
  }, []);

  // Apply theme class to <html> (Light mode by default)
  useEffect(() => {
    const root = document.documentElement;
    const currentTheme = settings.theme || 'light';
    if (currentTheme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [settings.theme]);

  const handleToggleTheme = () => {
    const nextTheme: 'light' | 'dark' = settings.theme === 'dark' ? 'light' : 'dark';
    const updated = { ...settings, theme: nextTheme };
    setSettings(updated);
    StorageService.saveSettings(updated);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Active session helper
  const activeSession = activeSessionId
    ? sessions.find((s) => s.id === activeSessionId) || null
    : null;

  const isCurrentChatThinking = !!(activeSessionId && thinkingSessionIds[activeSessionId]);
  const isCurrentChatLoading = !!(activeSessionId && (thinkingSessionIds[activeSessionId] || loadingSessionIds[activeSessionId]));

  // Current visible messages
  const displayMessages = activeSession ? activeSession.messages : currentDraftMessages;

  const activeMessageCount = displayMessages.length;

  useEffect(() => {
    scrollToBottom();
  }, [activeSessionId, activeMessageCount, isCurrentChatThinking]);

  // Click "+ New Chat"
  const handleNewSession = () => {
    // No-op if the user is already viewing an empty draft session
    if (!activeSessionId && currentDraftMessages.length === 0) {
      return;
    }
    if (activeSession && activeSession.messages.length === 0) {
      return;
    }

    // Switch to clean new chat state without creating empty entry in sidebar
    setActiveSessionId(null);
    setCurrentDraftMessages([]);
    StorageService.setActiveSessionId('');
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    StorageService.setActiveSessionId(id);
    setCurrentDraftMessages([]);
  };

  const handleDeleteSession = (id: string) => {
    const filtered = sessions.filter((s) => s.id !== id);
    setSessions(filtered);
    StorageService.saveSessions(filtered);

    if (activeSessionId === id) {
      setActiveSessionId(null);
      setCurrentDraftMessages([]);
      StorageService.setActiveSessionId('');
    }
  };

  const handleTogglePin = (sessionId: string) => {
    setSessions((prev) => {
      const updated = prev.map((s) =>
        s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s
      );
      StorageService.saveSessions(updated);
      return updated;
    });
  };

  const handleToggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('syntax_sidebar_state_v1', String(next));
      } catch (e) {}
      return next;
    });
  };

  const handleCloseSidebar = () => {
    setSidebarOpen(false);
    try {
      localStorage.setItem('syntax_sidebar_state_v1', 'false');
    } catch (e) {}
  };

  // Smooth progressive reveal for local onboarding replies when no API key is configured
  const revealLocalMessageToSession = async (
    targetSessionId: string,
    msgId: string,
    historyMessages: ChatMessageType[],
    fullText: string,
    modelName: string,
    latencyMs?: number,
    estimatedTokens?: number
  ) => {
    const initialAssistantMsg: ChatMessageType = {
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
        return [{ ...target, updatedAt: Date.now(), messages: [...historyMessages, initialAssistantMsg] }, ...others];
      }
      return prev;
    });

    const isCurrentlyViewed = activeSessionIdRef.current === targetSessionId;
    const isTabHidden = typeof document !== 'undefined' && document.hidden;

    if (!isCurrentlyViewed || isTabHidden) {
      setSessions((prev) => {
        const target = prev.find((s) => s.id === targetSessionId);
        if (!target) return prev;
        const updatedMsgs = target.messages.map((m) =>
          m.id === msgId ? { ...m, content: fullText, isStreaming: false } : m
        );
        const updated = prev.map((s) => (s.id === targetSessionId ? { ...s, messages: updatedMsgs } : s));
        StorageService.saveSessions(updated);
        return updated;
      });
      return;
    }

    const totalChars = fullText.length;
    let charIndex = 0;
    const step = totalChars > 2000 ? 6 : totalChars > 1000 ? 5 : totalChars > 400 ? 3 : 2;

    await new Promise<void>((resolve) => {
      const finishImmediately = () => {
        setSessions((prev) => {
          const target = prev.find((s) => s.id === targetSessionId);
          if (!target) return prev;
          const updatedMsgs = target.messages.map((m) =>
            m.id === msgId ? { ...m, content: fullText, isStreaming: false } : m
          );
          const updated = prev.map((s) => (s.id === targetSessionId ? { ...s, messages: updatedMsgs } : s));
          StorageService.saveSessions(updated);
          return updated;
        });
        resolve();
      };

      const handleVisibilityChange = () => {
        if (document.hidden) {
          clearInterval(intervalId);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
          finishImmediately();
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);

      const intervalId = setInterval(() => {
        if (activeSessionIdRef.current !== targetSessionId || document.hidden) {
          clearInterval(intervalId);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
          finishImmediately();
          return;
        }

        charIndex = Math.min(totalChars, charIndex + step);
        const currentSlice = fullText.slice(0, charIndex);
        const isDone = charIndex >= totalChars;

        setSessions((prev) => {
          const target = prev.find((s) => s.id === targetSessionId);
          if (!target) return prev;
          const updatedMsgs = target.messages.map((m) =>
            m.id === msgId ? { ...m, content: currentSlice, isStreaming: !isDone } : m
          );
          return prev.map((s) => (s.id === targetSessionId ? { ...s, messages: updatedMsgs } : s));
        });

        if (activeSessionIdRef.current === targetSessionId && scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }

        if (isDone) {
          clearInterval(intervalId);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
          setSessions((prev) => {
            StorageService.saveSessions(prev);
            return prev;
          });
          resolve();
        }
      }, 16);
    });
  };

  const activePersona =
    PERSONAS.find((p) => p.id === (settings.selectedPersonaId || PERSONAS[0].id)) || PERSONAS[0];

  const buildSystemInstruction = (): string => {
    let instruction = settings.customSystemPrompt?.trim()
      ? `${activePersona.systemPrompt}\n\n[CUSTOM SYSTEM GUIDELINES]:\n${settings.customSystemPrompt.trim()}`
      : activePersona.systemPrompt;

    if (settings.userCustomInstructions && settings.userCustomInstructions.trim()) {
      instruction += `\n\n[USER PROFILE]:\n${settings.userCustomInstructions.trim()}`;
    }

    if (settings.memoryEnabled && settings.memoryItems && settings.memoryItems.length > 0) {
      instruction +=
        `\n\n[USER MEMORY & SAVED FACTS]:\n` +
        settings.memoryItems.map((m, i) => `${i + 1}. ${m.text}`).join('\n');
    }

    return instruction;
  };

  const resolveModelName = (id?: string) => {
    if (!id) return 'model';
    return availableModelsRef.current.find((m) => m.id === id)?.name || id;
  };

  const handleModelResponseNotifications = (response: GeminiChatResponse) => {
    if (response.isAllQuotaExhausted) {
      addToast(
        'quota',
        'Google AI Quota Exceeded',
        'All free-tier models have reached their rate limit (429). Limits recover every minute (RPM) and daily at Midnight PT.'
      );
    } else if (response.isSafetyBlocked) {
      addToast(
        'warning',
        'Safety Filter Triggered',
        'This response was filtered by Google AI safety guidelines.'
      );
    } else if (response.switchedReason === 'quota') {
      addToast(
        'quota',
        'Rate Limit Auto-Failover',
        `Quota limit reached on ${resolveModelName(response.switchedFrom)}. Switched automatically to ${resolveModelName(response.modelUsed)}.`
      );
    } else if (response.switchedReason === 'deprecated') {
      addToast(
        'warning',
        'Model Unavailable',
        `${resolveModelName(response.switchedFrom)} was unavailable on Google servers. Routed automatically to ${resolveModelName(response.modelUsed)}.`
      );
    } else if (response.switchedReason === 'recovered') {
      addToast(
        'success',
        'Latest Model Restored',
        `Quota recovered on ${resolveModelName(response.modelUsed)}. Switched back automatically from ${resolveModelName(response.switchedFrom)}.`
      );
    }

    if (
      response.modelUsed &&
      response.modelUsed !== selectedModelRef.current &&
      response.modelUsed !== 'Syntax Onboard Engine'
    ) {
      setSettings((prev) => {
        const updated = { ...prev, selectedModel: response.modelUsed! };
        StorageService.saveSettings(updated);
        return updated;
      });
    }
  };

  const executeChatTurn = async (
    targetSessionId: string,
    historyMessages: ChatMessageType[],
    userPromptText: string
  ) => {
    setLoadingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));
    setThinkingSessionIds((prev) => ({ ...prev, [targetSessionId]: true }));

    const msgId = `msg_ai_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    let hasCreatedStreamBubble = false;
    let lastStreamRenderAt = 0;
    let pendingFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let latestStreamText = '';
    let latestStreamModel = settings.selectedModel || 'gemini-2.5-flash';

    const clearThinking = () => {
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
      extra?: Partial<ChatMessageType>
    ) => {
      setSessions((prev) => {
        const updated = prev.map((s) => {
          if (s.id !== targetSessionId) return s;
          const exists = s.messages.some((m) => m.id === msgId);
          const nextMessages = exists
            ? s.messages.map((m) =>
                m.id === msgId
                  ? { ...m, content, model: modelName, isStreaming, ...extra }
                  : m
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
          return { ...s, updatedAt: Date.now(), messages: nextMessages };
        });

        if (persistToStorage) {
          StorageService.saveSessions(updated);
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

    const handleLiveToken = (accumulatedText: string, activeModelId: string) => {
      clearThinking();
      latestStreamText = accumulatedText;
      latestStreamModel = activeModelId;

      const now = performance.now();
      if (!hasCreatedStreamBubble || now - lastStreamRenderAt >= 24) {
        if (pendingFlushTimer) {
          clearTimeout(pendingFlushTimer);
          pendingFlushTimer = null;
        }
        lastStreamRenderAt = now;
        upsertAssistantMessage(accumulatedText, activeModelId, true, false);
      } else if (!pendingFlushTimer) {
        pendingFlushTimer = setTimeout(() => {
          pendingFlushTimer = null;
          lastStreamRenderAt = performance.now();
          upsertAssistantMessage(latestStreamText, latestStreamModel, true, false);
        }, 24);
      }
    };

    try {
      const response = await sendGeminiChat({
        apiKey: settings.apiKey,
        model: settings.selectedModel,
        messages: historyMessages,
        systemInstruction: buildSystemInstruction(),
        temperature: settings.temperature,
        stream: settings.streamResponse !== false,
        onToken: handleLiveToken,
      });

      if (pendingFlushTimer) {
        clearTimeout(pendingFlushTimer);
        pendingFlushTimer = null;
      }
      clearThinking();
      handleModelResponseNotifications(response);

      const finalModel = response.modelUsed || settings.selectedModel || 'gemini-2.5-flash';

      if (hasCreatedStreamBubble) {
        upsertAssistantMessage(response.text, finalModel, false, true, {
          latencyMs: response.latencyMs,
          tokensEstimated: response.estimatedTokens,
        });
      } else {
        await revealLocalMessageToSession(
          targetSessionId,
          msgId,
          historyMessages,
          response.text,
          finalModel,
          response.latencyMs,
          response.estimatedTokens
        );
      }
    } catch (err: any) {
      if (pendingFlushTimer) {
        clearTimeout(pendingFlushTimer);
        pendingFlushTimer = null;
      }
      clearThinking();

      const errMessage = err?.message || 'Unable to connect to Google Gemini servers.';
      addToast('warning', 'API Connection Notice', errMessage);

      const fallbackText = hasCreatedStreamBubble
        ? `${latestStreamText}\n\n*(Stream interrupted: ${errMessage})*`
        : buildLocalFallbackResponse(userPromptText, settings.selectedModel || 'gemini-2.5-flash');

      upsertAssistantMessage(
        fallbackText,
        settings.selectedModel || 'gemini-2.5-flash',
        false,
        true,
        {
          latencyMs: 85,
          tokensEstimated: Math.round(fallbackText.length / 4),
          error: !hasCreatedStreamBubble,
        }
      );
    } finally {
      if (pendingFlushTimer) {
        clearTimeout(pendingFlushTimer);
      }
      clearThinking();
      setLoadingSessionIds((prev) => {
        if (!prev[targetSessionId]) return prev;
        const copy = { ...prev };
        delete copy[targetSessionId];
        return copy;
      });
    }
  };

  const handleSendMessage = async (text: string, images?: string[]) => {
    if (!text && (!images || images.length === 0)) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      addToast('warning', 'No Internet Connection', 'You appear to be offline. Please verify your connection.');
      return;
    }

    let targetSessionId = activeSessionId;
    const baseMessages = displayMessages;

    const userMessage: ChatMessageType = {
      id: `msg_user_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
      images,
    };

    const newMessagesList = [...baseMessages, userMessage];

    if (!targetSessionId) {
      const newId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const title = text.length > 28 ? text.substring(0, 28) + '...' : text || 'New conversation';

      const newSession: ChatSession = {
        id: newId,
        title,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: newMessagesList,
        model: settings.selectedModel,
        personaId: activePersona.id,
      };

      const updatedSessions = [newSession, ...sessions];
      setSessions(updatedSessions);
      setActiveSessionId(newId);
      StorageService.saveSessions(updatedSessions);
      StorageService.setActiveSessionId(newId);
      targetSessionId = newId;
    } else {
      const targetSession = sessions.find((s) => s.id === targetSessionId);
      const remainingSessions = sessions.filter((s) => s.id !== targetSessionId);
      const updatedSession: ChatSession = targetSession
        ? {
            ...targetSession,
            updatedAt: Date.now(),
            messages: newMessagesList,
          }
        : {
            id: targetSessionId,
            title: text.length > 28 ? text.substring(0, 28) + '...' : text || 'New conversation',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            messages: newMessagesList,
            model: settings.selectedModel,
            personaId: activePersona.id,
          };
      const updatedSessions = [updatedSession, ...remainingSessions];
      setSessions(updatedSessions);
      StorageService.saveSessions(updatedSessions);
    }

    void executeChatTurn(targetSessionId, newMessagesList, text);
  };

  // Edit an earlier user prompt and regenerate the response branch
  const handleEditMessage = async (messageId: string, newContent: string) => {
    const trimmed = newContent.trim();
    if (!trimmed) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      addToast('warning', 'No Internet Connection', 'You appear to be offline. Please verify your connection.');
      return;
    }

    const currentMessages = displayMessages;
    const msgIndex = currentMessages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) return;

    const targetMsg = currentMessages[msgIndex];
    if (targetMsg.content === trimmed) return;

    const previousMessages = currentMessages.slice(0, msgIndex);
    const updatedUserMsg: ChatMessageType = {
      ...targetMsg,
      content: trimmed,
      timestamp: Date.now(),
    };

    const newMessagesList = [...previousMessages, updatedUserMsg];
    const targetSessionId = activeSessionId;
    if (!targetSessionId) return;

    setSessions((prev) => {
      const target = prev.find((s) => s.id === targetSessionId);
      const others = prev.filter((s) => s.id !== targetSessionId);
      if (target) {
        const updated = [{ ...target, updatedAt: Date.now(), messages: newMessagesList }, ...others];
        StorageService.saveSessions(updated);
        return updated;
      }
      return prev;
    });

    await executeChatTurn(targetSessionId, newMessagesList, trimmed);
  };

  const handleRenameSessionById = (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (!target) return;
    setSessionToRename(target);
  };

  const handleSaveRename = (newTitle: string) => {
    if (!sessionToRename) return;
    const trimmed = newTitle.trim();
    if (trimmed && trimmed !== sessionToRename.title) {
      const updated = sessions.map((s) =>
        s.id === sessionToRename.id ? { ...s, title: trimmed, updatedAt: Date.now() } : s
      );
      setSessions(updated);
      StorageService.saveSessions(updated);
      addToast('success', 'Conversation Renamed', `Title updated to "${trimmed}"`);
    }
    setSessionToRename(null);
  };

  const SAMPLE_CHIPS =
    activePersona.id === PERSONAS[0].id
      ? [
          {
            label: 'QuickSort Algorithm in C++',
            category: 'Time & Space Complexity Proof',
            icon: Code2,
            prompt: 'Write an optimized in-place QuickSort in modern C++ with step-by-step Big-O time and space complexity derivation.',
          },
          {
            label: 'Distributed Consensus & Raft',
            category: 'Fault-Tolerant Systems Architecture',
            icon: Sparkles,
            prompt: 'Explain the Raft consensus algorithm with leader election and log replication principles.',
          },
          {
            label: 'Full-Stack React Architecture',
            category: 'Modern Web Engineering',
            icon: Cpu,
            prompt: 'Design a high-performance React component with custom hooks, caching, and state isolation in TypeScript.',
          },
          {
            label: 'Computer Science Research Topics',
            category: 'Systems & Distributed Computing',
            icon: GraduationCap,
            prompt: 'What are the top groundbreaking research topics in algorithms, distributed consensus, and quantum computing?',
          },
        ]
      : activePersona.sampleQuestions.map((question, index) => ({
          label: question,
          category: activePersona.tag,
          icon: [Code2, Sparkles, Cpu, GraduationCap][index % 4],
          prompt: question,
        }));

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#fafafa] dark:bg-[#0c0d12] text-zinc-900 dark:text-zinc-100 font-sans transition-colors duration-200 relative selection:bg-indigo-500/20">
      {/* Real-Time Live Sync & Failover Floating Notification Container */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Dynamic Ambient Background Glows & Auras (Both Light & Dark Mode) */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[850px] max-w-full h-[420px] bg-gradient-to-b from-indigo-500/15 via-purple-500/10 to-transparent blur-[140px] pointer-events-none -z-0 dark:from-indigo-500/20 dark:via-purple-500/15" />
      <div className="absolute top-1/3 left-10 w-[450px] h-[350px] bg-gradient-to-tr from-cyan-500/10 via-indigo-500/5 to-transparent blur-[120px] pointer-events-none -z-0 dark:from-cyan-500/15 dark:via-indigo-500/10" />
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-[700px] h-[260px] bg-gradient-to-t from-indigo-500/15 via-purple-500/10 to-transparent blur-[110px] pointer-events-none -z-0 dark:from-indigo-500/20 dark:via-purple-500/15" />
      <div className="absolute bottom-0 right-10 w-[450px] h-[250px] bg-gradient-to-t from-cyan-500/10 to-transparent blur-[100px] pointer-events-none -z-0 dark:from-cyan-500/15" />

      {/* Sidebar with smooth desktop/mobile slide collapse */}
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSessionById}
        onExportPdf={async (s) => {
          addToast('info', 'Exporting PDF', 'Formatting and generating high-resolution PDF document...');
          try {
            await StorageService.exportToPdf(s);
            addToast('success', 'PDF Exported', 'Your conversation PDF has been downloaded successfully.');
          } catch (e) {
            addToast('warning', 'Export Notice', 'PDF generated with Markdown fallback.');
          }
        }}
        onTogglePin={handleTogglePin}
        isOpen={sidebarOpen}
        onClose={handleCloseSidebar}
        onOpenSettings={() => setSettingsOpen(true)}
        loadingSessionIds={loadingSessionIds}
      />

      {/* Main Container */}
      <div className="flex-1 flex flex-col h-full min-w-0 relative transition-all duration-300 z-10">
        {/* Top Header */}
        <ChatHeader
          currentModel={settings.selectedModel}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={handleToggleSidebar}
          theme={settings.theme || 'light'}
          onToggleTheme={handleToggleTheme}
          availableModels={availableModels}
          isApiConfigured={!!(settings.apiKey && settings.apiKey.trim())}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Message Feed / Welcome Screen */}
        <div
          ref={scrollContainerRef}
          onScroll={handleFeedScroll}
          className="flex-1 overflow-y-auto relative"
        >
          {displayMessages.length === 0 ? (
            /* Welcome Screen */
            <div className="h-full flex flex-col items-center justify-center p-6 text-center max-w-2xl mx-auto animate-fade-in relative z-10">
              {/* Floating Logo */}
              <div className="relative mb-3 group cursor-default">
                <div className="absolute -inset-2 bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 rounded-3xl blur-xl opacity-30 group-hover:opacity-60 transition duration-500 animate-pulse" />
                <div className="relative w-20 h-20 rounded-3xl bg-white/90 dark:bg-[#15161f]/90 backdrop-blur-xl border border-zinc-200/90 dark:border-white/10 shadow-2xl flex items-center justify-center p-4">
                  <img src="./favicon.svg" alt="Syntax" className="w-11 h-11 drop-shadow-md transition-transform duration-300 group-hover:scale-110" />
                </div>
              </div>

              {/* Brand Name */}
              <div className="mb-2">
                <span className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-500 dark:from-indigo-400 dark:via-purple-300 dark:to-cyan-400 bg-clip-text text-transparent">
                  Syntax
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-zinc-900 dark:text-white tracking-tight leading-tight">
                Where should we begin?
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-md leading-relaxed">
                Analyze algorithms, execute in-chat code, prove computational complexity, or build systems.
              </p>

              {/* Interactive Prompt Cards */}
              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
                {SAMPLE_CHIPS.map((chip, idx) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(chip.prompt)}
                      className="group p-3.5 rounded-2xl bg-white/80 dark:bg-[#14151e]/80 hover:bg-white dark:hover:bg-[#1b1c26] border border-zinc-200/80 dark:border-white/[0.08] hover:border-indigo-500/40 dark:hover:border-indigo-500/40 text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-all duration-200 flex items-center gap-3 shadow-sm hover:shadow-md hover:-translate-y-0.5"
                    >
                      <div className="w-9 h-9 rounded-xl bg-indigo-500/10 dark:bg-indigo-500/15 group-hover:bg-indigo-600 group-hover:text-white text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0 transition-colors shadow-sm">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-zinc-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {chip.label}
                        </div>
                        <div className="text-[10.5px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                          {chip.category}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Creator Signature */}
              <div className="mt-7 inline-flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500 font-medium select-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Engineered & Developed by <strong>Adel Mohamed</strong></span>
              </div>
            </div>
          ) : (
            <div className="pb-6">
              {displayMessages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  onImageClick={(url) => setLightboxImage(url)}
                  onEditMessage={handleEditMessage}
                />
              ))}

              {/* Radiant Ripple Waves Star Thinking Indicator (No 3 Dots) */}
              {isCurrentChatThinking && (
                <div className="py-3 px-4 w-full animate-fade-in">
                  <div className="max-w-3xl mx-auto flex gap-3.5 items-center">
                    <div className="relative flex items-center justify-center w-8 h-8 flex-shrink-0">
                      {/* Staggered concentric ripple wave 1 */}
                      <span className="absolute w-8 h-8 rounded-full bg-indigo-500/20 animate-ping" style={{ animationDuration: '2s' }} />
                      {/* Staggered concentric ripple wave 2 */}
                      <span className="absolute w-6 h-6 rounded-full bg-indigo-500/25 animate-ping" style={{ animationDuration: '2s', animationDelay: '0.5s' }} />
                      {/* Core pulsating glow */}
                      <span className="absolute w-6 h-6 rounded-full bg-indigo-500/30 animate-pulse" />
                      {/* Radiant Star Icon */}
                      <div className="relative w-6 h-6 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-400 p-[1.5px] shadow-md shadow-indigo-500/25 flex items-center justify-center">
                        <div className="w-full h-full rounded-full bg-white dark:bg-[#18181c] flex items-center justify-center">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 animate-pulse" />
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 tracking-tight">Thinking...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Floating scroll-to-bottom button */}
        {showScrollBottom && displayMessages.length > 0 && (
          <div className="absolute bottom-[108px] sm:bottom-[116px] left-1/2 -translate-x-1/2 z-30 animate-fade-in pointer-events-auto">
            <button
              onClick={scrollToBottom}
              className="w-9 h-9 rounded-full bg-white/95 dark:bg-[#1a1b26]/95 backdrop-blur-xl border border-zinc-300/80 dark:border-white/15 shadow-xl shadow-black/10 dark:shadow-black/50 text-zinc-700 dark:text-zinc-200 hover:text-indigo-600 dark:hover:text-indigo-400 hover:scale-110 active:scale-95 transition-all duration-200 hover:ring-4 hover:ring-indigo-500/20 hover:border-indigo-500/50 hover:shadow-indigo-500/15 flex items-center justify-center cursor-pointer group"
              title="Scroll to bottom"
            >
              <ArrowDown className="w-4 h-4 transition-transform duration-200 group-hover:translate-y-0.5 group-hover:scale-110 text-zinc-600 dark:text-zinc-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
            </button>
          </div>
        )}

        {/* Clean Oval Pill Command Bar */}
        <ChatInput
          onSendMessage={handleSendMessage}
          isLoading={isCurrentChatLoading}
        />
      </div>

      {/* Lightbox for zooming images */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={lightboxImage} alt="Preview" className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl" />
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/80 text-white hover:bg-zinc-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        availableModels={availableModels}
        onSave={(newSettings) => {
          const trimmedNewKey = newSettings.apiKey.trim();
          const keyChanged = trimmedNewKey !== settings.apiKey.trim();

          if (!trimmedNewKey) {
            clearAllModelCooldowns();
            clearVerifiedModelsCache();
            setAvailableModels(DEFAULT_FREE_MODELS);
            setSettings({ ...newSettings, apiKey: '', selectedModel: DEFAULT_FREE_MODELS[0].id });
            StorageService.saveSettings({
              ...newSettings,
              apiKey: '',
              selectedModel: DEFAULT_FREE_MODELS[0].id,
            });
            return;
          }

          if (keyChanged) {
            clearAllModelCooldowns();
          }

          const cachedNow = getCachedAvailableModels();
          if (cachedNow.length > 0) {
            setAvailableModels(cachedNow);
          }

          setSettings(newSettings);
          StorageService.saveSettings(newSettings);
        }}
        onClearAllData={() => {
          clearAllModelCooldowns();
          clearVerifiedModelsCache();
          localStorage.clear();
          setSessions([]);
          setActiveSessionId(null);
          setCurrentDraftMessages([]);
          setAvailableModels(DEFAULT_FREE_MODELS);
          setSettings(DEFAULT_SETTINGS);
        }}
      />

      {/* Delete chat confirmation modal */}
      {sessionToDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={() => setSessionToDeleteModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1a1b24] border border-zinc-200/80 dark:border-white/10 shadow-2xl p-5 space-y-4 animate-slide-up text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">Delete chat?</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                This will delete <strong className="text-zinc-800 dark:text-zinc-200">{sessionToDeleteModal.title || 'this conversation'}</strong>. This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSessionToDeleteModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 border border-zinc-200 dark:border-white/10 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteSession(sessionToDeleteModal.id);
                  setSessionToDeleteModal(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename conversation modal */}
      <RenameModal
        isOpen={!!sessionToRename}
        initialTitle={sessionToRename?.title || ''}
        onSave={handleSaveRename}
        onClose={() => setSessionToRename(null)}
      />
    </div>
  );
};

export default App;
