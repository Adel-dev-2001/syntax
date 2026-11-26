import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import {
  PROBE_BATCH_DELAY_MS,
  PROBE_CONCURRENCY,
  PROBE_TIMEOUT_MS,
  SEED_MODELS,
  VERIFICATION_LIVE_TARGET,
  VERIFICATION_MAX_PROBES,
  VERIFICATION_TARGET_COUNT,
} from './config';
import { clearModelCooldown, recordModelCooldown } from './cooldowns';
import {
  classifyHttpError,
  extractGoogleErrorPayload,
  GeminiError,
  isDailyQuotaErrorMessage,
  isExplicitInvalidKeyError,
  isModelUnavailableMessage,
  isQuotaErrorMessage,
  isZeroQuotaMessage,
} from './errors';
import { applyVerifiedFirstBadge, detectModelTier, parseModelVersion } from './modelCatalog';
import { GoogleErrorPayload, ProbeStatus } from './types';

export interface CandidateProbeOutcome {
  model: GeminiModelInfo;
  status: ProbeStatus;
}

export interface LazyVerificationResult {
  verified: boolean;
  models: GeminiModelInfo[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildProbeRequestBody(
  modelId: string,
  useLowThinkingLevel: boolean,
  maxOutputTokens: number = 16
): string {
  const parsed = parseModelVersion(modelId);
  const supportsThinkingLevel = parsed !== null && parsed.major >= 3;
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens,
  };

  if (supportsThinkingLevel && useLowThinkingLevel) {
    // Use 'low' uniformly across Gemini 3+ and 4+ probes because Gemini 3.7/3.8 Flash and
    // Gemini 4+ reject 'minimal' with HTTP 400 INVALID_ARGUMENT.
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }

  return JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
    generationConfig,
  });
}

async function sendProbeRequest(
  modelId: string,
  apiKey: string,
  useLowThinkingLevel: boolean,
  maxOutputTokens: number = 16
): Promise<Response> {
  return geminiFetch(
    `models/${encodeURIComponent(modelId)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: buildProbeRequestBody(modelId, useLowThinkingLevel, maxOutputTokens),
    },
    apiKey,
    PROBE_TIMEOUT_MS
  );
}

export async function probeSingleCandidate(
  model: GeminiModelInfo,
  apiKey: string
): Promise<CandidateProbeOutcome> {
  const parsed = parseModelVersion(model.id);
  let useThinkingConfig = parsed !== null && parsed.major >= 3;
  let probeMaxTokens = 16;

  try {
    let response = await sendProbeRequest(model.id, apiKey, useThinkingConfig, probeMaxTokens);

    // Inspect HTTP 400 before retrying so explicit invalid-key or region blocks fail fast.
    if (response.status === 400) {
      let errPayload: GoogleErrorPayload | undefined;
      try {
        errPayload = extractGoogleErrorPayload(await response.clone().json());
      } catch {
        // Non-JSON 400 bodies still allow a clean parameter fallback retry.
      }
      const classified400 = classifyHttpError(400, errPayload);
      if (classified400.kind === 'invalid_key' || classified400.kind === 'region') {
        throw classified400;
      }
      if (useThinkingConfig) {
        useThinkingConfig = false;
        probeMaxTokens = 32;
        response = await sendProbeRequest(model.id, apiKey, false, probeMaxTokens);
      }
    }

    if (response.ok) {
      clearModelCooldown(model.id);
      return { model, status: 'ok' };
    }

    let payload: GoogleErrorPayload | undefined;
    try {
      payload = extractGoogleErrorPayload(await response.json());
    } catch {
      // Non-JSON HTTP error bodies still classify cleanly by status code.
    }

    const detail = payload?.message || '';
    const classified = classifyHttpError(response.status, payload);

    if (classified.kind === 'region' || isExplicitInvalidKeyError(response.status, detail)) {
      throw classified;
    }

    if (response.status === 429 || isQuotaErrorMessage(detail)) {
      if (isZeroQuotaMessage(payload)) {
        return { model, status: 'zero_quota' };
      }
      recordModelCooldown(model.id, Date.now(), {
        isDaily: isDailyQuotaErrorMessage(payload),
      });
      return { model, status: 'rate_limited' };
    }

    if (response.status === 503) {
      return { model, status: 'overloaded' };
    }

    if (response.status === 403 || isModelUnavailableMessage(response.status, detail)) {
      return { model, status: 'dead' };
    }

    // Other unexpected statuses remain unverified rather than falsely marked rate_limited.
    return { model, status: 'unknown' };
  } catch (err: unknown) {
    if (err instanceof GeminiError && (err.kind === 'invalid_key' || err.kind === 'region')) {
      throw err;
    }
    // A per-model probe timeout (after passing auth/quota fast-fail) indicates temporary
    // inference congestion rather than a dead or zero-quota model.
    if (err instanceof GeminiError && /timed out/i.test(err.message)) {
      return { model, status: 'overloaded' };
    }
    return { model, status: 'unknown' };
  }
}

function isLikelyPaidTier(id: string): boolean {
  if (detectModelTier(id) === 'pro') return true;
  const segments = id.toLowerCase().split('-');
  return segments.includes('carbon') || segments.includes('argon') || segments.includes('neon');
}

function isFastStableFlash(id: string): boolean {
  const tier = detectModelTier(id);
  if (tier !== 'flash') return false;
  const parsed = parseModelVersion(id);
  return parsed !== null && (parsed.major < 3 || (parsed.major === 3 && parsed.minor === 0));
}

function orderFreeTierCandidates(models: GeminiModelInfo[]): GeminiModelInfo[] {
  const lite: GeminiModelInfo[] = [];
  const fastFlash: GeminiModelInfo[] = [];
  const reasoningFree: GeminiModelInfo[] = [];

  for (const m of models) {
    if (isLikelyPaidTier(m.id)) {
      continue;
    }
    if (detectModelTier(m.id) === 'flash-lite') {
      lite.push(m);
    } else if (isFastStableFlash(m.id)) {
      fastFlash.push(m);
    } else {
      reasoningFree.push(m);
    }
  }

  // Place top Flash-Lite and fast Flash first for sub-second Auto verification, then include
  // flagship free reasoning models (e.g. Gemini 4 Hydrogen, 3.8/3.7/3.6/3.5 Flash) right behind
  // so they stay inside the curated lineup and manual model picker without paid-tier clutter.
  const primaryLite = lite.slice(0, 1);
  const secondaryLite = lite.slice(1);
  const primaryFastFlash = fastFlash.slice(0, 1);
  const secondaryFastFlash = fastFlash.slice(1);
  const freeOrdered = [
    ...primaryLite,
    ...primaryFastFlash,
    ...reasoningFree,
    ...secondaryLite,
    ...secondaryFastFlash,
  ];
  return freeOrdered.length > 0 ? freeOrdered : models;
}

export async function verifyCandidatesLazy(
  candidates: GeminiModelInfo[],
  apiKey: string
): Promise<LazyVerificationResult> {
  let probeQueue = candidates.slice(0, VERIFICATION_MAX_PROBES);
  const rankedOutcomes: CandidateProbeOutcome[] = [];
  const okIds = new Set<string>();
  let confirmedCount = 0;
  let probedCount = 0;
  let pivotedForFreeTier = false;
  let previousWasFastSkip = false;

  for (let i = 0; i < probeQueue.length;) {
    if (okIds.size >= VERIFICATION_LIVE_TARGET) {
      break;
    }

    if (i > 0 && !previousWasFastSkip) {
      await sleep(PROBE_BATCH_DELAY_MS);
    }

    const batch = probeQueue.slice(i, i + PROBE_CONCURRENCY);
    i += batch.length;
    probedCount = i;
    const outcomes = await Promise.all(
      batch.map((candidate) => probeSingleCandidate(candidate, apiKey))
    );
    previousWasFastSkip = outcomes.every((o) => o.status === 'zero_quota' || o.status === 'dead');

    for (const outcome of outcomes) {
      rankedOutcomes.push(outcome);
      if (outcome.status === 'ok') {
        okIds.add(outcome.model.id);
        confirmedCount += 1;
      } else if (outcome.status === 'rate_limited') {
        confirmedCount += 1;
      } else if (!pivotedForFreeTier && outcome.status === 'zero_quota') {
        // Free-tier key confirmed via limit: 0: pivot remaining queue immediately to fast
        // high-quota free models while keeping paid keys in canonical flagship order on 503.
        pivotedForFreeTier = true;
        const alreadyProbed = probeQueue.slice(0, probedCount);
        const remainingOrdered = orderFreeTierCandidates(probeQueue.slice(probedCount));
        probeQueue = [...alreadyProbed, ...remainingOrdered];
      }
    }
  }

  if (confirmedCount === 0) {
    // Nothing verified cleanly (e.g., all 503 or network failure): surface seed list flagged unverified.
    return {
      verified: false,
      models: SEED_MODELS.map((m) => ({ ...m, unverified: true })),
    };
  }

  const usableModels: GeminiModelInfo[] = [];
  const unknownModels: GeminiModelInfo[] = [];

  for (const outcome of rankedOutcomes) {
    if (outcome.status === 'zero_quota') {
      continue;
    } else if (outcome.status === 'ok' || outcome.status === 'rate_limited') {
      usableModels.push({ ...outcome.model, unverified: false, probed: true });
    } else if (outcome.status === 'overloaded') {
      recordModelCooldown(outcome.model.id, Date.now(), { isOverload: true });
      usableModels.push({ ...outcome.model, unverified: false, probed: true });
    } else if (outcome.status === 'unknown') {
      unknownModels.push({ ...outcome.model, unverified: true, probed: false });
    }
  }

  const remainingPool =
    okIds.size > 0
      ? [...probeQueue.slice(probedCount), ...candidates.slice(VERIFICATION_MAX_PROBES)].map(
          (m) => ({ ...m, unverified: false, probed: false })
        )
      : [];

  const standbyModels = pivotedForFreeTier
    ? remainingPool.filter((m) => !isLikelyPaidTier(m.id))
    : remainingPool;

  const seenIds = new Set<string>();
  const combined = [...usableModels, ...standbyModels, ...unknownModels]
    .filter((m) => {
      if (seenIds.has(m.id)) return false;
      seenIds.add(m.id);
      return true;
    })
    .slice(0, VERIFICATION_TARGET_COUNT);
  return {
    verified: true,
    models: applyVerifiedFirstBadge(combined, okIds),
  };
}
