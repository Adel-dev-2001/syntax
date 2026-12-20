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
 * surfaces actionable safety filter alerts.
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
      if (response.isSafetyBlocked) {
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
