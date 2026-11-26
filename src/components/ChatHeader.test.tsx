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

  it('shows Fallback pill when preferred manual model fell back to a standby model', () => {
    render(
      <ChatHeader
        currentModel="gemini-3.5-flash-lite"
        preferredModelId="gemini-3.8-flash"
        sidebarOpen={false}
        onToggleSidebar={() => {}}
        theme="light"
        onToggleTheme={() => {}}
        isApiConfigured={true}
        isSyncingModels={false}
        availableModels={[
          {
            id: 'gemini-3.5-flash-lite',
            name: 'Gemini 3.5 Flash Lite',
            badge: 'Lite',
            description: 'Standby model',
            maxTokens: 1_048_576,
            recommendedFor: 'Fast queries',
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

    expect(screen.getByText('Gemini 3.5 Flash Lite')).toBeInTheDocument();
    expect(screen.getByText('Fallback')).toBeInTheDocument();
    expect(screen.getByTitle(/Gemini 3\.8 Flash is temporarily unavailable/i)).toBeInTheDocument();
  });
});
