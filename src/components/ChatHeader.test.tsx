import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChatHeader } from './ChatHeader';

describe('ChatHeader model status pill', () => {
  const unverifiedSeed = [
    {
      id: 'gemini-2.5-flash',
      name: 'Gemini 2.5 Flash',
      badge: 'Stable',
      description: 'Fallback candidate',
      maxTokens: 1048576,
      recommendedFor: 'General development',
      unverified: true,
    },
  ];

  it('shows Connecting... pill instead of an unverified model name while live sync is running', () => {
    render(
      <ChatHeader
        currentModel="gemini-2.5-flash"
        sidebarOpen={false}
        onToggleSidebar={() => {}}
        theme="light"
        onToggleTheme={() => {}}
        isApiConfigured={true}
        isSyncingModels={true}
        availableModels={unverifiedSeed}
      />
    );

    expect(screen.getByText('Connecting...')).toBeInTheDocument();
    expect(screen.queryByText('Gemini 2.5 Flash')).not.toBeInTheDocument();
  });

  it('shows verified model pill even if background refresh sync is running', () => {
    render(
      <ChatHeader
        currentModel="gemini-2.5-flash"
        sidebarOpen={false}
        onToggleSidebar={() => {}}
        theme="light"
        onToggleTheme={() => {}}
        isApiConfigured={true}
        isSyncingModels={true}
        availableModels={[{ ...unverifiedSeed[0], unverified: false }]}
      />
    );

    expect(screen.getByText('Gemini 2.5 Flash')).toBeInTheDocument();
    expect(screen.queryByText('Connecting...')).not.toBeInTheDocument();
  });

  it('shows Offline pill instead of unverified model name when internet is unavailable', () => {
    render(
      <ChatHeader
        currentModel="gemini-2.5-flash"
        sidebarOpen={false}
        onToggleSidebar={() => {}}
        theme="light"
        onToggleTheme={() => {}}
        isApiConfigured={true}
        isSyncingModels={false}
        isOnline={false}
        syncError={{ kind: 'offline', message: 'Offline' }}
        availableModels={unverifiedSeed}
      />
    );

    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.queryByText('Gemini 2.5 Flash')).not.toBeInTheDocument();
  });
});
