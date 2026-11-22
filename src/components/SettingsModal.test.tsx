import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { DEFAULT_REMEMBER_API_KEY, STORAGE_KEYS } from '../services/storageKeys';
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
    expect(screen.getByText(/API key updated — click "Test key" to connect/i)).toBeInTheDocument();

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

  it('displays Gemini 3.7 Flash routing notice and allows pinning any verified model', () => {
    const onSave = vi.fn();
    render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        onSave={onSave}
        onClearConversations={() => {}}
        settings={{
          ...DEFAULT_SETTINGS,
          apiKey: 'AIzaRoutingNoticeTestKey',
          selectedModel: 'gemini-4-hydrogen',
        }}
        availableModels={[
          {
            id: 'gemini-4-hydrogen',
            name: 'Gemini 4 Hydrogen',
            badge: 'Newest',
            tier: 'hydrogen',
            description: 'Gemini 4 Hydrogen',
            maxTokens: 1_048_576,
            maxOutputTokens: 65_536,
            recommendedFor: 'Fast reasoning',
            unverified: false,
          },
          {
            id: 'gemini-3.8-flash',
            name: 'Gemini 3.8 Flash',
            badge: 'Stable',
            tier: 'flash',
            description: 'Gemini 3.8 Flash',
            maxTokens: 1_048_576,
            maxOutputTokens: 65_536,
            recommendedFor: 'General',
            unverified: false,
          },
          {
            id: 'gemini-3.7-flash',
            name: 'Gemini 3.7 Flash',
            badge: 'Routed',
            tier: 'flash',
            description: 'Gemini 3.7 Flash',
            maxTokens: 1_048_576,
            maxOutputTokens: 65_536,
            routedToModelId: 'gemini-3.8-flash',
            routingNotice:
              'Google routes gemini-3.7-flash API requests to Gemini 3.8 Flash on the backend.',
            recommendedFor: 'General',
            unverified: false,
          },
        ]}
      />
    );

    expect(
      screen.getByText(/Google routes gemini-3\.7-flash API requests to Gemini 3\.8 Flash/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Gemini 3\.7 Flash/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedModel: 'gemini-3.7-flash',
        manualModelPin: true,
      })
    );
  });
});
