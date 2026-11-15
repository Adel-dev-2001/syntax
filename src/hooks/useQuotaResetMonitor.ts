import { MutableRefObject, SetStateAction, useEffect, useRef } from 'react';
import { AppSettings, GeminiModelInfo } from '../types/chat';
import {
  clearAllModelCooldowns,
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
}

/**
 * Monitors Pacific Time (America/Los_Angeles) day rollover so free-tier cooldowns
 * reset automatically when Google RPD quotas refresh at midnight Pacific Time (PT).
 */
export function useQuotaResetMonitor({
  apiKey,
  availableModelsRef,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseQuotaResetMonitorParams) {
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
          const topModel = availableModelsRef.current[0];
          const wasInFallbackOrCooldown =
            Boolean(topModel && settingsRef.current.selectedModel !== topModel.id) ||
            Boolean(topModel && isModelInCooldown(topModel.id));

          clearAllModelCooldowns();
          safeStorage.set(STORAGE_KEYS.LAST_PT_DAY, currentPtDay, 'local');
          lastPtDayRef.current = currentPtDay;

          if (hasApiKey && wasInFallbackOrCooldown && topModel) {
            setAndPersistSettings((prev) => ({ ...prev, selectedModel: topModel.id }));
            addToast(
              'success',
              'Daily quota reset (new day)',
              `Google daily limits reset at midnight Pacific Time (PT). Restored ${topModel.name}.`
            );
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

        if (hasApiKey) {
          const topModel = availableModelsRef.current[0];
          if (topModel) {
            setAndPersistSettings((prev) => ({ ...prev, selectedModel: topModel.id }));
          }
          addToast(
            'success',
            'Daily quota reset (new day)',
            `Google free-tier daily quota reset for the new day (midnight Pacific Time (PT)). Active model set to ${topModel?.name || 'latest model'}.`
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
  }, [apiKey, addToast, availableModelsRef, setAndPersistSettings, settingsRef]);
}
