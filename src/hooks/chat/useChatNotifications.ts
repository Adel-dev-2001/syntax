import { Dispatch, MutableRefObject, SetStateAction, useCallback } from 'react';
import { GeminiChatResponse, getCachedAvailableModels } from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo } from '../../types/chat';
import { AddToastFn } from '../useToasts';

interface UseChatNotificationsParams {
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  setAvailableModels?: Dispatch<SetStateAction<GeminiModelInfo[]>>;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
}

/**
 * Synchronizes active model state silently after background failover or recovery and
 * surfaces only actionable alerts (safety filters or full quota exhaustion).
 */
export function useChatNotifications({
  availableModelsRef: _availableModelsRef,
  setAvailableModels,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseChatNotificationsParams) {
  void _availableModelsRef;

  return useCallback(
    (response: GeminiChatResponse) => {
      if (response.isAllQuotaExhausted) {
        addToast(
          'quota',
          'Google AI quota exceeded',
          'All available models for your API key reached their rate limit (429). Limits recover every minute (RPM) and daily at midnight Pacific Time (PT).'
        );
      } else if (response.isSafetyBlocked) {
        addToast(
          'warning',
          'Safety filter triggered',
          'This response was filtered by Google AI safety guidelines.'
        );
      }

      if (response.switchedReason === 'deprecated' && setAvailableModels) {
        const refreshed = getCachedAvailableModels();
        if (refreshed.length > 0) {
          setAvailableModels(refreshed);
        }
      }

      if (
        response.modelUsed &&
        response.modelUsed !== settingsRef.current.selectedModel &&
        response.modelUsed !== 'Local onboarding'
      ) {
        setAndPersistSettings((prev) => ({ ...prev, selectedModel: response.modelUsed! }));
      }
    },
    [addToast, setAndPersistSettings, setAvailableModels, settingsRef]
  );
}
