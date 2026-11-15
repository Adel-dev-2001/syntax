import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App boot smoke test', () => {
  it('renders cleanly in default state without crashing', () => {
    localStorage.clear();
    sessionStorage.clear();
    render(<App />);
    expect(screen.getByText(/Where should we begin\?/i)).toBeInTheDocument();
  });

  it('renders cleanly when dark theme and corrupt/live localStorage data exist', () => {
    localStorage.setItem(
      'syntax_ai_settings_v1',
      JSON.stringify({ theme: 'dark', selectedModel: 'gemini-4-hydrogen' })
    );
    localStorage.setItem('syntax_live_free_models_v5', 'invalid json {{{');
    render(<App />);
    expect(screen.getByText(/Where should we begin\?/i)).toBeInTheDocument();
  });
});
