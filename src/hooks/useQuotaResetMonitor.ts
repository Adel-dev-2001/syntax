import { MutableRefObject, SetStateAction, useEffect, useRef } from 'react';
import { AppSettings, GeminiModelInfo } from '../types/chat';
import {
  clearAllModelCooldowns,
  clearVerifiedModelsCache,
  getPacificDateKey,
  isModelInCooldown,
} from '../services/geminiApi';
import { safeStorage } from '../services/safeStorage';
import { STORAGE_KEYS } from '../services/storageKeys';
import { AddToastFn } from './useToasts';

interface UseQuotaResetMonitorParams {
  apiKey: string;
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
  onDailyReset?: () => void;
}

/**
 * Monitors Pacific Time (America/Los_Angeles) day rollover so cooldowns and
 * cached model probes refresh automatically when Google daily quotas reset at midnight PT.
 */
export function useQuotaResetMonitor({
  apiKey: _apiKey,
  availableModelsRef,
  settingsRef,
  setAndPersistSettings,
  addToast,
  onDailyReset,
}: UseQuotaResetMonitorParams) {
  void _apiKey;
  const lastPtDayRef = useRef<string>(getPacificDateKey());

  useEffect(() => {
    const checkDailyQuotaReset = (isInitialMount: boolean) => {
      const currentPtDay = getPacificDateKey();
      const storedPtDay = safeStorage.get(STORAGE_KEYS.LAST_PT_DAY, 'local');
      const hasApiKey = Boolean(settingsRef.current.apiKey?.trim());

      if (isInitialMount) {
        if (!storedPtDay) {
          safeStorage.set(STORAGE_KEYS.LAST_PT_DAY, currentPtDay, 'local');
          lastPtDayRef.current = currentPtDay;
          return;
        }

        if (storedPtDay !== currentPtDay) {
          const pinnedId = settingsRef.current.preferredModelId?.trim() || '';
          const targetModel =
            (pinnedId && availableModelsRef.current.find((m) => m.id === pinnedId)) ||
            availableModelsRef.current[0];
          const wasInFallbackOrCooldown =
            Boolean(targetModel && settingsRef.current.selectedModel !== targetModel.id) ||
            Boolean(targetModel && isModelInCooldown(targetModel.id));

          clearAllModelCooldowns();
          clearVerifiedModelsCache();
          safeStorage.set(STORAGE_KEYS.LAST_PT_DAY, currentPtDay, 'local');
          lastPtDayRef.current = currentPtDay;

          if (hasApiKey && wasInFallbackOrCooldown && targetModel) {
            setAndPersistSettings((prev) => ({ ...prev, selectedModel: targetModel.id }));
            addToast(
              'success',
              'Daily quota reset (new day)',
              `Google daily limits reset at midnight Pacific Time (PT). Restored ${targetModel.name}.`
            );
          }
          if (hasApiKey) {
            onDailyReset?.();
          }
          return;
        }

        lastPtDayRef.current = currentPtDay;
        return;
      }

      if (currentPtDay !== lastPtDayRef.current) {
        lastPtDayRef.current = currentPtDay;
        safeStorage.set(STORAGE_KEYS.LAST_PT_DAY, currentPtDay, 'local');
        clearAllModelCooldowns();
        clearVerifiedModelsCache();

        if (hasApiKey) {
          const pinnedId = settingsRef.current.preferredModelId?.trim() || '';
          const targetModel =
            (pinnedId && availableModelsRef.current.find((m) => m.id === pinnedId)) ||
            availableModelsRef.current[0];
          if (targetModel) {
            setAndPersistSettings((prev) => ({ ...prev, selectedModel: targetModel.id }));
          }
          addToast(
            'success',
            'Daily quota reset (new day)',
            `Google daily quota reset for the new day (midnight Pacific Time (PT)). Active model set to ${targetModel?.name || 'latest model'}.`
          );
          onDailyReset?.();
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
  }, [addToast, availableModelsRef, onDailyReset, setAndPersistSettings, settingsRef]);
}
