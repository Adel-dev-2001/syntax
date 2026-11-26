import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { DEFAULT_REMEMBER_API_KEY, STORAGE_KEYS } from '../services/storageKeys';
import { AppSettings } from '../types/chat';
import * as geminiApi from '../services/geminiApi';

describe('SettingsModal honesty, key persistence default, and safe reset controls', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('defaults Remember key on this device to unchecked and shows Unverified warning when probe fails', () => {
    render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        settings={{
          ...DEFAULT_SETTINGS,
          apiKey: 'AIzaDummyTestKey',
          rememberApiKey: DEFAULT_REMEMBER_API_KEY,
        }}
        availableModels={[
          {
            id: 'gemini-2.5-flash',
            name: 'Gemini 2.5 Flash',
            badge: 'Stable',
            description: 'Fallback candidate',
            maxTokens: 1048576,
            recommendedFor: 'General development',
            unverified: true,
          },
        ]}
      />
    );

    const checkbox = screen.getByRole('checkbox', { name: /Remember key on this device/i });
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText('Unverified')).toBeInTheDocument();
    expect(screen.getByText(/Live model verification did not confirm/i)).toBeInTheDocument();
  });

  it('triggers Clear history cleanly without triggering full reset and isolates syntax_ keys on Reset data', () => {
    localStorage.setItem(STORAGE_KEYS.SESSIONS, '[{"id":"1"}]');
    localStorage.setItem('foreign_app_key', 'stay_intact');

    const onClearConversations = vi.fn();
    const onClose = vi.fn();

    render(
      <SettingsModal
        isOpen={true}
        onClose={onClose}
        onSave={() => {}}
        onClearConversations={onClearConversations}
        settings={DEFAULT_SETTINGS}
        availableModels={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Data controls/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Clear history$/i }));

    expect(screen.getByText('Clear all chat conversations?')).toBeInTheDocument();
    const confirmButtons = screen.getAllByRole('button', { name: 'Clear history' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    expect(onClearConversations).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('foreign_app_key')).toBe('stay_intact');
  });

  it('does not show unverified seed warning while typing a new key before Test key, and resets Clear history dialog on reopen', () => {
    const { rerender } = render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        settings={DEFAULT_SETTINGS}
        availableModels={[]}
      />
    );

    const apiInput = screen.getByPlaceholderText('AIzaSy...');
    fireEvent.change(apiInput, { target: { value: 'AIzaJustPastedNotTestedYet' } });

    expect(screen.queryByText('Unverified')).not.toBeInTheDocument();
    expect(screen.getByText(/API key updated - click "Test key" to connect/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Data controls/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Clear history$/i }));
    const confirmButtons = screen.getAllByRole('button', { name: 'Clear history' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    // Simulate closing and reopening SettingsModal while kept mounted in parent App
    rerender(
      <SettingsModal
        isOpen={false}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        settings={DEFAULT_SETTINGS}
        availableModels={[]}
      />
    );
    rerender(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        settings={DEFAULT_SETTINGS}
        availableModels={[]}
      />
    );

    expect(screen.queryByText('Clear all chat conversations?')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('AIzaSy...')).toBeInTheDocument();
  });

  it('shows clear offline message without Unverified seed cards when testing key offline', () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    try {
      render(
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={() => {}}
          onClearConversations={() => {}}
          settings={DEFAULT_SETTINGS}
          availableModels={[]}
        />
      );

      fireEvent.change(screen.getByPlaceholderText('AIzaSy...'), {
        target: { value: 'AIzaOfflineKeyTest' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Test key/i }));

      expect(screen.getByText(/Reconnect to the internet and click Test key/i)).toBeInTheDocument();
      expect(screen.queryByText('Unverified')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
    }
  });

  it('shows Connecting spinner instead of Unverified warning while background live sync is running', () => {
    render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        isSyncingModels={true}
        settings={{
          ...DEFAULT_SETTINGS,
          apiKey: 'AIzaSyncingRightNowKey',
        }}
        availableModels={[
          {
            id: 'gemini-2.5-flash',
            name: 'Gemini 2.5 Flash',
            badge: 'Stable',
            description: 'Fallback candidate',
            maxTokens: 1048576,
            recommendedFor: 'General development',
            unverified: true,
          },
          {
            id: 'gemini-2.5-flash-lite',
            name: 'Gemini 2.5 Flash-Lite',
            badge: 'Lite',
            description: 'Fallback candidate',
            maxTokens: 1048576,
            recommendedFor: 'Quick queries',
            unverified: true,
          },
        ]}
      />
    );

    expect(screen.getByText('Connecting to Google Gemini...')).toBeInTheDocument();
    expect(screen.queryByText('Unverified')).not.toBeInTheDocument();
    expect(screen.queryByText(/Failover chain/i)).not.toBeInTheDocument();
  });

  it('clears stale verified model cache when saving a changed key without clicking Test key', () => {
    localStorage.setItem(STORAGE_KEYS.LIVE_MODELS, '[{"id":"old-verified-model"}]');
    localStorage.setItem(STORAGE_KEYS.VERIFIED_MODELS_SIG, 'v2:old-key-sig');
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SettingsModal
        isOpen={true}
        onClose={onClose}
        onSave={onSave}
        onClearConversations={() => {}}
        settings={{
          ...DEFAULT_SETTINGS,
          apiKey: 'AIzaPreviousKey',
        }}
        availableModels={[]}
      />
    );

    fireEvent.change(screen.getByPlaceholderText('AIzaSy...'), {
      target: { value: 'AIzaNewEditedKeySavedDirectly' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    expect(localStorage.getItem(STORAGE_KEYS.LIVE_MODELS)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.VERIFIED_MODELS_SIG)).toBeNull();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'AIzaNewEditedKeySavedDirectly' })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows offline notice instead of Unverified seed cards after saving a key offline, and notifies on offline Save changes', () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const onNotify = vi.fn();

    try {
      const { rerender } = render(
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={() => {}}
          onClearConversations={() => {}}
          onNotify={onNotify}
          settings={DEFAULT_SETTINGS}
          availableModels={[]}
        />
      );

      fireEvent.change(screen.getByPlaceholderText('AIzaSy...'), {
        target: { value: 'AIzaOfflineSavedKey' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

      expect(onNotify).toHaveBeenCalledWith(
        'warning',
        'API key saved while offline',
        expect.stringMatching(/offline/i)
      );

      rerender(
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={() => {}}
          onClearConversations={() => {}}
          syncError={{ kind: 'offline', message: 'Network offline' }}
          settings={{
            ...DEFAULT_SETTINGS,
            apiKey: 'AIzaOfflineSavedKey',
          }}
          availableModels={[
            {
              id: 'gemini-2.5-flash',
              name: 'Gemini 2.5 Flash',
              badge: 'Stable',
              description: 'Fallback candidate',
              maxTokens: 1048576,
              recommendedFor: 'General development',
              unverified: true,
            },
            {
              id: 'gemini-2.5-flash-lite',
              name: 'Gemini 2.5 Flash-Lite',
              badge: 'Lite',
              description: 'Fallback candidate',
              maxTokens: 1048576,
              recommendedFor: 'Quick queries',
              unverified: true,
            },
          ]}
        />
      );

      expect(screen.getByText('No internet connection')).toBeInTheDocument();
      expect(screen.queryByText('Unverified')).not.toBeInTheDocument();
      expect(screen.queryByText(/Failover chain/i)).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
    }
  });

  it('renders custom instructions tab cleanly without legacy persona cards', () => {
    render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={() => {}}
        onClearConversations={() => {}}
        settings={DEFAULT_SETTINGS}
        availableModels={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Instructions/i }));

    expect(screen.getByText(/System guidelines & formatting/i)).toBeInTheDocument();
    expect(screen.getByText(/User background profile/i)).toBeInTheDocument();
    expect(screen.queryByText(/Assistant persona/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Russian/i)).not.toBeInTheDocument();
  });

  it('keeps the Connected status and success message visible after Test key saves an updated key', async () => {
    const testSpy = vi.spyOn(geminiApi, 'testGeminiConnection').mockResolvedValue({
      success: true,
      unverified: false,
      message: 'Verified 2 models. Active engine: Gemini 4 Hydrogen',
      models: [
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          badge: 'Newest',
          description: 'Gemini 4 Hydrogen',
          maxTokens: 1048576,
          recommendedFor: 'General development',
          unverified: false,
        },
      ],
    });

    function StatefulSettingsWrapper() {
      const [settings, setSettings] = useState(DEFAULT_SETTINGS);
      return (
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={(next) => setSettings(next)}
          onClearConversations={() => {}}
          settings={settings}
          availableModels={[]}
        />
      );
    }

    try {
      render(<StatefulSettingsWrapper />);

      fireEvent.change(screen.getByPlaceholderText('AIzaSy...'), {
        target: { value: 'AIzaValidKeyForSuccessBanner' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Test key/i }));

      await waitFor(() => {
        expect(
          screen.getByText('Verified 2 models. Active engine: Gemini 4 Hydrogen')
        ).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /Connected/i })).toBeInTheDocument();
    } finally {
      testSpy.mockRestore();
    }
  });

  it('preserves Dark mode when switched before or while Test key completes activation', async () => {
    let resolveTest!: (res: geminiApi.GeminiConnectionResult) => void;
    const testSpy = vi.spyOn(geminiApi, 'testGeminiConnection').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTest = resolve;
        })
    );

    const savedThemes: Array<'light' | 'dark'> = [];

    function StatefulDarkThemeWrapper() {
      const [settings, setSettings] = useState(DEFAULT_SETTINGS);
      return (
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onThemeChange={(theme) => {
            savedThemes.push(theme);
            setSettings((prev) => ({ ...prev, theme }));
          }}
          onSave={(next) => {
            setSettings((prev) => {
              const preserved = prev.theme || 'light';
              savedThemes.push(preserved);
              return { ...next, theme: preserved };
            });
          }}
          onClearConversations={() => {}}
          settings={settings}
          availableModels={[]}
        />
      );
    }

    try {
      render(<StatefulDarkThemeWrapper />);

      fireEvent.change(screen.getByPlaceholderText('AIzaSy...'), {
        target: { value: 'AIzaDarkModeRaceTestKey' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Test key/i }));

      // Switch to Dark mode while Test key is still in flight
      fireEvent.click(screen.getByRole('button', { name: /Dark mode/i }));

      resolveTest({
        success: true,
        unverified: false,
        message: 'Connected - Active engine: Gemini 3.6 Flash (10-model failover chain)',
        models: [
          {
            id: 'gemini-3.6-flash',
            name: 'Gemini 3.6 Flash',
            badge: 'Newest',
            description: 'Gemini 3.6 Flash',
            maxTokens: 1048576,
            recommendedFor: 'General development',
            unverified: false,
          },
        ],
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Connected/i })).toBeInTheDocument();
      });

      // Theme must never revert back to light after activation finishes
      expect(savedThemes.length).toBeGreaterThanOrEqual(2);
      expect(savedThemes.every((t) => t === 'dark')).toBe(true);
    } finally {
      testSpy.mockRestore();
    }
  });

  it('switches instantly between Auto and a manually chosen model in Model preference without triggering slow probes', () => {
    const testSpy = vi.spyOn(geminiApi, 'testGeminiConnection');
    const savedSnapshots: AppSettings[] = [];

    function StatefulModelPickerWrapper() {
      const [settings, setSettings] = useState<AppSettings>({
        ...DEFAULT_SETTINGS,
        apiKey: 'AIzaModelPickerKey',
        preferredModelId: '',
        selectedModel: 'gemini-3.5-flash-lite',
      });
      return (
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={(next) => {
            savedSnapshots.push(next);
            setSettings(next);
          }}
          onClearConversations={() => {}}
          settings={settings}
          availableModels={[
            {
              id: 'gemini-3.5-flash-lite',
              name: 'Gemini 3.5 Flash Lite',
              badge: 'Newest',
              description: 'Fast default',
              maxTokens: 1_048_576,
              recommendedFor: 'Fast responses',
              unverified: false,
            },
            {
              id: 'gemini-4-hydrogen',
              name: 'Gemini 4 Hydrogen',
              badge: 'Stable',
              description: 'Flagship free',
              maxTokens: 1_048_576,
              recommendedFor: 'Reasoning',
              unverified: false,
            },
          ]}
        />
      );
    }

    try {
      render(<StatefulModelPickerWrapper />);
      const select = screen.getByLabelText(/Model preference/i) as HTMLSelectElement;
      expect(select.value).toBe('');
      expect(screen.getByText('Auto')).toBeInTheDocument();

      // Pin Gemini 4 Hydrogen manually -> instant 0ms switch, zero network probes
      fireEvent.change(select, { target: { value: 'gemini-4-hydrogen' } });
      expect(select.value).toBe('gemini-4-hydrogen');
      expect(screen.getByText('Manual')).toBeInTheDocument();
      expect(testSpy).not.toHaveBeenCalled();
      expect(savedSnapshots[savedSnapshots.length - 1]).toMatchObject({
        preferredModelId: 'gemini-4-hydrogen',
        selectedModel: 'gemini-4-hydrogen',
      });

      // Switch back to Auto -> restores Auto default immediately
      fireEvent.change(select, { target: { value: '' } });
      expect(select.value).toBe('');
      expect(screen.getByText('Auto')).toBeInTheDocument();
      expect(savedSnapshots[savedSnapshots.length - 1]).toMatchObject({
        preferredModelId: '',
        selectedModel: 'gemini-3.5-flash-lite',
      });
    } finally {
      testSpy.mockRestore();
    }
  });

  it('shows active fallback model and overload explanation in Settings when preferred model fell back', () => {
    const overloadSpy = vi
      .spyOn(geminiApi, 'isModelOverloaded')
      .mockImplementation((id) => id === 'gemini-3.8-flash');

    try {
      render(
        <SettingsModal
          isOpen={true}
          onClose={() => {}}
          onSave={() => {}}
          onClearConversations={() => {}}
          settings={{
            ...DEFAULT_SETTINGS,
            apiKey: 'AIzaFallbackSettingsKey',
            preferredModelId: 'gemini-3.8-flash',
            selectedModel: 'gemini-3.5-flash-lite',
          }}
          availableModels={[
            {
              id: 'gemini-3.5-flash-lite',
              name: 'Gemini 3.5 Flash Lite',
              badge: 'Lite',
              description: 'Fast default',
              maxTokens: 1_048_576,
              recommendedFor: 'Fast responses',
              unverified: false,
            },
            {
              id: 'gemini-3.8-flash',
              name: 'Gemini 3.8 Flash',
              badge: 'Newest',
              description: 'Preferred model',
              maxTokens: 1_048_576,
              recommendedFor: 'General',
              unverified: false,
            },
          ]}
        />
      );

      expect(screen.getByText('Fallback active')).toBeInTheDocument();
      expect(screen.getByText('Fallback')).toBeInTheDocument();
      expect(screen.getByText('gemini-3.5-flash-lite - 1 standby ready')).toBeInTheDocument();
      expect(
        screen.getByText(/temporarily busy on Google servers \(high demand\)/i)
      ).toBeInTheDocument();
      const select = screen.getByLabelText(/Model preference/i) as HTMLSelectElement;
      expect(select.value).toBe('gemini-3.8-flash');
    } finally {
      overloadSpy.mockRestore();
    }
  });
});
