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

  it('updates active selectedModel silently on background failover without noisy toasts', () => {
    let currentSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaNotifyKey',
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

    expect(addToast).not.toHaveBeenCalled();
    expect(currentSettings.selectedModel).toBe('gemini-3.5-flash-lite');
  });

  it('refreshes availableModels silently when a model is pruned and alerts only on safety or full exhaustion', () => {
    let currentSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaNotifyKey',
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

    expect(addToast).not.toHaveBeenCalled();
    expect(setAvailableModels).toHaveBeenCalledTimes(1);
    expect(currentSettings.selectedModel).toBe('gemini-3.5-flash-lite');

    act(() => {
      result.current({
        text: '',
        modelUsed: 'gemini-3.5-flash-lite',
        latencyMs: 300,
        estimatedTokens: 0,
        isSafetyBlocked: true,
      });
    });
    expect(addToast).toHaveBeenCalledWith(
      'warning',
      'Safety filter triggered',
      expect.stringContaining('safety guidelines')
    );
  });
});
