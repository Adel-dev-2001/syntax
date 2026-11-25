import { SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings } from '../types/chat';
import { StorageService } from '../services/storageService';
import { getCachedAvailableModels, isForbiddenOrObsoleteModel } from '../services/geminiApi';

function loadInitialSettings(): AppSettings {
  const loadedSettings = StorageService.getSettings();
  const cachedModels = getCachedAvailableModels();

  if (
    !loadedSettings.selectedModel ||
    loadedSettings.selectedModel === 'Syntax Onboard Engine' ||
    isForbiddenOrObsoleteModel(loadedSettings.selectedModel)
  ) {
    loadedSettings.selectedModel = cachedModels[0]?.id || 'gemini-2.5-flash';
    StorageService.saveSettings(loadedSettings);
  }

  return loadedSettings;
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const settingsRef = useRef<AppSettings>(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Keep <html> dark/light class and color-scheme synchronized with active theme
  useEffect(() => {
    const root = document.documentElement;
    const currentTheme = settings.theme || 'light';
    if (currentTheme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.style.colorScheme = 'dark';
      root.style.backgroundColor = '#0c0d12';
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
      root.style.colorScheme = 'light';
      root.style.backgroundColor = '#fafafa';
    }
  }, [settings.theme]);

  const setAndPersistSettings = useCallback((action: SetStateAction<AppSettings>) => {
    setSettings((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      settingsRef.current = next;
      StorageService.saveSettings(next);
      return next;
    });
  }, []);

  const handleSetTheme = useCallback(
    (theme: 'light' | 'dark') => {
      setAndPersistSettings((prev) => ({
        ...prev,
        theme,
      }));
    },
    [setAndPersistSettings]
  );

  const handleToggleTheme = useCallback(() => {
    setAndPersistSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, [setAndPersistSettings]);

  return {
    settings,
    settingsRef,
    setSettingsDirectly: setSettings,
    setAndPersistSettings,
    handleSetTheme,
    handleToggleTheme,
  };
}
