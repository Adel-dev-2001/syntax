import React from 'react';
import { X, Sliders, Brain, FileText, Trash2 } from 'lucide-react';
import { AppSettings, GeminiModelInfo, ModelSyncError } from '../types/chat';
import { AddToastFn } from '../hooks/useToasts';
import { useSettingsModalState } from '../hooks/useSettingsModalState';
import { GeneralTab } from './settings/GeneralTab';
import { InstructionsTab } from './settings/InstructionsTab';
import { MemoryTab } from './settings/MemoryTab';
import { DataTab } from './settings/DataTab';
import { SettingsConfirmDialog } from './settings/SettingsConfirmDialog';
import { SettingsSidebarNav, SettingsTabItem } from './settings/SettingsSidebarNav';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (settings: AppSettings, options?: { verifiedByTest?: boolean }) => void;
  onThemeChange?: (theme: 'light' | 'dark') => void;
  onClearConversations: () => void;
  availableModels?: GeminiModelInfo[];
  isSyncingModels?: boolean;
  syncError?: ModelSyncError | null;
  onNotify?: AddToastFn;
  onActiveTabChange?: (tabLabel: string) => void;
}

/**
 * Multi-tab Settings modal for API key setup, appearance, instructions, memory, and storage controls.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSave,
  onThemeChange,
  onClearConversations,
  availableModels,
  isSyncingModels = false,
  syncError = null,
  onNotify,
  onActiveTabChange,
}) => {
  const {
    activeTab,
    setActiveTab,
    formData,
    setFormData,
    handleSelectTheme,
    testStatus,
    setTestStatus,
    testMessage,
    probeReturnedUnverified,
    modelList,
    newMemoryText,
    setNewMemoryText,
    editingMemoryId,
    setEditingMemoryId,
    editingMemoryText,
    setEditingMemoryText,
    showKeyPassword,
    setShowKeyPassword,
    confirmDialog,
    setConfirmDialog,
    handleClearKey,
    handleTestApiKey,
    handleAddMemory,
    handleStartEditMemory,
    handleSaveEditMemory,
    handleDeleteMemory,
    handleClearAllMemories,
    handleSave,
  } = useSettingsModalState({
    isOpen,
    onClose,
    settings,
    onSave,
    onThemeChange,
    availableModels,
    onNotify,
  });

  const tabs: SettingsTabItem[] = [
    { id: 'general', label: 'General & API', sublabel: 'Model, theme & key', icon: Sliders },
    {
      id: 'instructions',
      label: 'Instructions',
      sublabel: 'Custom rules & user profile',
      icon: FileText,
    },
    {
      id: 'memory',
      label: 'Memory base',
      sublabel: 'Cross-chat knowledge',
      icon: Brain,
      badge: formData.memoryItems?.length,
    },
    { id: 'data', label: 'Data controls', sublabel: 'Storage & reset options', icon: Trash2 },
  ];

  const activeTabLabel = tabs.find((t) => t.id === activeTab)?.label;

  React.useEffect(() => {
    if (isOpen && activeTabLabel && onActiveTabChange) {
      onActiveTabChange(activeTabLabel);
    }
  }, [isOpen, activeTabLabel, onActiveTabChange]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/50 dark:bg-black/75 backdrop-blur-md animate-fade-in select-none"
    >
      <div className="w-full max-w-3xl rounded-2xl sm:rounded-3xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-white/10 shadow-2xl flex flex-col md:flex-row max-h-[92vh] supports-[height:100dvh]:max-h-[calc(100dvh-1.5rem)] md:h-[600px] md:max-h-[90dvh] overflow-hidden">
        <SettingsSidebarNav
          tabs={tabs}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          hasApiKey={Boolean(settings.apiKey.trim())}
        />

        <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-white dark:bg-[#141418] overflow-hidden">
          <div className="flex-shrink-0 p-3.5 px-4 sm:p-4 sm:px-6 border-b border-zinc-200 dark:border-white/[0.06] flex items-center justify-between bg-zinc-50/50 dark:bg-[#16161b]/50">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white tracking-tight">
                {tabs.find((t) => t.id === activeTab)?.label}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {tabs.find((t) => t.id === activeTab)?.sublabel}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="w-8 h-8 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center transition-colors"
              title="Close (Esc)"
            >
              <X aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 md:p-6 min-h-0 overflow-y-auto overscroll-contain flex-1 space-y-4 text-xs text-zinc-700 dark:text-zinc-300">
            {activeTab === 'general' && (
              <GeneralTab
                formData={formData}
                currentTheme={settings.theme || 'light'}
                savedApiKey={settings.apiKey}
                setFormData={setFormData}
                probeReturnedUnverified={probeReturnedUnverified}
                isSyncingModels={isSyncingModels}
                syncError={syncError}
                showKeyPassword={showKeyPassword}
                setShowKeyPassword={setShowKeyPassword}
                testStatus={testStatus}
                setTestStatus={setTestStatus}
                testMessage={testMessage}
                modelList={modelList}
                onSelectTheme={handleSelectTheme}
                onTestApiKey={() => void handleTestApiKey()}
                onClearKey={handleClearKey}
              />
            )}

            {activeTab === 'instructions' && (
              <InstructionsTab formData={formData} setFormData={setFormData} />
            )}

            {activeTab === 'memory' && (
              <MemoryTab
                formData={formData}
                setFormData={setFormData}
                newMemoryText={newMemoryText}
                setNewMemoryText={setNewMemoryText}
                editingMemoryId={editingMemoryId}
                setEditingMemoryId={setEditingMemoryId}
                editingMemoryText={editingMemoryText}
                setEditingMemoryText={setEditingMemoryText}
                onAddMemory={handleAddMemory}
                onStartEditMemory={handleStartEditMemory}
                onSaveEditMemory={handleSaveEditMemory}
                onDeleteMemory={handleDeleteMemory}
                onClearAllMemories={handleClearAllMemories}
              />
            )}

            {activeTab === 'data' && (
              <DataTab
                onRequestConfirm={setConfirmDialog}
                onClearConversations={onClearConversations}
                onClose={onClose}
              />
            )}
          </div>

          <div className="flex-shrink-0 p-3 px-4 sm:p-4 sm:px-6 bg-zinc-50/50 dark:bg-[#16161b]/50 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full hover:bg-zinc-100 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black hover:bg-zinc-800 dark:hover:bg-zinc-200 text-xs font-semibold shadow-md transition-colors"
            >
              Save changes
            </button>
          </div>
        </div>
      </div>

      {confirmDialog && (
        <SettingsConfirmDialog dialog={confirmDialog} onDismiss={() => setConfirmDialog(null)} />
      )}
    </div>
  );
};
