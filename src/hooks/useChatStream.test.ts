import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { computeTypewriterStep } from './useChatStream';
import { useChatNotifications } from './chat/useChatNotifications';
import { DEFAULT_SETTINGS } from '../services/storageService';
import { AppSettings, GeminiModelInfo } from '../types/chat';

describe('computeTypewriterStep smooth typewriter buffer cadence', () => {
  it('returns 0 when no characters remain', () => {
    expect(computeTypewriterStep(0, false)).toBe(0);
    expect(computeTypewriterStep(0, true)).toBe(0);
  });

  it('caps active-stream burst advancement smoothly instead of dumping whole SSE chunks at once', () => {
    expect(computeTypewriterStep(10, false)).toBe(1);
    expect(computeTypewriterStep(60, false)).toBe(3);
    expect(computeTypewriterStep(400, false)).toBe(6);
  });

  it('accelerates smoothly to finish draining trailing characters after SSE stream completes', () => {
    expect(computeTypewriterStep(12, true)).toBe(2);
    expect(computeTypewriterStep(200, true)).toBe(15);
    expect(computeTypewriterStep(2000, true)).toBe(18);
  });
});

describe('useChatNotifications failover alerts and preference syncing', () => {
  const sampleModels: GeminiModelInfo[] = [
    {
      id: 'gemini-3.8-flash',
      name: 'Gemini 3.8 Flash',
      badge: 'Newest',
      description: 'Flash model',
      maxTokens: 1_048_576,
      recommendedFor: 'General',
    },
    {
      id: 'gemini-3.5-flash-lite',
      name: 'Gemini 3.5 Flash Lite',
      badge: 'Lite',
      description: 'Fast standby',
      maxTokens: 1_048_576,
      recommendedFor: 'Quick queries',
    },
  ];

  it('emits an overload toast, updates selectedModel, and preserves preferredModelId on temporary 503 failover', () => {
    let currentSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaNotifyKey',
      preferredModelId: 'gemini-3.8-flash',
      selectedModel: 'gemini-3.8-flash',
    };
    const settingsRef = { current: currentSettings };
    const availableModelsRef = { current: sampleModels };
    const addToast = vi.fn();
    const setAndPersistSettings = vi.fn((action) => {
      currentSettings = typeof action === 'function' ? action(currentSettings) : action;
      settingsRef.current = currentSettings;
    });

    const { result } = renderHook(() =>
      useChatNotifications({
        availableModelsRef,
        settingsRef,
        setAndPersistSettings,
        addToast,
      })
    );

    act(() => {
      result.current({
        text: 'Backup answer',
        modelUsed: 'gemini-3.5-flash-lite',
        latencyMs: 500,
        estimatedTokens: 12,
        switchedFrom: 'gemini-3.8-flash',
        switchedReason: 'overload',
      });
    });

    expect(addToast).toHaveBeenCalledWith(
      'info',
      'Gemini 3.8 Flash is temporarily busy',
      expect.stringContaining('Answered with Gemini 3.5 Flash Lite instead.')
    );
    expect(currentSettings.selectedModel).toBe('gemini-3.5-flash-lite');
    expect(currentSettings.preferredModelId).toBe('gemini-3.8-flash');

    // Recovering back to the preferred model announces availability and restores selectedModel.
    act(() => {
      result.current({
        text: 'Recovered answer',
        modelUsed: 'gemini-3.8-flash',
        latencyMs: 650,
        estimatedTokens: 18,
      });
    });

    expect(addToast).toHaveBeenLastCalledWith(
      'success',
      'Gemini 3.8 Flash is available again',
      expect.stringContaining('Gemini 3.8 Flash')
    );
    expect(currentSettings.selectedModel).toBe('gemini-3.8-flash');
  });

  it('emits a warning toast and clears preferredModelId when a pinned model is unavailable on the key', () => {
    let currentSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaNotifyKey',
      preferredModelId: 'gemini-3.8-flash',
      selectedModel: 'gemini-3.8-flash',
    };
    const settingsRef = { current: currentSettings };
    const availableModelsRef = { current: sampleModels };
    const setAvailableModels = vi.fn();
    const addToast = vi.fn();
    const setAndPersistSettings = vi.fn((action) => {
      currentSettings = typeof action === 'function' ? action(currentSettings) : action;
      settingsRef.current = currentSettings;
    });

    const { result } = renderHook(() =>
      useChatNotifications({
        availableModelsRef,
        setAvailableModels,
        settingsRef,
        setAndPersistSettings,
        addToast,
      })
    );

    act(() => {
      result.current({
        text: 'Fallback answer',
        modelUsed: 'gemini-3.5-flash-lite',
        latencyMs: 420,
        estimatedTokens: 10,
        switchedFrom: 'gemini-3.8-flash',
        switchedReason: 'deprecated',
      });
    });

    expect(addToast).toHaveBeenCalledWith(
      'warning',
      'Gemini 3.8 Flash unavailable on this key',
      expect.stringContaining('Answered with Gemini 3.5 Flash Lite instead.')
    );
    expect(setAvailableModels).toHaveBeenCalledTimes(1);
    expect(currentSettings.selectedModel).toBe('gemini-3.5-flash-lite');
    expect(currentSettings.preferredModelId).toBe('');
  });
});
