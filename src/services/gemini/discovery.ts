import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import { MAX_MODEL_LIST_PAGES, REQUEST_TIMEOUT_MS, SEED_MODELS } from './config';
import { isModelInCooldown } from './cooldowns';
import { classifyHttpError, GeminiError } from './errors';
import { computeKeyFingerprint } from './keyFingerprint';
import { isEligibleModel, isLatestAliasId, rankModels } from './modelCatalog';
import { verifyCandidatesLazy } from './probe';
import {
  GeminiConnectionResult,
  GoogleErrorPayload,
  GoogleModel,
  GoogleModelListResponse,
  LiveModelSyncResult,
} from './types';
import { safeStorage } from '../safeStorage';
import { STORAGE_KEYS } from '../storageKeys';

export const DISCOVERED_MODELS_KEY = STORAGE_KEYS.LIVE_MODELS;

export function clearVerifiedModelsCache(): void {
  safeStorage.remove(STORAGE_KEYS.LIVE_MODELS, 'local');
  safeStorage.remove(STORAGE_KEYS.VERIFIED_MODELS_SIG, 'local');
}

export function getCachedAvailableModels(): GeminiModelInfo[] {
  const raw = safeStorage.get(STORAGE_KEYS.LIVE_MODELS, 'local');
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const eligible = (parsed as GeminiModelInfo[]).filter((m) =>
          Boolean(m && m.id && isEligibleModel(m.id, m.name))
        );
        if (eligible.length > 0) {
          return eligible;
        }
      }
    } catch {
      // Fall back to seed models if cached catalog JSON is corrupt.
    }
  }
  return SEED_MODELS;
}

export function getPreferredActiveModel(models: GeminiModelInfo[]): string {
  const list = models.length > 0 ? models : SEED_MODELS;
  const nonLatestAvailable = list.find(
    (m) => !isLatestAliasId(m.id) && !m.unverified && !isModelInCooldown(m.id)
  );
  if (nonLatestAvailable) return nonLatestAvailable.id;

  const anyReady = list.find((m) => !isModelInCooldown(m.id));
  if (anyReady) return anyReady.id;

  return list[0].id;
}

async function listRemoteModels(apiKey: string): Promise<GoogleModelListResponse> {
  const allModels: GoogleModel[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_MODEL_LIST_PAGES; page++) {
    const query = pageToken
      ? `models?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
      : 'models?pageSize=100';

    const response = await geminiFetch(query, { method: 'GET' }, apiKey, REQUEST_TIMEOUT_MS);

    if (!response.ok) {
      let payload: GoogleErrorPayload | undefined;
      try {
        const body = (await response.json()) as { error?: GoogleErrorPayload };
        payload = body?.error;
      } catch {
        // Ignore unparseable body and classify via HTTP status.
      }
      throw classifyHttpError(response.status, payload);
    }

    const pageData = (await response.json()) as GoogleModelListResponse;
    if (Array.isArray(pageData.models)) {
      allModels.push(...pageData.models);
    }

    const nextToken = pageData.nextPageToken?.trim();
    if (!nextToken || seenTokens.has(nextToken)) {
      break;
    }
    seenTokens.add(nextToken);
    pageToken = nextToken;
  }

  return { models: allModels };
}

export interface LiveFetchResult {
  models: GeminiModelInfo[];
  unverified: boolean;
}

export async function fetchLiveAvailableModels(
  apiKey: string,
  forceRefresh: boolean = false
): Promise<LiveFetchResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return { models: SEED_MODELS, unverified: true };
  }

  const catalog = await listRemoteModels(trimmedKey);
  const ranked = rankModels(catalog.models || []);
  if (ranked.length === 0) {
    return { models: SEED_MODELS, unverified: true };
  }

  const fingerprint = await computeKeyFingerprint(trimmedKey);
  const signature = fingerprint ? `v2:${fingerprint}:${ranked.map((m) => m.id).join(',')}` : '';

  if (!forceRefresh && signature) {
    const storedSig = safeStorage.get(STORAGE_KEYS.VERIFIED_MODELS_SIG, 'local');
    const cachedRaw = safeStorage.get(STORAGE_KEYS.LIVE_MODELS, 'local');
    if (storedSig === signature && cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as GeminiModelInfo[];
        if (Array.isArray(parsed) && parsed.length > 0 && parsed.some((m) => !m.unverified)) {
          return { models: parsed, unverified: false };
        }
      } catch {
        // Proceed to fresh verification if cached JSON is unreadable.
      }
    }
  }

  const verifiedResult = await verifyCandidatesLazy(ranked, trimmedKey);
  if (verifiedResult.verified) {
    safeStorage.set(STORAGE_KEYS.LIVE_MODELS, JSON.stringify(verifiedResult.models), 'local');
    if (signature) {
      safeStorage.set(STORAGE_KEYS.VERIFIED_MODELS_SIG, signature, 'local');
    }
  } else {
    clearVerifiedModelsCache();
  }

  return {
    models: verifiedResult.models,
    unverified: !verifiedResult.verified,
  };
}

export async function syncLiveModelsWithGoogle(
  apiKey: string,
  previousModels: GeminiModelInfo[],
  currentSelectedModelId: string
): Promise<LiveModelSyncResult> {
  const result = await fetchLiveAvailableModels(apiKey, false);
  const prevIds = new Set(previousModels.map((m) => m.id));
  const nextIds = new Set(result.models.map((m) => m.id));

  const deletedModelsDetected = previousModels.filter((m) => !nextIds.has(m.id));
  const newModelsDetected = result.unverified
    ? []
    : result.models.filter((m) => !prevIds.has(m.id));

  const fallbackModelNeeded =
    !nextIds.has(currentSelectedModelId) && result.models.length > 0 ? result.models[0] : undefined;

  const hasChanges =
    deletedModelsDetected.length > 0 ||
    newModelsDetected.length > 0 ||
    result.models.length !== previousModels.length ||
    Boolean(fallbackModelNeeded);

  return {
    hasChanges,
    updatedModels: result.models,
    newModelsDetected,
    deletedModelsDetected,
    fallbackModelNeeded,
    unverified: result.unverified,
  };
}

export async function testGeminiConnection(apiKey: string): Promise<GeminiConnectionResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return {
      success: false,
      message: 'Enter a Google Gemini API key first.',
    };
  }

  try {
    const result = await fetchLiveAvailableModels(trimmedKey, true);
    if (result.unverified) {
      return {
        success: false,
        unverified: true,
        models: result.models,
        message:
          'API key listed models, but live verification probes could not confirm a working model right now. Models shown below are unverified.',
      };
    }

    const verifiedCount = result.models.filter((m) => !m.unverified).length;
    return {
      success: true,
      unverified: false,
      models: result.models,
      message: `Verified ${verifiedCount} model${verifiedCount === 1 ? '' : 's'}. Active engine: ${result.models[0].name}`,
    };
  } catch (err: unknown) {
    if (err instanceof GeminiError) {
      if (err.kind === 'network') {
        return {
          success: false,
          message:
            'Could not reach Google Gemini servers. Check your internet connection and click Test key.',
        };
      }
      return { success: false, message: err.message };
    }
    return {
      success: false,
      message: 'Could not verify the API key. Check your connection and try again.',
    };
  }
}
