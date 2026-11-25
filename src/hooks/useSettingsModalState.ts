import { SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import {
  clearAllModelCooldowns,
  clearTemporaryModelCooldowns,
  clearVerifiedModelsCache,
  getCachedAvailableModels,
  getPreferredActiveModel,
  testGeminiConnection,
} from '../services/geminiApi';
import { DEFAULT_REMEMBER_API_KEY } from '../services/storageKeys';
import { AppSettings, GeminiModelInfo, MemoryItem } from '../types/chat';
import { ConfirmDialogState } from '../components/settings/DataTab';
import { SettingsTabType } from '../components/settings/SettingsSidebarNav';
import { AddToastFn } from './useToasts';

interface UseSettingsModalStateParams {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (settings: AppSettings, options?: { verifiedByTest?: boolean }) => void;
  onThemeChange?: (theme: 'light' | 'dark') => void;
  availableModels?: GeminiModelInfo[];
  onNotify?: AddToastFn;
}

/**
 * Manages temporary form state, API key connection probing, memory item CRUD,
 * confirmation dialogs, and Escape dismissal for SettingsModal.
 */
export function useSettingsModalState({
  isOpen,
  onClose,
  settings,
  onSave,
  onThemeChange,
  availableModels,
  onNotify,
}: UseSettingsModalStateParams) {
  const [activeTab, setActiveTab] = useState<SettingsTabType>('general');
  const [formData, setFormDataState] = useState<AppSettings>(settings);
  const formDataRef = useRef<AppSettings>(formData);
  const prevSettingsThemeRef = useRef(settings.theme || 'light');

  const setFormData = useCallback((action: SetStateAction<AppSettings>) => {
    setFormDataState((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      formDataRef.current = next;
      return next;
    });
  }, []);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState<string>('');
  const [probeReturnedUnverified, setProbeReturnedUnverified] = useState<boolean>(false);
  const [modelList, setModelList] = useState<GeminiModelInfo[]>(
    availableModels && availableModels.length > 0 ? availableModels : getCachedAvailableModels()
  );

  const [newMemoryText, setNewMemoryText] = useState('');
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');
  const [showKeyPassword, setShowKeyPassword] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (availableModels && availableModels.length > 0) {
      setModelList(availableModels);
    }
  }, [availableModels]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setConfirmDialog(null);
      setActiveTab('general');
      return;
    }

    const currentList =
      availableModels && availableModels.length > 0 ? availableModels : getCachedAvailableModels();
    setModelList(currentList);

    // Only reset temporary form & probe status when opening the modal.
    // Saving a verified key via Test key updates `settings` while open and must not wipe the success banner.
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setConfirmDialog(null);
      prevSettingsThemeRef.current = settings.theme || 'light';

      const targetModel =
        settings.selectedModel && currentList.some((m) => m.id === settings.selectedModel)
          ? settings.selectedModel
          : getPreferredActiveModel(currentList);

      setFormData({
        ...settings,
        theme: settings.theme || 'light',
        rememberApiKey: settings.rememberApiKey ?? DEFAULT_REMEMBER_API_KEY,
        selectedModel: targetModel,
        memoryItems: settings.memoryItems || [],
      });
      setTestStatus('idle');
      setTestMessage('');
      setProbeReturnedUnverified(false);
      setEditingMemoryId(null);
      return;
    }

    const incomingTheme = settings.theme || 'light';
    if (incomingTheme !== prevSettingsThemeRef.current) {
      prevSettingsThemeRef.current = incomingTheme;
      setFormData((prev) =>
        prev.theme === incomingTheme ? prev : { ...prev, theme: incomingTheme }
      );
    }

    if (settings.selectedModel) {
      setFormData((prev) =>
        prev.selectedModel === settings.selectedModel
          ? prev
          : { ...prev, selectedModel: settings.selectedModel }
      );
    }
  }, [settings, isOpen, availableModels, setFormData]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose]);

  const handleSelectTheme = (theme: 'light' | 'dark') => {
    prevSettingsThemeRef.current = theme;
    setFormData((prev) => ({ ...prev, theme }));
    onThemeChange?.(theme);
  };

  const handleClearKey = () => {
    clearVerifiedModelsCache();
    clearAllModelCooldowns();
    setModelList([]);
    setProbeReturnedUnverified(false);
    const clearedSettings: AppSettings = { ...formDataRef.current, apiKey: '' };
    setFormData(clearedSettings);
    setTestStatus('idle');
    setTestMessage('API key cleared.');
    onSave(clearedSettings);
  };

  const handleTestApiKey = async () => {
    const key = formDataRef.current.apiKey.trim();
    if (!key) {
      setProbeReturnedUnverified(false);
      setTestStatus('error');
      setTestMessage('Please enter your Google Gemini API key first.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = 'You appear to be offline. Reconnect to the internet and click Test key.';
      setProbeReturnedUnverified(false);
      setTestStatus('error');
      setTestMessage(offlineMsg);
      onNotify?.('warning', 'No internet connection', offlineMsg);
      return;
    }

    const keyChanged = key !== settings.apiKey.trim();
    if (keyChanged) {
      clearVerifiedModelsCache();
      clearAllModelCooldowns();
    } else {
      // Clear stale temporary timeout/RPM cooldowns so manual Test key genuinely re-checks
      // the highest non-daily-limited model without wiping 24h daily RPD markers.
      clearTemporaryModelCooldowns();
    }

    setProbeReturnedUnverified(false);
    setTestStatus('testing');
    setTestMessage('Connecting to Google AI Studio and checking available models...');

    try {
      const result = await testGeminiConnection(key);

      if (result.models && result.models.length > 0) {
        setModelList(result.models);
      }

      if (result.success) {
        const latestForm = formDataRef.current;
        const updatedSelectedModel =
          result.models && result.models.length > 0
            ? getPreferredActiveModel(result.models)
            : latestForm.selectedModel;
        const mergedSettings: AppSettings = {
          ...latestForm,
          apiKey: key,
          selectedModel: updatedSelectedModel,
        };
        setProbeReturnedUnverified(false);
        setTestStatus('success');
        setTestMessage(result.message);
        setFormData(mergedSettings);
        onSave(mergedSettings, { verifiedByTest: true });
        if (!keyChanged) {
          onNotify?.('success', 'Connection verified', result.message);
        }
      } else {
        setProbeReturnedUnverified(Boolean(result.unverified));
        setTestStatus('error');
        setTestMessage(result.message);
        onNotify?.('warning', 'Connection check failed', result.message);
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Connection failed. Check your API key.';
      setProbeReturnedUnverified(false);
      setTestStatus('error');
      setTestMessage(errMsg);
      onNotify?.('warning', 'Connection check failed', errMsg);
    }
  };

  const handleAddMemory = () => {
    const text = newMemoryText.trim();
    if (!text) return;

    const newItem: MemoryItem = {
      id: `mem_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text,
      createdAt: Date.now(),
    };

    setFormData((prev) => ({
      ...prev,
      memoryItems: [newItem, ...(prev.memoryItems || [])],
    }));
    setNewMemoryText('');
  };

  const handleStartEditMemory = (item: MemoryItem) => {
    setEditingMemoryId(item.id);
    setEditingMemoryText(item.text);
  };

  const handleSaveEditMemory = () => {
    if (!editingMemoryId) return;
    const text = editingMemoryText.trim();
    if (!text) return;

    setFormData((prev) => ({
      ...prev,
      memoryItems: (prev.memoryItems || []).map((m) =>
        m.id === editingMemoryId ? { ...m, text } : m
      ),
    }));
    setEditingMemoryId(null);
    setEditingMemoryText('');
  };

  const handleDeleteMemory = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      memoryItems: (prev.memoryItems || []).filter((m) => m.id !== id),
    }));
  };

  const handleClearAllMemories = () => {
    setConfirmDialog({
      title: 'Clear all saved memories?',
      message: 'This permanently removes all saved memory items. This action cannot be undone.',
      confirmLabel: 'Clear memories',
      onConfirm: () => {
        setFormData((prev) => ({
          ...prev,
          memoryItems: [],
        }));
        setConfirmDialog(null);
      },
    });
  };

  const handleSave = () => {
    const latestForm = formDataRef.current;
    const trimmedNewKey = latestForm.apiKey.trim();
    const keyChanged = trimmedNewKey !== settings.apiKey.trim();
    if (keyChanged && testStatus !== 'success') {
      clearVerifiedModelsCache();
      if (trimmedNewKey && typeof navigator !== 'undefined' && !navigator.onLine) {
        onNotify?.(
          'warning',
          'API key saved while offline',
          'You appear to be offline. Syntax will verify models automatically once your internet reconnects.'
        );
      }
    }
    onSave(latestForm);
    onClose();
  };

  return {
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
  };
}
