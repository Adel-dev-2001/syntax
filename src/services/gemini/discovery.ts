import { GeminiModelInfo, ModelRoutingMode } from '../../types/chat';
import { geminiFetch } from './client';
import {
  MAX_MODEL_LIST_PAGES,
  REQUEST_TIMEOUT_MS,
  SEED_MODELS,
  SYNC_FRESH_SHORT_CIRCUIT_MS,
  VERIFIED_CACHE_TTL_MS,
} from './config';
import { clearModelCooldown, hasDailyQuotaHitToday, isModelInCooldown } from './cooldowns';
import { classifyHttpError, extractGoogleErrorPayload, GeminiError } from './errors';
import { computeKeyFingerprint } from './keyFingerprint';
import { isEligibleModel, isLatestAliasId, rankModels } from './modelCatalog';
import { probeSingleCandidate, verifyCandidatesLazy } from './probe';
import { getPacificDateKey } from './time';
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
const inFlightFetches = new Map<string, Promise<LiveFetchResult>>();

interface StoredVerifiedMeta {
  sig?: string;
  fingerprint?: string;
  routingMode?: ModelRoutingMode;
  ptDay?: string;
  verifiedAt?: number;
}

export function clearVerifiedModelsCache(): void {
  safeStorage.remove(STORAGE_KEYS.LIVE_MODELS, 'local');
  safeStorage.remove(STORAGE_KEYS.VERIFIED_MODELS_SIG, 'local');
}

/**
 * Removes a standby model proven unavailable for this key (e.g., paid-only `limit: 0` or `404`)
 * from the cached failover list so subsequent turns never stall retrying it.
 */
export function pruneUnavailableCachedModel(modelId: string): GeminiModelInfo[] {
  const cleanId = modelId.replace(/^models\//, '').trim();
  clearModelCooldown(cleanId);
  const current = getCachedAvailableModels();
  const filtered = current.filter((m) => m.id !== cleanId);
  if (filtered.length > 0 && filtered.length < current.length) {
    safeStorage.set(STORAGE_KEYS.LIVE_MODELS, JSON.stringify(filtered), 'local');
    return filtered;
  }
  return current;
}

function readStoredVerifiedCache(): { meta: StoredVerifiedMeta; models: GeminiModelInfo[] } | null {
  const storedSigRaw = safeStorage.get(STORAGE_KEYS.VERIFIED_MODELS_SIG, 'local');
  const cachedRaw = safeStorage.get(STORAGE_KEYS.LIVE_MODELS, 'local');
  if (!storedSigRaw || !cachedRaw) return null;

  try {
    const meta = JSON.parse(storedSigRaw) as StoredVerifiedMeta;
    const parsed = JSON.parse(cachedRaw) as GeminiModelInfo[];
    if (
      meta &&
      typeof meta.verifiedAt === 'number' &&
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.some((m) => !m.unverified)
    ) {
      return { meta, models: parsed };
    }
  } catch {
    // Discard corrupt or legacy cache metadata cleanly.
  }
  return null;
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
        payload = extractGoogleErrorPayload(await response.json());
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

async function runFetchLiveAvailableModels(
  trimmedKey: string,
  forceRefresh: boolean,
  routingMode: ModelRoutingMode
): Promise<LiveFetchResult> {
  const fingerprint = await computeKeyFingerprint(trimmedKey);
  const ptDay = getPacificDateKey();
  const cached = readStoredVerifiedCache();

  // Short-circuit immediately after Test key / recent sync for the exact same key & routing mode.
  if (
    !forceRefresh &&
    fingerprint &&
    cached &&
    cached.meta.fingerprint === fingerprint &&
    cached.meta.routingMode === routingMode &&
    cached.meta.ptDay === ptDay &&
    typeof cached.meta.verifiedAt === 'number' &&
    Date.now() - cached.meta.verifiedAt < SYNC_FRESH_SHORT_CIRCUIT_MS
  ) {
    return { models: cached.models, unverified: false };
  }

  const catalog = await listRemoteModels(trimmedKey);
  const ranked = rankModels(catalog.models || []);
  if (ranked.length === 0) {
    return { models: SEED_MODELS, unverified: true };
  }

  const signature = fingerprint
    ? `v9:${routingMode}:${fingerprint}:${ptDay}:${ranked.map((m) => m.id).join(',')}`
    : '';

  if (
    !forceRefresh &&
    signature &&
    cached &&
    cached.meta.sig === signature &&
    typeof cached.meta.verifiedAt === 'number' &&
    Date.now() - cached.meta.verifiedAt < VERIFIED_CACHE_TTL_MS
  ) {
    return { models: cached.models, unverified: false };
  }

  // On manual Test key for an already-verified same-day key, ping a single non-daily-limited
  // model instead of re-probing the whole catalog and burning free-tier RPD across every model.
  if (forceRefresh && signature && cached && cached.meta.sig === signature) {
    const probeTarget =
      cached.models.find((m) => !m.unverified && !hasDailyQuotaHitToday(m.id)) || cached.models[0];
    const singleOutcome = await probeSingleCandidate(probeTarget, trimmedKey);
    if (singleOutcome.status === 'ok') {
      safeStorage.set(
        STORAGE_KEYS.VERIFIED_MODELS_SIG,
        JSON.stringify({ sig: signature, fingerprint, routingMode, ptDay, verifiedAt: Date.now() }),
        'local'
      );
      return { models: cached.models, unverified: false };
    }
  }

  const verifiedResult = await verifyCandidatesLazy(ranked, trimmedKey, routingMode);
  if (verifiedResult.verified) {
    safeStorage.set(STORAGE_KEYS.LIVE_MODELS, JSON.stringify(verifiedResult.models), 'local');
    if (signature) {
      safeStorage.set(
        STORAGE_KEYS.VERIFIED_MODELS_SIG,
        JSON.stringify({ sig: signature, fingerprint, routingMode, ptDay, verifiedAt: Date.now() }),
        'local'
      );
    }
  } else {
    clearVerifiedModelsCache();
  }

  return {
    models: verifiedResult.models,
    unverified: !verifiedResult.verified,
  };
}

export async function fetchLiveAvailableModels(
  apiKey: string,
  forceRefresh: boolean = false,
  routingMode: ModelRoutingMode = 'balanced'
): Promise<LiveFetchResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return { models: SEED_MODELS, unverified: true };
  }

  const inFlightKey = `${trimmedKey}:${routingMode}`;
  const existing = inFlightFetches.get(inFlightKey);
  if (existing && !forceRefresh) {
    return existing;
  }

  const request = runFetchLiveAvailableModels(trimmedKey, forceRefresh, routingMode).finally(() => {
    if (inFlightFetches.get(inFlightKey) === request) {
      inFlightFetches.delete(inFlightKey);
    }
  });
  inFlightFetches.set(inFlightKey, request);
  return request;
}

export async function syncLiveModelsWithGoogle(
  apiKey: string,
  previousModels: GeminiModelInfo[],
  currentSelectedModelId: string,
  routingMode: ModelRoutingMode = 'balanced'
): Promise<LiveModelSyncResult> {
  const result = await fetchLiveAvailableModels(apiKey, false, routingMode);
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

export async function testGeminiConnection(
  apiKey: string,
  routingMode: ModelRoutingMode = 'balanced'
): Promise<GeminiConnectionResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return {
      success: false,
      message: 'Enter a Google Gemini API key first.',
    };
  }

  try {
    const result = await fetchLiveAvailableModels(trimmedKey, true, routingMode);
    if (result.unverified) {
      return {
        success: false,
        unverified: true,
        models: result.models,
        message:
          'API key listed models, but live verification probes could not confirm a working model right now. Models shown below are unverified.',
      };
    }

    const preferredId = getPreferredActiveModel(result.models);
    const activeModel = result.models.find((m) => m.id === preferredId) || result.models[0];
    const topModel = result.models[0];
    const isTemporarilyBackedOff = Boolean(topModel && activeModel.id !== topModel.id);
    return {
      success: true,
      unverified: false,
      models: result.models,
      message: isTemporarilyBackedOff
        ? `Connected - Active engine: ${activeModel.name} (${topModel.name} busy on Google, auto-recovering)`
        : `Connected - Active engine: ${activeModel.name}`,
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
