import React, { useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatHeader } from './components/ChatHeader';
import { ChatMessage } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { SettingsModal } from './components/SettingsModal';
import { RenameModal } from './components/RenameModal';
import { ToastContainer } from './components/ToastContainer';
import { EmptyChatWelcome } from './components/chat/EmptyChatWelcome';
import { ImageLightboxModal } from './components/chat/ImageLightboxModal';
import { DeleteChatModal } from './components/chat/DeleteChatModal';
import { ChatSession } from './types/chat';
import { StorageService } from './services/storageService';
import {
  clearAllModelCooldowns,
  clearVerifiedModelsCache,
  DEFAULT_FREE_MODELS,
  getCachedAvailableModels,
} from './services/geminiApi';
import { useToasts } from './hooks/useToasts';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useSettings } from './hooks/useSettings';
import { useSessions } from './hooks/useSessions';
import { useModelSync } from './hooks/useModelSync';
import { useQuotaResetMonitor } from './hooks/useQuotaResetMonitor';
import { useChatStream } from './hooks/useChatStream';
import { buildDocumentTitle } from './utils/documentTitle';
import { ArrowDown, Sparkles } from 'lucide-react';

export const App: React.FC = () => {
  const { toasts, addToast, dismissToast } = useToasts();
  useOnlineStatus(addToast);

  const { settings, settingsRef, setAndPersistSettings, handleSetTheme, handleToggleTheme } =
    useSettings();

  const {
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
  } = useSessions(addToast);

  const {
    availableModels,
    setAvailableModels,
    availableModelsRef,
    refreshModels,
    isSyncingModels,
    isOnline,
    syncError,
  } = useModelSync({
    apiKey: settings.apiKey,
    routingMode: settings.routingMode || 'balanced',
    settingsRef,
    setAndPersistSettings,
    addToast,
  });

  useQuotaResetMonitor({
    apiKey: settings.apiKey,
    availableModelsRef,
    settingsRef,
    setAndPersistSettings,
    addToast,
    onDailyReset: refreshModels,
  });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTabLabel, setSettingsTabLabel] = useState('General & API');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sessionToDeleteModal, setSessionToDeleteModal] = useState<ChatSession | null>(null);
  const [sessionToRename, setSessionToRename] = useState<ChatSession | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const {
    loadingSessionIds,
    thinkingSessionIds,
    handleSendMessage,
    handleRetryMessage,
    handleEditMessage,
  } = useChatStream({
    sessions,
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
    scrollContainerRef,
    addToast,
  });

  useEffect(() => {
    document.title = buildDocumentTitle({
      settingsOpen,
      settingsTabLabel,
      isRenamingChat: Boolean(sessionToRename),
      isDeletingChat: Boolean(sessionToDeleteModal),
      isViewingImage: Boolean(lightboxImage),
      activeSessionTitle: activeSession?.title,
      hasActiveMessages: Boolean(activeSession && displayMessages.length > 0),
    });
  }, [
    settingsOpen,
    settingsTabLabel,
    sessionToRename,
    sessionToDeleteModal,
    lightboxImage,
    activeSession,
    displayMessages.length,
  ]);

  const isCurrentChatThinking = Boolean(activeSessionId && thinkingSessionIds[activeSessionId]);
  const isCurrentChatLoading = Boolean(
    activeSessionId && (thinkingSessionIds[activeSessionId] || loadingSessionIds[activeSessionId])
  );
  const activeMessageCount = displayMessages.length;

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });

  useEffect(() => {
    scrollToBottom();
  }, [activeSessionId, activeMessageCount, isCurrentChatThinking]);

  const handleFeedScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    setShowScrollBottom(scrollHeight - scrollTop - clientHeight > 140);
  };

  const handleRenameSessionById = (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (target) setSessionToRename(target);
  };

  const handleSaveRename = (newTitle: string) => {
    if (!sessionToRename) return;
    const trimmed = newTitle.trim();
    if (
      trimmed &&
      trimmed !== sessionToRename.title &&
      handleRenameSession(sessionToRename.id, trimmed)
    ) {
      addToast('success', 'Conversation renamed', `Title updated to "${trimmed}".`);
    }
    setSessionToRename(null);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#fafafa] dark:bg-[#0c0d12] text-zinc-900 dark:text-zinc-100 font-sans transition-colors duration-200 relative selection:bg-indigo-500/20">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[850px] max-w-full h-[420px] bg-gradient-to-b from-indigo-500/15 via-purple-500/10 to-transparent blur-[140px] pointer-events-none -z-0 dark:from-indigo-500/20 dark:via-purple-500/15" />
      <div className="absolute top-1/3 left-10 w-[450px] h-[350px] bg-gradient-to-tr from-cyan-500/10 via-indigo-500/5 to-transparent blur-[120px] pointer-events-none -z-0 dark:from-cyan-500/15 dark:via-indigo-500/10" />
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-[700px] h-[260px] bg-gradient-to-t from-indigo-500/15 via-purple-500/10 to-transparent blur-[110px] pointer-events-none -z-0 dark:from-indigo-500/20 dark:via-purple-500/15" />
      <div className="absolute bottom-0 right-10 w-[450px] h-[250px] bg-gradient-to-t from-cyan-500/10 to-transparent blur-[100px] pointer-events-none -z-0 dark:from-cyan-500/15" />

      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onRequestDeleteSession={setSessionToDeleteModal}
        onRenameSession={handleRenameSessionById}
        onExportPdf={async (session) => {
          addToast('info', 'Exporting PDF', 'Formatting and generating PDF document...');
          try {
            await StorageService.exportToPdf(session);
            addToast('success', 'PDF exported', 'Your conversation PDF has been prepared.');
          } catch {
            addToast('warning', 'Export notice', 'Exported conversation with Markdown fallback.');
          }
        }}
        onTogglePin={handleTogglePin}
        isOpen={sidebarOpen}
        onClose={handleCloseSidebar}
        onOpenSettings={() => setSettingsOpen(true)}
        loadingSessionIds={loadingSessionIds}
      />

      <div className="flex-1 flex flex-col h-full min-w-0 relative transition-all duration-300 z-10">
        <ChatHeader
          currentModel={settings.selectedModel}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={handleToggleSidebar}
          theme={settings.theme || 'light'}
          onToggleTheme={handleToggleTheme}
          availableModels={availableModels}
          isApiConfigured={Boolean(settings.apiKey && settings.apiKey.trim())}
          isSyncingModels={isSyncingModels}
          isOnline={isOnline}
          syncError={syncError}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <div
          ref={scrollContainerRef}
          onScroll={handleFeedScroll}
          className="flex-1 overflow-y-auto relative"
        >
          {displayMessages.length === 0 ? (
            <EmptyChatWelcome onSelectPrompt={(prompt) => void handleSendMessage(prompt)} />
          ) : (
            <div className="pb-6">
              {displayMessages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  availableModels={availableModels}
                  onImageClick={(url) => setLightboxImage(url)}
                  onEditMessage={handleEditMessage}
                  onRetry={msg.error ? () => void handleRetryMessage(msg.id) : undefined}
                />
              ))}

              {isCurrentChatThinking && (
                <div className="py-3 px-4 w-full animate-fade-in">
                  <div className="max-w-3xl mx-auto flex gap-3.5 items-center">
                    <div className="relative flex items-center justify-center w-8 h-8 flex-shrink-0">
                      <span
                        className="absolute w-8 h-8 rounded-full bg-indigo-500/20 animate-ping"
                        style={{ animationDuration: '2s' }}
                      />
                      <span
                        className="absolute w-6 h-6 rounded-full bg-indigo-500/25 animate-ping"
                        style={{ animationDuration: '2s', animationDelay: '0.5s' }}
                      />
                      <span className="absolute w-6 h-6 rounded-full bg-indigo-500/30 animate-pulse" />
                      <div className="relative w-6 h-6 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-400 p-[1.5px] shadow-md shadow-indigo-500/25 flex items-center justify-center">
                        <div className="w-full h-full rounded-full bg-white dark:bg-[#18181c] flex items-center justify-center">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 animate-pulse" />
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 tracking-tight">
                      Thinking...
                    </span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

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

        <ChatInput onSendMessage={handleSendMessage} isLoading={isCurrentChatLoading} />
      </div>

      <ImageLightboxModal imageUrl={lightboxImage} onClose={() => setLightboxImage(null)} />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onActiveTabChange={setSettingsTabLabel}
        settings={settings}
        availableModels={availableModels}
        isSyncingModels={isSyncingModels}
        syncError={syncError}
        onNotify={addToast}
        onThemeChange={handleSetTheme}
        onSave={(newSettings, saveOptions) => {
          const trimmedNewKey = newSettings.apiKey.trim();
          const keyChanged = trimmedNewKey !== settings.apiKey.trim();
          const routingChanged =
            (newSettings.routingMode || 'balanced') !== (settings.routingMode || 'balanced');

          if (!trimmedNewKey) {
            clearAllModelCooldowns();
            clearVerifiedModelsCache();
            setAvailableModels(DEFAULT_FREE_MODELS);
            setAndPersistSettings((prev) => ({
              ...newSettings,
              theme: prev.theme || 'light',
              apiKey: '',
              selectedModel: DEFAULT_FREE_MODELS[0].id,
            }));
            return;
          }

          if ((keyChanged || routingChanged) && !saveOptions?.verifiedByTest) {
            clearAllModelCooldowns();
            clearVerifiedModelsCache();
            setAvailableModels(DEFAULT_FREE_MODELS);
          } else {
            const cachedNow = getCachedAvailableModels();
            if (cachedNow.length > 0) setAvailableModels(cachedNow);
          }
          setAndPersistSettings((prev) => ({ ...newSettings, theme: prev.theme || 'light' }));
        }}
        onClearConversations={() => {
          StorageService.clearConversations();
          resetAllSessionsState();
        }}
      />

      <DeleteChatModal
        session={sessionToDeleteModal}
        onCancel={() => setSessionToDeleteModal(null)}
        onConfirm={handleDeleteSession}
      />

      <RenameModal
        isOpen={Boolean(sessionToRename)}
        initialTitle={sessionToRename?.title || ''}
        onSave={handleSaveRename}
        onClose={() => setSessionToRename(null)}
      />
    </div>
  );
};

export default App;
