import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { STORAGE_KEYS } from './services/storageKeys';
import { buildDocumentTitle } from './utils/documentTitle';

describe('App boot smoke test', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.title = '';
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('renders cleanly in default state without crashing and keeps fixed title', () => {
    render(<App />);
    expect(screen.getByText(/Where should we begin\?/i)).toBeInTheDocument();
    expect(document.title).toBe('Syntax');
  });

  it('renders cleanly when dark theme and corrupt/live localStorage data exist', () => {
    localStorage.setItem(
      'syntax_ai_settings_v1',
      JSON.stringify({ theme: 'dark', selectedModel: 'gemini-4-hydrogen' })
    );
    localStorage.setItem('syntax_live_free_models_v5', 'invalid json {{{');
    render(<App />);
    expect(screen.getByText(/Where should we begin\?/i)).toBeInTheDocument();
    expect(document.title).toBe('Syntax');
  });

  it('updates document.title dynamically for active conversations and Settings tabs', () => {
    const savedSession = {
      id: 'session_title_1',
      title: 'React Architecture Notes',
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
      model: 'gemini-2.5-flash',
      messages: [
        {
          id: 'msg_1',
          role: 'user',
          content: 'Explain React architecture',
          timestamp: 1700000000000,
        },
      ],
    };
    localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify([savedSession]));
    localStorage.setItem(STORAGE_KEYS.ACTIVE_SESSION, savedSession.id);

    render(<App />);
    expect(document.title).toBe('React Architecture Notes – Syntax');

    fireEvent.click(screen.getByRole('button', { name: /^Settings$/i }));
    expect(document.title).toBe('Settings · General & API – Syntax');

    fireEvent.click(screen.getByRole('button', { name: /Memory base/i }));
    expect(document.title).toBe('Settings · Memory base – Syntax');

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(document.title).toBe('React Architecture Notes – Syntax');

    fireEvent.click(screen.getByRole('button', { name: /New chat/i }));
    expect(document.title).toBe('Syntax');
  });
});

describe('buildDocumentTitle', () => {
  it('returns plain Syntax when idle with no active messages or overlay', () => {
    expect(buildDocumentTitle({ settingsOpen: false })).toBe('Syntax');
    expect(
      buildDocumentTitle({
        settingsOpen: false,
        activeSessionTitle: 'Unused title',
        hasActiveMessages: false,
      })
    ).toBe('Syntax');
  });

  it('prioritizes overlays over active conversation titles', () => {
    expect(
      buildDocumentTitle({
        settingsOpen: true,
        settingsTabLabel: 'Instructions',
        activeSessionTitle: 'My Chat',
        hasActiveMessages: true,
      })
    ).toBe('Settings · Instructions – Syntax');

    expect(
      buildDocumentTitle({
        settingsOpen: false,
        isRenamingChat: true,
        activeSessionTitle: 'My Chat',
        hasActiveMessages: true,
      })
    ).toBe('Rename chat – Syntax');

    expect(
      buildDocumentTitle({
        settingsOpen: false,
        isDeletingChat: true,
        activeSessionTitle: 'My Chat',
        hasActiveMessages: true,
      })
    ).toBe('Delete chat – Syntax');

    expect(
      buildDocumentTitle({
        settingsOpen: false,
        isViewingImage: true,
        activeSessionTitle: 'My Chat',
        hasActiveMessages: true,
      })
    ).toBe('Image preview – Syntax');
  });

  it('normalizes whitespace and truncates overly long conversation titles', () => {
    const longTitle = 'A '.repeat(40) + 'chat';
    const result = buildDocumentTitle({
      settingsOpen: false,
      activeSessionTitle: longTitle,
      hasActiveMessages: true,
    });
    expect(result.endsWith('... – Syntax')).toBe(true);
    expect(result.length).toBeLessThanOrEqual(72);
  });
});
