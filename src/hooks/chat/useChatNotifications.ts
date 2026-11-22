import { MutableRefObject, SetStateAction, useCallback } from 'react';
import { GeminiChatResponse } from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo } from '../../types/chat';
import { AddToastFn } from '../useToasts';

interface UseChatNotificationsParams {
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
}

/**
 * Emits transparent quota/overload/timeout/failover notifications with explicit failure
 * reasons and updates the active model without silently downgrading a pinned choice.
 */
export function useChatNotifications({
  availableModelsRef,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseChatNotificationsParams) {
  const resolveModelName = useCallback(
    (id?: string) => {
      if (!id) return 'model';
      return availableModelsRef.current.find((m) => m.id === id)?.name || id;
    },
    [availableModelsRef]
  );

  return useCallback(
    (response: GeminiChatResponse) => {
      const detailSuffix = response.switchDetail ? ` (${response.switchDetail})` : '';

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
      } else if (response.switchedReason === 'quota') {
        addToast(
          'quota',
          'Rate limit failover',
          `${resolveModelName(response.switchedFrom)} hit quota limits${detailSuffix}. Used ${resolveModelName(response.modelUsed)} for this reply.`
        );
      } else if (response.switchedReason === 'overloaded') {
        addToast(
          'warning',
          'Server overload failover',
          `${resolveModelName(response.switchedFrom)} was overloaded${detailSuffix}. Used ${resolveModelName(response.modelUsed)} for this reply.`
        );
      } else if (response.switchedReason === 'timeout') {
        addToast(
          'warning',
          'Temporary timeout failover',
          `${resolveModelName(response.switchedFrom)} timed out${detailSuffix}. Used ${resolveModelName(response.modelUsed)} for this reply.`
        );
      } else if (response.switchedReason === 'deprecated') {
        addToast(
          'warning',
          'Model unavailable',
          `${resolveModelName(response.switchedFrom)} was unavailable on Google servers${detailSuffix}. Routed to ${resolveModelName(response.modelUsed)}.`
        );
      } else if (response.switchedReason === 'recovered') {
        addToast(
          'success',
          'Latest model restored',
          `Recovered on ${resolveModelName(response.modelUsed)}. Switched back from ${resolveModelName(response.switchedFrom)}.`
        );
      }

      // Never silently overwrite an explicitly pinned model on temporary failover.
      if (
        !settingsRef.current.manualModelPin &&
        response.modelUsed &&
        response.modelUsed !== settingsRef.current.selectedModel &&
        response.modelUsed !== 'Local onboarding'
      ) {
        setAndPersistSettings((prev) => ({ ...prev, selectedModel: response.modelUsed! }));
      }
    },
    [addToast, resolveModelName, setAndPersistSettings, settingsRef]
  );
}
