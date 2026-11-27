import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import {
  PROBE_BATCH_DELAY_MS,
  PROBE_LARGE_TIMEOUT_MS,
  PROBE_PARALLEL_BATCH_SIZE,
  PROBE_TIMEOUT_MS,
  SEED_MODELS,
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
import {
  applyVerifiedFirstBadge,
  detectModelTier,
  isLatestAliasId,
  parseModelVersion,
} from './modelCatalog';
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

function getProbeTimeoutMs(modelId: string): number {
  const parsed = parseModelVersion(modelId);
  const isLargeModel = (parsed !== null && parsed.major >= 4) || detectModelTier(modelId) === 'pro';
  return isLargeModel ? PROBE_LARGE_TIMEOUT_MS : PROBE_TIMEOUT_MS;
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
    getProbeTimeoutMs(modelId)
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

export async function verifyCandidatesLazy(
  candidates: GeminiModelInfo[],
  apiKey: string
): Promise<LazyVerificationResult> {
  const initialQueue = candidates.slice(0, VERIFICATION_MAX_PROBES);
  if (initialQueue.length === 0) {
    return {
      verified: false,
      models: SEED_MODELS.map((m) => ({ ...m, unverified: true })),
    };
  }

  const rankedOutcomes: CandidateProbeOutcome[] = [];
  const okIds = new Set<string>();

  // Step 1: Probe the #1 flagship candidate alone first to fast-fail invalid keys or region blocks
  // in a single request before fanning out across the remaining candidates in parallel.
  const firstOutcome = await probeSingleCandidate(initialQueue[0], apiKey);
  rankedOutcomes.push(firstOutcome);
  if (firstOutcome.status === 'ok') {
    okIds.add(firstOutcome.model.id);
  }

  // Probe all remaining versioned candidates in canonical order without assuming free-tier status
  // from #1 alone (e.g. if Carbon has separate access limits while Argon/Neon/Pro work).
  const remainingBase = initialQueue.slice(1);
  const versionedRemaining = remainingBase.filter((m) => !isLatestAliasId(m.id));
  const latestRemaining = remainingBase.filter((m) => isLatestAliasId(m.id));
  const probeQueue = [...versionedRemaining, ...latestRemaining];

  // Step 2: Probe versioned candidates in parallel so live status is determined directly by
  // Google's real responses without sequential stalls.
  const primaryWavePool = versionedRemaining.length > 0 ? versionedRemaining : probeQueue;
  const primaryWave = primaryWavePool.slice(0, PROBE_PARALLEL_BATCH_SIZE);

  if (primaryWave.length > 0) {
    const waveOutcomes = await Promise.all(
      primaryWave.map((candidate) => probeSingleCandidate(candidate, apiKey))
    );
    for (const outcome of waveOutcomes) {
      rankedOutcomes.push(outcome);
      if (outcome.status === 'ok') {
        okIds.add(outcome.model.id);
      }
    }
  }

  // Step 3: Only if zero models returned 200 OK so far, probe any remaining tail / -latest aliases.
  if (okIds.size === 0) {
    const probedSet = new Set(rankedOutcomes.map((o) => o.model.id));
    const tailPool = probeQueue.filter((m) => !probedSet.has(m.id));
    for (let i = 0; i < tailPool.length && okIds.size === 0; i += PROBE_PARALLEL_BATCH_SIZE) {
      if (i > 0) {
        await sleep(PROBE_BATCH_DELAY_MS);
      }
      const batch = tailPool.slice(i, i + PROBE_PARALLEL_BATCH_SIZE);
      const outcomes = await Promise.all(
        batch.map((candidate) => probeSingleCandidate(candidate, apiKey))
      );
      for (const outcome of outcomes) {
        rankedOutcomes.push(outcome);
        if (outcome.status === 'ok') {
          okIds.add(outcome.model.id);
        }
      }
    }
  }

  const usableInOrder: GeminiModelInfo[] = [];
  const confirmedOk: GeminiModelInfo[] = [];
  let confirmedCount = 0;

  for (const outcome of rankedOutcomes) {
    if (outcome.status === 'ok') {
      const entry = { ...outcome.model, unverified: false, probed: true };
      usableInOrder.push(entry);
      confirmedOk.push(entry);
      confirmedCount += 1;
    } else if (outcome.status === 'rate_limited') {
      const entry = { ...outcome.model, unverified: false, probed: true };
      usableInOrder.push(entry);
      confirmedCount += 1;
    } else if (outcome.status === 'overloaded') {
      // Retain temporarily busy/timed-out models in canonical priority order on a short overload
      // cooldown so getPreferredActiveModel activates a live 200 OK model now and recovers
      // larger models automatically once demand eases instead of dropping them for 4 hours.
      recordModelCooldown(outcome.model.id, Date.now(), { isOverload: true });
      const entry = { ...outcome.model, unverified: false, probed: true };
      usableInOrder.push(entry);
    }
  }

  if (confirmedCount === 0) {
    return {
      verified: false,
      models: SEED_MODELS.map((m) => ({ ...m, unverified: true })),
    };
  }

  // Guarantee at least 3 live 200 OK models stay in the pool, then fill remaining slots strictly
  // from top-to-bottom canonical order (trimming only from the lowest-ranked tail so a busy top
  // flagship like Carbon is never evicted when more than 10 lower models return 200 OK).
  const MIN_LIVE_OK_SLOTS = 3;
  const keptIds = new Set<string>();
  for (const m of confirmedOk) {
    if (keptIds.size >= Math.min(MIN_LIVE_OK_SLOTS, VERIFICATION_TARGET_COUNT)) break;
    keptIds.add(m.id);
  }
  for (const m of usableInOrder) {
    if (keptIds.size >= VERIFICATION_TARGET_COUNT) break;
    keptIds.add(m.id);
  }

  const seenIds = new Set<string>();
  const combined = usableInOrder.filter((m) => {
    if (!keptIds.has(m.id) || seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    return true;
  });

  return {
    verified: true,
    models: applyVerifiedFirstBadge(combined, okIds),
  };
}
