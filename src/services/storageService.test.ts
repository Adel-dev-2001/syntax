import { describe, it, expect, beforeEach } from 'vitest';
import {
  StorageService,
  DEFAULT_SETTINGS,
  formatSessionAsJson,
  formatSessionAsMarkdown,
  resolveSessionModelDisplay,
  sanitizeExportFilename,
} from './storageService';
import { DEFAULT_REMEMBER_API_KEY, STORAGE_KEYS, STORAGE_KEY_PREFIX } from './storageKeys';
import { ChatSession } from '../types/chat';

describe('storageKeys and StorageService security isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('prefixes every application storage key with syntax_', () => {
    for (const key of Object.values(STORAGE_KEYS)) {
      expect(key.startsWith(STORAGE_KEY_PREFIX)).toBe(true);
    }
  });

  it('clears only syntax_ keys in clearAll and preserves foreign keys', () => {
    localStorage.setItem(STORAGE_KEYS.SESSIONS, '[]');
    localStorage.setItem(STORAGE_KEYS.SETTINGS, '{}');
    localStorage.setItem(STORAGE_KEYS.API_KEY, 'secret-local');
    localStorage.setItem('other_project_token', 'keep-local');
    sessionStorage.setItem(STORAGE_KEYS.API_KEY, 'secret-session');
    sessionStorage.setItem('unrelated_session_key', 'keep-session');

    StorageService.clearAll();

    expect(localStorage.getItem(STORAGE_KEYS.SESSIONS)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.SETTINGS)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.API_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.API_KEY)).toBeNull();

    expect(localStorage.getItem('other_project_token')).toBe('keep-local');
    expect(sessionStorage.getItem('unrelated_session_key')).toBe('keep-session');
  });

  it('stores API keys in sessionStorage by default and never inside settings JSON', () => {
    expect(DEFAULT_REMEMBER_API_KEY).toBe(false);

    StorageService.saveSettings({
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaTestSessionKey123456',
    });

    expect(sessionStorage.getItem(STORAGE_KEYS.API_KEY)).toBe('AIzaTestSessionKey123456');
    expect(localStorage.getItem(STORAGE_KEYS.API_KEY)).toBeNull();

    const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    expect(rawSettings).not.toBeNull();
    expect(rawSettings).not.toContain('AIzaTestSessionKey123456');
    expect(JSON.parse(rawSettings || '{}')).not.toHaveProperty('apiKey');

    const loaded = StorageService.getSettings();
    expect(loaded.apiKey).toBe('AIzaTestSessionKey123456');
    expect(loaded.rememberApiKey).toBe(false);
  });

  it('moves API key between sessionStorage and localStorage when rememberApiKey toggles', () => {
    StorageService.saveSettings({
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaTestToggleKey123456',
      rememberApiKey: true,
    });

    expect(localStorage.getItem(STORAGE_KEYS.API_KEY)).toBe('AIzaTestToggleKey123456');
    expect(sessionStorage.getItem(STORAGE_KEYS.API_KEY)).toBeNull();

    StorageService.saveSettings({
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaTestToggleKey123456',
      rememberApiKey: false,
    });

    expect(sessionStorage.getItem(STORAGE_KEYS.API_KEY)).toBe('AIzaTestToggleKey123456');
    expect(localStorage.getItem(STORAGE_KEYS.API_KEY)).toBeNull();
  });

  it('migrates legacy inline apiKey out of settings JSON on read', () => {
    localStorage.setItem(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({
        selectedModel: 'gemini-2.5-flash',
        apiKey: 'AIzaLegacyInlineKey',
      })
    );

    const loaded = StorageService.getSettings();
    expect(loaded.apiKey).toBe('AIzaLegacyInlineKey');
    expect(sessionStorage.getItem(STORAGE_KEYS.API_KEY)).toBe('AIzaLegacyInlineKey');

    const cleanedSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    expect(cleanedSettings).not.toContain('AIzaLegacyInlineKey');
    expect(JSON.parse(cleanedSettings || '{}')).not.toHaveProperty('apiKey');
  });

  it('never leaks API keys or settings in Markdown or JSON session exports', () => {
    const secret = 'AIzaSuperSecretExportKey999';
    StorageService.saveSettings({
      ...DEFAULT_SETTINGS,
      apiKey: secret,
      rememberApiKey: true,
    });

    const session: ChatSession = {
      id: 'session_1',
      title: 'Test Session',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      model: 'gemini-2.5-flash',
      personaId: 'syntax-coder',
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Explain binary search',
          timestamp: 1700000000000,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Binary search splits a sorted range in half.',
          timestamp: 1700000001000,
        },
      ],
    };

    const md = formatSessionAsMarkdown(session);
    const json = formatSessionAsJson(session);

    expect(md).not.toContain(secret);
    expect(json).not.toContain(secret);
    expect(json).not.toContain('rememberApiKey');
  });

  it('keeps getSessions read-only without rewriting localStorage', () => {
    const initialRaw = JSON.stringify([
      {
        id: 's1',
        title: 'Normal chat',
        createdAt: 1000,
        updatedAt: 2000,
        model: 'gemini-2.5-flash',
        personaId: 'syntax-coder',
        messages: [
          { id: 'm1', role: 'user', content: 'Hello', timestamp: 1000 },
          { id: 'm2', role: 'assistant', content: 'Error bubble', timestamp: 1500, error: true },
        ],
      },
    ]);
    localStorage.setItem(STORAGE_KEYS.SESSIONS, initialRaw);

    const sessions = StorageService.getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].messages).toHaveLength(1);
    expect(localStorage.getItem(STORAGE_KEYS.SESSIONS)).toBe(initialRaw);
  });

  it('clears only conversation history in clearConversations while keeping API key and settings', () => {
    StorageService.saveSettings({
      ...DEFAULT_SETTINGS,
      apiKey: 'AIzaKeepMyKey1234',
      userCustomInstructions: 'Senior systems engineer',
    });
    StorageService.saveSessions([
      {
        id: 's_keep',
        title: 'Temporary thread',
        createdAt: 1000,
        updatedAt: 1000,
        model: 'gemini-2.5-flash',
        personaId: 'syntax-coder',
        messages: [{ id: 'm1', role: 'user', content: 'Hi', timestamp: 1000 }],
      },
    ]);
    StorageService.setActiveSessionId('s_keep');

    StorageService.clearConversations();

    expect(StorageService.getSessions()).toEqual([]);
    expect(StorageService.getActiveSessionId()).toBeNull();
    expect(StorageService.getSettings().apiKey).toBe('AIzaKeepMyKey1234');
    expect(StorageService.getSettings().userCustomInstructions).toBe('Senior systems engineer');
  });

  it('reports actual message model or Local onboarding in export headers instead of stale session fallback', () => {
    const onboardingSession: ChatSession = {
      id: 's_onboard',
      title: 'Setup help',
      createdAt: 1000,
      updatedAt: 1000,
      model: 'gemini-2.5-flash',
      personaId: 'syntax-coder',
      messages: [
        { id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 },
        {
          id: 'a1',
          role: 'assistant',
          content: 'Configure your API key',
          model: 'Local onboarding',
          timestamp: 1001,
        },
      ],
    };

    expect(resolveSessionModelDisplay(onboardingSession)).toBe(
      'Local onboarding (No model was called)'
    );
    expect(formatSessionAsMarkdown(onboardingSession)).toContain(
      '*Model: Local onboarding (No model was called)*'
    );
  });

  it('preserves image-only messages with empty content on saveSessions/getSessions while filtering truly empty turns', () => {
    const sampleImage = 'data:image/png;base64,iVBORw0KGgo=';
    StorageService.saveSessions([
      {
        id: 's_img_only',
        title: 'Image prompt',
        createdAt: 1000,
        updatedAt: 1000,
        model: 'gemini-2.5-flash',
        messages: [
          { id: 'u_img', role: 'user', content: '', images: [sampleImage], timestamp: 1000 },
          { id: 'u_empty', role: 'user', content: '', timestamp: 1001 },
          { id: 'a1', role: 'assistant', content: 'I see a small pixel.', timestamp: 1002 },
        ],
      },
    ]);

    const loaded = StorageService.getSessions();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].messages.map((m) => m.id)).toEqual(['u_img', 'a1']);
    expect(loaded[0].messages[0].images).toEqual([sampleImage]);

    const md = formatSessionAsMarkdown(loaded[0]);
    expect(md).toContain('*[Attached 1 Image(s)]*');
  });

  it('sanitizes export filenames while preserving Arabic, Russian, and English Unicode text', () => {
    /* cspell:disable */
    expect(sanitizeExportFilename('بحث ثنائي في C++')).toBe('بحث_ثنائي_في_C++');
    expect(sanitizeExportFilename('Алгоритм Дейкстры / Графы?')).toBe('Алгоритм_Дейкстры_Графы');
    /* cspell:enable */
    expect(sanitizeExportFilename('a/b:c*d?e"f<g>h|i')).toBe('a_b_c_d_e_f_g_h_i');
    expect(sanitizeExportFilename('...   ///  ')).toBe('chat');
    expect(sanitizeExportFilename('x'.repeat(90)).length).toBe(60);
  });
});
