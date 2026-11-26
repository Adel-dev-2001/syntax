import { SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings } from '../types/chat';
import { StorageService } from '../services/storageService';
import {
  DEFAULT_FREE_MODELS,
  getCachedAvailableModels,
  isForbiddenOrObsoleteModel,
} from '../services/geminiApi';

function loadInitialSettings(): AppSettings {
  const loadedSettings = StorageService.getSettings();
  const cachedModels = getCachedAvailableModels();

  if (!loadedSettings.selectedModel || isForbiddenOrObsoleteModel(loadedSettings.selectedModel)) {
    loadedSettings.selectedModel =
      cachedModels[0]?.id || DEFAULT_FREE_MODELS[0]?.id || 'gemini-3.5-flash-lite';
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
    const next = typeof action === 'function' ? action(settingsRef.current) : action;
    settingsRef.current = next;
    StorageService.saveSettings(next);
    setSettings(next);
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
