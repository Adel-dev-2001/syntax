import { MutableRefObject, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings, GeminiModelInfo, ModelSyncError } from '../types/chat';
import {
  GeminiError,
  getCachedAvailableModels,
  getPreferredActiveModel,
  hasDailyQuotaHitToday,
  isModelInCooldown,
  syncLiveModelsWithGoogle,
} from '../services/geminiApi';
import { logger } from '../services/logger';
import { AddToastFn } from './useToasts';

interface UseModelSyncParams {
  apiKey: string;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
}

export function useModelSync({
  apiKey,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseModelSyncParams) {
  const [availableModels, setAvailableModels] = useState<GeminiModelInfo[]>(() =>
    getCachedAvailableModels()
  );
  const availableModelsRef = useRef<GeminiModelInfo[]>(availableModels);
  const hasSyncedLiveOnceRef = useRef(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [isSyncingModels, setIsSyncingModels] = useState<boolean>(
    () => Boolean(apiKey && apiKey.trim()) && (typeof navigator === 'undefined' || navigator.onLine)
  );
  const [lastFinishedSyncKey, setLastFinishedSyncKey] = useState('');
  const [syncError, setSyncError] = useState<ModelSyncError | null>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine && Boolean(apiKey && apiKey.trim())
      ? {
          kind: 'offline',
          message: 'You appear to be offline. Reconnect to the internet and click Test key.',
        }
      : null
  );
  const activeSyncIdRef = useRef(0);
  const isSyncInFlightRef = useRef(false);
  const lastSyncCompletedAtRef = useRef(0);
  const addToastRef = useRef(addToast);
  const setAndPersistSettingsRef = useRef(setAndPersistSettings);

  useEffect(() => {
    availableModelsRef.current = availableModels;
  }, [availableModels]);

  useEffect(() => {
    addToastRef.current = addToast;
  }, [addToast]);

  useEffect(() => {
    setAndPersistSettingsRef.current = setAndPersistSettings;
  }, [setAndPersistSettings]);

  const runLiveSync = useCallback(async () => {
    const currentKey = settingsRef.current.apiKey?.trim();
    if (!currentKey) {
      activeSyncIdRef.current += 1;
      isSyncInFlightRef.current = false;
      setSyncError(null);
      setIsSyncingModels(false);
      return;
    }

    if (isSyncInFlightRef.current) {
      return;
    }

    const syncId = ++activeSyncIdRef.current;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setSyncError({
        kind: 'offline',
        message: 'You appear to be offline. Reconnect to the internet and click Test key.',
      });
      setLastFinishedSyncKey(currentKey);
      setIsSyncingModels(false);
      return;
    }

    isSyncInFlightRef.current = true;
    setIsOnline(true);
    setSyncError(null);
    setIsSyncingModels(true);
    try {
      const currentModels = availableModelsRef.current;
      const currentSelected = settingsRef.current.selectedModel;
      const pinnedModelId = settingsRef.current.preferredModelId?.trim() || '';

      const sync = await syncLiveModelsWithGoogle(currentKey, currentModels, currentSelected);
      if (!sync || activeSyncIdRef.current !== syncId) return;

      availableModelsRef.current = sync.updatedModels;
      setAvailableModels(sync.updatedModels);

      // Align selected model automatically on first live sync unless the user pinned a
      // still-available model or the current failover model is healthy while #1 hit daily limit.
      if (!hasSyncedLiveOnceRef.current) {
        hasSyncedLiveOnceRef.current = true;
        const preferredId = getPreferredActiveModel(sync.updatedModels);
        const topModelId = sync.updatedModels[0]?.id;
        const pinnedStillAvailable = Boolean(
          pinnedModelId && sync.updatedModels.some((m) => m.id === pinnedModelId)
        );
        const currentInList = sync.updatedModels.find((m) => m.id === currentSelected);
        const keepHealthyFailoverModel =
          Boolean(
            currentInList && !currentInList.unverified && !isModelInCooldown(currentInList.id)
          ) &&
          Boolean(
            topModelId && topModelId !== currentSelected && hasDailyQuotaHitToday(topModelId)
          );

        const resolvedId = pinnedStillAvailable
          ? pinnedModelId
          : keepHealthyFailoverModel
            ? currentSelected
            : preferredId || currentSelected;
        const clearStalePinned = Boolean(
          pinnedModelId && !sync.unverified && !pinnedStillAvailable
        );
        if ((resolvedId && resolvedId !== currentSelected) || clearStalePinned) {
          setAndPersistSettingsRef.current((prev) => ({
            ...prev,
            ...(resolvedId ? { selectedModel: resolvedId } : {}),
            ...(clearStalePinned ? { preferredModelId: '' } : {}),
          }));
        }

        const activeModel =
          sync.updatedModels.find((m) => m.id === resolvedId) || sync.updatedModels[0];
        if (sync.unverified) {
          addToastRef.current(
            'warning',
            'Models unverified',
            'Could not verify a working model right now. Showing unverified fallback options.'
          );
        } else if (activeModel) {
          addToastRef.current(
            'success',
            'Connected to Google Gemini',
            `Active engine: ${activeModel.name}.`
          );
        }
        return;
      }

      const newTopModel = sync.updatedModels[0];
      const topWasReleased =
        Boolean(newTopModel) && sync.newModelsDetected.some((m) => m.id === newTopModel.id);

      sync.newModelsDetected.forEach((m) => {
        addToastRef.current(
          'success',
          'New Google model detected',
          `Google published ${m.name}. Added automatically to your failover pipeline.`
        );
      });

      sync.deletedModelsDetected.forEach((m) => {
        addToastRef.current(
          'warning',
          'Google model removed',
          `${m.name} is no longer available from Google servers.`
        );
      });

      const preferredId = getPreferredActiveModel(sync.updatedModels);

      if (
        !pinnedModelId &&
        topWasReleased &&
        newTopModel.id !== currentSelected &&
        !isModelInCooldown(newTopModel.id)
      ) {
        setAndPersistSettingsRef.current((prev) => ({ ...prev, selectedModel: newTopModel.id }));
        addToastRef.current(
          'success',
          'Latest model activated',
          `Automatically updated active model to ${newTopModel.name}.`
        );
      } else if (sync.fallbackModelNeeded && !sync.unverified) {
        const fallback =
          sync.updatedModels.find((m) => m.id === preferredId) || sync.fallbackModelNeeded;
        const wasDiscontinued = sync.deletedModelsDetected.some((m) => m.id === currentSelected);

        setAndPersistSettingsRef.current((prev) => ({
          ...prev,
          selectedModel: fallback.id,
          preferredModelId:
            prev.preferredModelId && sync.updatedModels.some((m) => m.id === prev.preferredModelId)
              ? prev.preferredModelId
              : '',
        }));
        addToastRef.current(
          wasDiscontinued ? 'warning' : 'info',
          wasDiscontinued ? 'Active model migrated' : 'Active model updated',
          wasDiscontinued
            ? `Your previous model was removed from Google servers. Switched to ${fallback.name}.`
            : `Switched to ${fallback.name} from the updated Google verified lineup.`
        );
      }
    } catch (err: unknown) {
      if (activeSyncIdRef.current !== syncId) return;
      logger.warn('Live model sync check failed:', err);
      const offlineNow =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        (err instanceof GeminiError && err.kind === 'network');
      if (offlineNow) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsOnline(false);
        }
        setSyncError({
          kind: 'offline',
          message:
            'Google Gemini servers could not be reached. Check your internet connection and click Test key.',
        });
      } else if (err instanceof GeminiError && err.kind === 'invalid_key') {
        setSyncError({
          kind: 'auth',
          message: err.message,
        });
      } else {
        setSyncError({
          kind: 'error',
          message:
            err instanceof Error && err.message
              ? err.message
              : 'Could not reach Google Gemini to verify models.',
        });
      }
    } finally {
      if (activeSyncIdRef.current === syncId) {
        isSyncInFlightRef.current = false;
        lastSyncCompletedAtRef.current = Date.now();
        setLastFinishedSyncKey(currentKey);
        setIsSyncingModels(false);
      }
    }
  }, [settingsRef]);

  useEffect(() => {
    hasSyncedLiveOnceRef.current = false;
    isSyncInFlightRef.current = false;
    lastSyncCompletedAtRef.current = 0;
    if (!apiKey || !apiKey.trim()) {
      activeSyncIdRef.current += 1;
      setSyncError(null);
      setLastFinishedSyncKey('');
      setIsSyncingModels(false);
      return;
    }

    void runLiveSync();

    const interval = setInterval(() => {
      void runLiveSync();
    }, 5 * 60_000);

    const handleFocus = () => {
      if (Date.now() - lastSyncCompletedAtRef.current < 2 * 60_000) {
        return;
      }
      void runLiveSync();
    };
    const handleOnline = () => {
      setIsOnline(true);
      setSyncError(null);
      hasSyncedLiveOnceRef.current = false;
      void runLiveSync();
    };
    const handleOffline = () => {
      activeSyncIdRef.current += 1;
      isSyncInFlightRef.current = false;
      setIsOnline(false);
      setIsSyncingModels(false);
      if (settingsRef.current.apiKey?.trim()) {
        setSyncError({
          kind: 'offline',
          message: 'You appear to be offline. Reconnect to the internet and click Test key.',
        });
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      activeSyncIdRef.current += 1;
      isSyncInFlightRef.current = false;
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [apiKey, runLiveSync, settingsRef]);

  const refreshModels = useCallback(() => {
    hasSyncedLiveOnceRef.current = false;
    void runLiveSync();
  }, [runLiveSync]);

  const trimmedApiKey = apiKey?.trim() || '';

  return {
    availableModels,
    setAvailableModels,
    availableModelsRef,
    refreshModels,
    isSyncingModels:
      Boolean(trimmedApiKey) &&
      isOnline &&
      (isSyncingModels || lastFinishedSyncKey !== trimmedApiKey),
    isOnline,
    syncError,
  };
}
