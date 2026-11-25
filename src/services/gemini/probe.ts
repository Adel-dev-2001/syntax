import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import {
  PROBE_BATCH_DELAY_MS,
  PROBE_CONCURRENCY,
  PROBE_OVERLOAD_RETRY_DELAY_MS,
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
  maxOutputTokens: number = 1
): string {
  const parsed = parseModelVersion(modelId);
  const supportsThinkingLevel = parsed !== null && parsed.major >= 3;
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens,
  };

  if (supportsThinkingLevel && useLowThinkingLevel) {
    // Gemini 3 Flash supports 'minimal' for lowest-latency probes; Gemini 4+ rejects 'minimal'
    // and uses 'low' as its fastest reasoning tier.
    const level = parsed.major === 3 && detectModelTier(modelId) === 'flash' ? 'minimal' : 'low';
    generationConfig.thinkingConfig = { thinkingLevel: level };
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
  maxOutputTokens: number = 1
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
  let probeMaxTokens = 1;

  try {
    let response = await sendProbeRequest(model.id, apiKey, useThinkingConfig, probeMaxTokens);

    // If a model rejects thinkingConfig or 1-token cap with HTTP 400, retry once cleanly.
    if (response.status === 400) {
      useThinkingConfig = false;
      probeMaxTokens = 16;
      response = await sendProbeRequest(model.id, apiKey, false, probeMaxTokens);
    }

    // Retry once after a brief delay on transient Google 503 high-demand spikes.
    if (response.status === 503) {
      await sleep(PROBE_OVERLOAD_RETRY_DELAY_MS);
      response = await sendProbeRequest(model.id, apiKey, useThinkingConfig, probeMaxTokens);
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

    if (response.status === 401 || /api key not valid|api_key_invalid/i.test(detail)) {
      throw classifyHttpError(response.status, payload);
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
    if (err instanceof GeminiError && err.kind === 'invalid_key') {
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
  const probePool = candidates.slice(0, VERIFICATION_MAX_PROBES);
  const rankedOutcomes: CandidateProbeOutcome[] = [];
  const okIds = new Set<string>();
  let confirmedCount = 0;
  let probedCount = 0;

  for (let i = 0; i < probePool.length; i += PROBE_CONCURRENCY) {
    if (okIds.size >= VERIFICATION_LIVE_TARGET) {
      break;
    }

    if (i > 0) {
      await sleep(PROBE_BATCH_DELAY_MS);
    }

    const batch = probePool.slice(i, i + PROBE_CONCURRENCY);
    probedCount = i + batch.length;
    const outcomes = await Promise.all(
      batch.map((candidate) => probeSingleCandidate(candidate, apiKey))
    );

    for (const outcome of outcomes) {
      rankedOutcomes.push(outcome);
      if (outcome.status === 'ok') {
        okIds.add(outcome.model.id);
        confirmedCount += 1;
      } else if (outcome.status === 'rate_limited') {
        confirmedCount += 1;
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

  // Keep probed usable models in canonical rank order, followed by remaining live-catalog
  // standby models so we stop at the first live 200 OK model without burning quota across the list.
  const usableModels: GeminiModelInfo[] = [];
  const unknownModels: GeminiModelInfo[] = [];
  let sawZeroQuota = false;

  for (const outcome of rankedOutcomes) {
    if (outcome.status === 'zero_quota') {
      sawZeroQuota = true;
    } else if (outcome.status === 'ok' || outcome.status === 'rate_limited') {
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'overloaded') {
      recordModelCooldown(outcome.model.id, Date.now(), { isOverload: true });
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'unknown') {
      unknownModels.push({ ...outcome.model, unverified: true });
    }
  }

  const remainingStandby: GeminiModelInfo[] =
    okIds.size > 0 ? candidates.slice(probedCount).map((m) => ({ ...m, unverified: false })) : [];

  // If paid tiers already returned limit: 0 on this key, keep free-friendly Flash/Lite standby
  // models ahead of remaining Pro models so fast free backups stay inside the failover chain.
  const standbyModels = sawZeroQuota
    ? [
        ...remainingStandby.filter((m) => detectModelTier(m.id) !== 'pro'),
        ...remainingStandby.filter((m) => detectModelTier(m.id) === 'pro'),
      ]
    : remainingStandby;

  const combined = [...usableModels, ...standbyModels, ...unknownModels].slice(
    0,
    VERIFICATION_TARGET_COUNT
  );
  return {
    verified: true,
    models: applyVerifiedFirstBadge(combined, okIds),
  };
}
