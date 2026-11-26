import { SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import {
  clearAllModelCooldowns,
  clearModelCooldown,
  clearTemporaryModelCooldowns,
  clearVerifiedModelsCache,
  getCachedAvailableModels,
  getPreferredActiveModel,
  testGeminiConnection,
} from '../services/geminiApi';
import { DEFAULT_REMEMBER_API_KEY } from '../services/storageKeys';
import { AppSettings, GeminiModelInfo } from '../types/chat';
import { ConfirmDialogState } from '../components/settings/DataTab';
import { SettingsTabType } from '../components/settings/SettingsSidebarNav';
import { useSettingsMemoryState } from './useSettingsMemoryState';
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
 * Manages temporary form state, API key connection probing, confirmation dialogs,
 * and Escape dismissal for SettingsModal.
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
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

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

  const [showKeyPassword, setShowKeyPassword] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const wasOpenRef = useRef(false);
  const testRunIdRef = useRef(0);

  const memoryState = useSettingsMemoryState({ setFormData, setConfirmDialog });
  const { editingMemoryId, setEditingMemoryId } = memoryState;

  useEffect(() => {
    if (availableModels && availableModels.length > 0) {
      setModelList(availableModels);
    }
  }, [availableModels]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      testRunIdRef.current += 1;
      setConfirmDialog(null);
      setActiveTab('general');
      return;
    }

    const currentList =
      availableModels && availableModels.length > 0 ? availableModels : getCachedAvailableModels();
    setModelList(currentList);
    const listHasVerified = currentList.some((m) => !m.unverified);

    // Only reset temporary form & probe status when opening the modal.
    // Saving a verified key via Test key updates `settings` while open and must not wipe the success banner.
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setConfirmDialog(null);

      // Preserve saved preferredModelId while initial live sync has not verified models yet.
      const savedPreferred = settings.preferredModelId?.trim() || '';
      const preferredModelId =
        savedPreferred && (!listHasVerified || currentList.some((m) => m.id === savedPreferred))
          ? savedPreferred
          : '';
      // Keep the real active selectedModel (including active fallback) instead of masking it
      // behind preferredModelId when Settings opens.
      const targetModel =
        settings.selectedModel && currentList.some((m) => m.id === settings.selectedModel)
          ? settings.selectedModel
          : preferredModelId || getPreferredActiveModel(currentList);

      setFormData({
        ...settings,
        preferredModelId,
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

    if (settings.selectedModel) {
      const nextPreferred = settings.preferredModelId?.trim() || '';
      setFormData((prev) =>
        prev.selectedModel === settings.selectedModel &&
        (prev.preferredModelId?.trim() || '') === nextPreferred
          ? prev
          : { ...prev, selectedModel: settings.selectedModel, preferredModelId: nextPreferred }
      );
    }
  }, [settings, isOpen, availableModels, setFormData, setEditingMemoryId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDialog) {
        setConfirmDialog(null);
        return;
      }
      if (editingMemoryId) {
        setEditingMemoryId(null);
        return;
      }
      onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose, confirmDialog, editingMemoryId, setEditingMemoryId]);

  const handleSelectTheme = (theme: 'light' | 'dark') => {
    onThemeChange?.(theme);
  };

  const handleClearKey = () => {
    testRunIdRef.current += 1;
    clearVerifiedModelsCache();
    clearAllModelCooldowns();
    setModelList([]);
    setProbeReturnedUnverified(false);
    setFormData((prev) => ({ ...prev, apiKey: '', preferredModelId: '' }));
    setTestStatus('idle');
    setTestMessage('API key cleared.');
    // Persist only the key clear without silently committing unsaved drafts from other tabs.
    onSave({ ...settingsRef.current, apiKey: '', preferredModelId: '' });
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

    const runId = ++testRunIdRef.current;
    const keyChanged = key !== settingsRef.current.apiKey.trim();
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
      if (testRunIdRef.current !== runId) return;

      if (result.models && result.models.length > 0) {
        setModelList(result.models);
      }

      if (result.success) {
        const latestForm = formDataRef.current;
        const resolvedList = result.models || [];
        const preservedPreferred =
          !keyChanged &&
          latestForm.preferredModelId &&
          resolvedList.some((m) => m.id === latestForm.preferredModelId)
            ? latestForm.preferredModelId
            : '';
        const updatedSelectedModel =
          preservedPreferred ||
          (resolvedList.length > 0
            ? getPreferredActiveModel(resolvedList)
            : latestForm.selectedModel);
        const keyPatch = {
          apiKey: key,
          rememberApiKey: latestForm.rememberApiKey,
          preferredModelId: preservedPreferred,
          selectedModel: updatedSelectedModel,
        };
        setProbeReturnedUnverified(false);
        setTestStatus('success');
        setTestMessage(result.message);
        setFormData((prev) => ({ ...prev, ...keyPatch }));
        onSave({ ...settingsRef.current, ...keyPatch }, { verifiedByTest: true });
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
      if (testRunIdRef.current !== runId) return;
      const errMsg = err instanceof Error ? err.message : 'Connection failed. Check your API key.';
      setProbeReturnedUnverified(false);
      setTestStatus('error');
      setTestMessage(errMsg);
      onNotify?.('warning', 'Connection check failed', errMsg);
    }
  };

  const handleSelectPreferredModel = (nextModelId: string) => {
    const cleaned = nextModelId.trim();
    if (cleaned) {
      clearModelCooldown(cleaned);
    }
    const resolvedSelected = cleaned || getPreferredActiveModel(modelList);
    setFormData((prev) => ({
      ...prev,
      preferredModelId: cleaned,
      selectedModel: resolvedSelected,
    }));
    // Persist only the model choice immediately when the active key is already saved.
    const currentKey = formDataRef.current.apiKey.trim();
    if (currentKey && currentKey === settingsRef.current.apiKey.trim()) {
      onSave(
        { ...settingsRef.current, preferredModelId: cleaned, selectedModel: resolvedSelected },
        { verifiedByTest: true }
      );
    }
  };

  const handleSave = () => {
    const latestForm = formDataRef.current;
    const trimmedNewKey = latestForm.apiKey.trim();
    const keyChanged = trimmedNewKey !== settingsRef.current.apiKey.trim();
    const resetPreferredOnKeyChange = keyChanged && testStatus !== 'success';
    if (resetPreferredOnKeyChange) {
      clearVerifiedModelsCache();
      if (trimmedNewKey && typeof navigator !== 'undefined' && !navigator.onLine) {
        onNotify?.(
          'warning',
          'API key saved while offline',
          'You appear to be offline. Syntax will verify models automatically once your internet reconnects.'
        );
      }
    }
    onSave({
      ...latestForm,
      apiKey: trimmedNewKey,
      ...(resetPreferredOnKeyChange ? { preferredModelId: '' } : {}),
    });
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
    ...memoryState,
    showKeyPassword,
    setShowKeyPassword,
    confirmDialog,
    setConfirmDialog,
    handleClearKey,
    handleTestApiKey,
    handleSelectPreferredModel,
    handleSave,
  };
}
