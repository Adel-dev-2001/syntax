import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useSettings } from './useSettings';
import { STORAGE_KEYS } from '../services/storageKeys';

function ThemeProbe() {
  const { settings } = useSettings();
  return <div data-testid="theme">{settings.theme}</div>;
}

describe('useSettings zero-flicker dark theme initialization', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.className = '';
  });

  it('reads stored dark theme synchronously on initial render without wiping the .dark class', () => {
    document.documentElement.classList.add('dark');
    localStorage.setItem(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ theme: 'dark', selectedModel: 'gemini-2.5-flash' })
    );

    render(<ThemeProbe />);

    expect(screen.getByTestId('theme')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.classList.contains('light')).toBe(false);
  });
});
