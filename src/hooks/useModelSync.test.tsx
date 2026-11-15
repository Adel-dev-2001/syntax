import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { useCallback, useRef, useState } from 'react';
import { useModelSync } from './useModelSync';
import { DEFAULT_SETTINGS } from '../services/storageService';
import * as geminiApi from '../services/geminiApi';

function SyncHarness({ apiKey }: { apiKey: string }) {
  const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS, apiKey });
  const settingsRef = useRef(settings);
  settingsRef.current = { ...settings, apiKey };

  const addToast = useCallback(() => {}, []);
  const { availableModels, isSyncingModels, isOnline, syncError } = useModelSync({
    apiKey,
    settingsRef,
    setAndPersistSettings: setSettings,
    addToast,
  });

  return (
    <div>
      <span data-testid="syncing">{String(isSyncingModels)}</span>
      <span data-testid="online">{String(isOnline)}</span>
      <span data-testid="error-kind">{syncError?.kind || 'none'}</span>
      <span data-testid="verified">{String(availableModels.some((m) => !m.unverified))}</span>
    </div>
  );
}

describe('useModelSync offline handling and reconnect verification', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('reports offline syncError immediately when offline and auto-verifies when internet reconnects', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    const syncSpy = vi.spyOn(geminiApi, 'syncLiveModelsWithGoogle').mockResolvedValue({
      hasChanges: true,
      updatedModels: [
        {
          id: 'gemini-2.5-flash',
          name: 'Gemini 2.5 Flash',
          badge: 'Stable',
          description: 'Verified model',
          maxTokens: 1048576,
          recommendedFor: 'General development',
          unverified: false,
        },
      ],
      newModelsDetected: [],
      deletedModelsDetected: [],
      unverified: false,
    });

    try {
      render(<SyncHarness apiKey="AIzaSavedOfflineKey" />);

      expect(screen.getByTestId('syncing')).toHaveTextContent('false');
      expect(screen.getByTestId('online')).toHaveTextContent('false');
      expect(screen.getByTestId('error-kind')).toHaveTextContent('offline');
      expect(syncSpy).not.toHaveBeenCalled();

      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });

      await waitFor(() => {
        expect(screen.getByTestId('verified')).toHaveTextContent('true');
      });
      expect(screen.getByTestId('online')).toHaveTextContent('true');
      expect(screen.getByTestId('error-kind')).toHaveTextContent('none');
      expect(syncSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
    }
  });

  it('sets offline syncError when fetch fails with network error despite navigator.onLine being true', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

    vi.spyOn(geminiApi, 'syncLiveModelsWithGoogle').mockRejectedValue(
      new geminiApi.GeminiError('network', 'Network error while contacting Gemini')
    );

    try {
      render(<SyncHarness apiKey="AIzaUnreachableKey" />);

      await waitFor(() => {
        expect(screen.getByTestId('error-kind')).toHaveTextContent('offline');
      });
      expect(screen.getByTestId('syncing')).toHaveTextContent('false');
      expect(screen.getByTestId('verified')).toHaveTextContent('false');
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
    }
  });
});
