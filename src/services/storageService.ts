import { AppSettings, ChatSession, MemoryItem } from '../types/chat';
import { exportConversationToPdf } from './pdfExportService';
import { resolveSessionModelDisplay } from './sessionModel';
import { DEFAULT_FREE_MODELS, isForbiddenOrObsoleteModel } from './geminiApi';
import { logger } from './logger';
import { safeStorage, StorageWriteResult } from './safeStorage';
import { DEFAULT_REMEMBER_API_KEY, STORAGE_KEYS, STORAGE_KEY_PREFIX } from './storageKeys';

const DEFAULT_MODEL_ID = DEFAULT_FREE_MODELS[0]?.id || 'gemini-3.5-flash-lite';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  apiKey: '',
  rememberApiKey: DEFAULT_REMEMBER_API_KEY,
  selectedModel: DEFAULT_MODEL_ID,
  preferredModelId: '',
  temperature: 0.7,
  customSystemPrompt: '',
  streamResponse: true,
  memoryEnabled: true,
  memoryItems: [],
  userCustomInstructions: '',
};

interface PersistedSettingsPayload extends Omit<AppSettings, 'apiKey' | 'rememberApiKey'> {
  // Legacy settings stored apiKey inline; typed optionally for one-time migration removal.
  apiKey?: unknown;
}

function readRememberPreference(): boolean {
  const stored = safeStorage.get(STORAGE_KEYS.REMEMBER_API_KEY, 'local');
  if (stored === 'true') return true;
  if (stored === 'false') return false;
  return DEFAULT_REMEMBER_API_KEY;
}

function writeApiKeyToArea(apiKey: string, remember: boolean): void {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    safeStorage.remove(STORAGE_KEYS.API_KEY, 'local');
    safeStorage.remove(STORAGE_KEYS.API_KEY, 'session');
    return;
  }

  if (remember) {
    safeStorage.set(STORAGE_KEYS.API_KEY, trimmed, 'local');
    safeStorage.remove(STORAGE_KEYS.API_KEY, 'session');
  } else {
    safeStorage.set(STORAGE_KEYS.API_KEY, trimmed, 'session');
    safeStorage.remove(STORAGE_KEYS.API_KEY, 'local');
  }
}

export { resolveSessionModelDisplay };

export function formatSessionAsMarkdown(session: ChatSession): string {
  let md = `# Syntax Chat Export: ${session.title}\n`;
  md += `*Generated on: ${new Date(session.createdAt).toLocaleString()}*\n`;
  md += `*Model: ${resolveSessionModelDisplay(session)}*\n\n---\n\n`;

  session.messages
    .filter((msg) => !msg.error)
    .forEach((msg) => {
      const roleName = msg.role === 'user' ? 'User' : 'Syntax';
      const time = new Date(msg.timestamp).toLocaleTimeString();
      md += `### ${roleName} (${time})\n\n`;
      if (msg.images && msg.images.length > 0) {
        md += `*[Attached ${msg.images.length} Image(s)]*\n\n`;
      }
      if (msg.content) {
        md += `${msg.content}\n\n`;
      }
      if (msg.interruptedReason) {
        md += `*[Stream interrupted: ${msg.interruptedReason}]*\n\n`;
      }
      md += `---\n\n`;
    });

  return md;
}

export function formatSessionAsJson(session: ChatSession): string {
  const exportable: ChatSession = {
    ...session,
    messages: (session.messages || []).filter((msg) => !msg.error),
  };
  return JSON.stringify(exportable, null, 2);
}

function triggerDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Preserves Unicode letters/digits (e.g. Arabic/Russian titles) while stripping
 * path separators, control characters, and illegal Windows/Unix filename glyphs.
 */
export function sanitizeExportFilename(rawTitle: string): string {
  const withoutControls = Array.from(rawTitle || '')
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127;
    })
    .join('');

  const cleaned = withoutControls
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 60)
    .replace(/^[._]+|[._]+$/g, '');

  return cleaned || 'chat';
}

export const StorageService = {
  getSessions(): ChatSession[] {
    try {
      const data = safeStorage.get(STORAGE_KEYS.SESSIONS, 'local');
      if (!data) return [];
      const parsed: unknown = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];

      // Keep reads side-effect-free; omit transient error bubbles and empty sessions while preserving image-only turns.
      return (parsed as ChatSession[])
        .map((session) => {
          const cleanMessages = (session.messages || []).filter((msg) =>
            Boolean(
              msg &&
              !msg.error &&
              (msg.content || (Array.isArray(msg.images) && msg.images.length > 0))
            )
          );
          return {
            ...session,
            isPinned: Boolean(session.isPinned),
            model:
              !session.model ||
              (session.model !== 'Local onboarding' && isForbiddenOrObsoleteModel(session.model))
                ? DEFAULT_MODEL_ID
                : session.model,
            messages: cleanMessages,
          };
        })
        .filter((session) => session.messages.length > 0);
    } catch (err: unknown) {
      logger.error('Failed to load chat sessions:', err instanceof Error ? err.message : err);
      return [];
    }
  },

  saveSessions(sessions: ChatSession[]): StorageWriteResult {
    const cleanSessions = sessions.map((session) => ({
      ...session,
      messages: (session.messages || []).filter((msg) => Boolean(msg && !msg.error)),
    }));
    const result = safeStorage.set(STORAGE_KEYS.SESSIONS, JSON.stringify(cleanSessions), 'local');
    if (!result.ok && !result.quotaExceeded) {
      logger.error('Failed to save sessions to browser storage.');
    }
    return result;
  },

  getActiveSessionId(): string | null {
    return safeStorage.get(STORAGE_KEYS.ACTIVE_SESSION, 'local');
  },

  setActiveSessionId(id: string): void {
    safeStorage.set(STORAGE_KEYS.ACTIVE_SESSION, id, 'local');
  },

  getSettings(): AppSettings {
    const rememberApiKey = readRememberPreference();
    let migratedLegacyKey = '';

    try {
      const raw = safeStorage.get(STORAGE_KEYS.SETTINGS, 'local');
      if (!raw) {
        const storedKey =
          safeStorage.get(STORAGE_KEYS.API_KEY, rememberApiKey ? 'local' : 'session') || '';
        return {
          ...DEFAULT_SETTINGS,
          rememberApiKey,
          apiKey: storedKey,
        };
      }

      const parsedRaw: unknown = JSON.parse(raw);
      if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
        throw new Error('Corrupt settings payload');
      }
      const parsed = parsedRaw as PersistedSettingsPayload;
      let model =
        typeof parsed.selectedModel === 'string' ? parsed.selectedModel : DEFAULT_MODEL_ID;
      if (!model || isForbiddenOrObsoleteModel(model)) {
        model = DEFAULT_MODEL_ID;
      }

      // One-time migration: move any legacy inline apiKey out of settings JSON.
      if ('apiKey' in parsed) {
        if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
          migratedLegacyKey = parsed.apiKey.trim();
          writeApiKeyToArea(migratedLegacyKey, rememberApiKey);
        }
        const cleanedPayload = { ...parsed };
        delete cleanedPayload.apiKey;
        safeStorage.set(
          STORAGE_KEYS.SETTINGS,
          JSON.stringify({ ...cleanedPayload, selectedModel: model }),
          'local'
        );
      }

      const activeKeyArea = rememberApiKey ? 'local' : 'session';
      const isolatedKey = safeStorage.get(STORAGE_KEYS.API_KEY, activeKeyArea) || '';
      const resolvedKey = isolatedKey || migratedLegacyKey;

      const memoryItems: MemoryItem[] = Array.isArray(parsed.memoryItems)
        ? parsed.memoryItems.filter((item): item is MemoryItem =>
            Boolean(item && typeof item.id === 'string' && typeof item.text === 'string')
          )
        : [];

      const rawPreferred =
        typeof parsed.preferredModelId === 'string' ? parsed.preferredModelId.trim() : '';
      const preferredModelId =
        rawPreferred && !isForbiddenOrObsoleteModel(rawPreferred) ? rawPreferred : '';

      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        selectedModel: model,
        preferredModelId,
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        rememberApiKey,
        apiKey: resolvedKey,
        memoryItems,
      };
    } catch (err: unknown) {
      logger.error('Failed to read settings:', err instanceof Error ? err.message : err);
      const fallbackKey =
        safeStorage.get(STORAGE_KEYS.API_KEY, rememberApiKey ? 'local' : 'session') || '';
      return {
        ...DEFAULT_SETTINGS,
        rememberApiKey,
        apiKey: fallbackKey,
      };
    }
  },

  saveSettings(settings: AppSettings): StorageWriteResult {
    const rememberApiKey = settings.rememberApiKey ?? DEFAULT_REMEMBER_API_KEY;
    safeStorage.set(STORAGE_KEYS.REMEMBER_API_KEY, String(rememberApiKey), 'local');
    writeApiKeyToArea(settings.apiKey || '', rememberApiKey);

    // Strip apiKey and rememberApiKey before persisting settings JSON.
    const { apiKey: _omittedKey, rememberApiKey: _omittedRemember, ...rest } = settings;
    void _omittedKey;
    void _omittedRemember;

    const result = safeStorage.set(STORAGE_KEYS.SETTINGS, JSON.stringify(rest), 'local');
    if (!result.ok) {
      logger.error('Failed to persist settings payload.');
    }
    return result;
  },

  clearConversations(): void {
    safeStorage.remove(STORAGE_KEYS.SESSIONS, 'local');
    safeStorage.remove(STORAGE_KEYS.ACTIVE_SESSION, 'local');
  },

  clearAll(): void {
    safeStorage.clearByPrefix(STORAGE_KEY_PREFIX);
  },

  async exportToPdf(session: ChatSession): Promise<'pdf' | 'markdown'> {
    try {
      await exportConversationToPdf(session);
      return 'pdf';
    } catch (err: unknown) {
      logger.error(
        'PDF print export unavailable; downloading Markdown instead:',
        err instanceof Error ? err.message : err
      );
      StorageService.exportToMarkdown(session);
      return 'markdown';
    }
  },

  exportToMarkdown(session: ChatSession): void {
    const md = formatSessionAsMarkdown(session);
    const safeName = sanitizeExportFilename(session.title);
    triggerDownload(md, 'text/markdown;charset=utf-8;', `Syntax_${safeName}_${Date.now()}.md`);
  },

  exportToJson(session: ChatSession): void {
    const json = formatSessionAsJson(session);
    const safeName = sanitizeExportFilename(session.title);
    triggerDownload(
      json,
      'application/json;charset=utf-8;',
      `Syntax_${safeName}_${Date.now()}.json`
    );
  },
};
