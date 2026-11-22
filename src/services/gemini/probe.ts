import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import {
  PROBE_CONCURRENCY,
  PROBE_OVERLOAD_RETRY_DELAY_MS,
  SEED_MODELS,
  VERIFICATION_LIVE_TARGET,
  VERIFICATION_MAX_PROBES,
  VERIFICATION_TARGET_COUNT,
} from './config';
import { recordModelCooldown } from './cooldowns';
import {
  classifyHttpError,
  GeminiError,
  isDailyQuotaErrorMessage,
  isModelUnavailableMessage,
  isQuotaErrorMessage,
  isStreamingUnsupportedMessage,
  isZeroQuotaMessage,
} from './errors';
import { applyVerifiedFirstBadge, parseModelVersion } from './modelCatalog';
import { resolveModelProfile } from './modelProfiles';
import { GoogleErrorPayload, ProbeStatus } from './types';

export interface CandidateProbeOutcome {
  model: GeminiModelInfo;
  status: ProbeStatus;
  httpStatus?: number;
  detail?: string;
  isDailyQuota?: boolean;
}

export interface LazyVerificationResult {
  verified: boolean;
  models: GeminiModelInfo[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildProbeRequestBody(model: GeminiModelInfo, useLowThinkingLevel: boolean): string {
  const profile = resolveModelProfile(model.id, parseModelVersion(model.id), model.maxOutputTokens);
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: profile.probeMaxOutputTokens,
  };

  if (profile.supportsThinkingLevel && profile.probeThinkingLevel && useLowThinkingLevel) {
    generationConfig.thinkingConfig = { thinkingLevel: profile.probeThinkingLevel };
  }

  return JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: 'Reply with ok.' }] }],
    generationConfig,
  });
}

async function sendProbeRequest(
  model: GeminiModelInfo,
  apiKey: string,
  useStreamEndpoint: boolean,
  useLowThinkingLevel: boolean
): Promise<Response> {
  const profile = resolveModelProfile(model.id, parseModelVersion(model.id), model.maxOutputTokens);
  const action = useStreamEndpoint ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return geminiFetch(
    `models/${encodeURIComponent(model.id)}:${action}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: buildProbeRequestBody(model, useLowThinkingLevel),
    },
    apiKey,
    profile.timeouts.probeTimeoutMs
  );
}

async function readErrorPayload(response: Response): Promise<GoogleErrorPayload | undefined> {
  try {
    const body = (await response.json()) as { error?: GoogleErrorPayload };
    return body?.error;
  } catch {
    return undefined;
  }
}

export async function probeSingleCandidate(
  model: GeminiModelInfo,
  apiKey: string
): Promise<CandidateProbeOutcome> {
  const profile = resolveModelProfile(model.id, parseModelVersion(model.id), model.maxOutputTokens);
  let useThinkingConfig = profile.supportsThinkingLevel;
  let useStreamEndpoint = model.supportsStreaming !== false;

  try {
    let response = await sendProbeRequest(model, apiKey, useStreamEndpoint, useThinkingConfig);

    // If the streaming endpoint is not supported for this model, fall back to generateContent.
    if (useStreamEndpoint && (response.status === 400 || response.status === 404)) {
      const streamPayload = await readErrorPayload(response.clone());
      if (isStreamingUnsupportedMessage(response.status, streamPayload?.message || '')) {
        useStreamEndpoint = false;
        response = await sendProbeRequest(model, apiKey, false, useThinkingConfig);
      }
    }

    // If a model rejects thinkingConfig with HTTP 400, retry once without thinkingConfig.
    if (response.status === 400 && useThinkingConfig) {
      useThinkingConfig = false;
      response = await sendProbeRequest(model, apiKey, useStreamEndpoint, false);
    }

    // Retry once after a brief delay on transient Google 503 high-demand spikes.
    if (response.status === 503) {
      await sleep(PROBE_OVERLOAD_RETRY_DELAY_MS);
      response = await sendProbeRequest(model, apiKey, useStreamEndpoint, useThinkingConfig);
    }

    if (response.ok) {
      await response.body?.cancel().catch(() => {
        // Close SSE stream cleanly after confirming 200 OK.
      });
      return {
        model: { ...model, supportsStreaming: useStreamEndpoint },
        status: 'ok',
        httpStatus: response.status,
      };
    }

    const payload = await readErrorPayload(response);
    const detail = payload?.message || '';

    if (response.status === 401 || /api key not valid|api_key_invalid/i.test(detail)) {
      throw classifyHttpError(response.status, payload);
    }

    if (response.status === 429 || isQuotaErrorMessage(detail)) {
      if (isZeroQuotaMessage(payload)) {
        return { model, status: 'zero_quota', httpStatus: 429, detail };
      }
      const isDailyQuota = isDailyQuotaErrorMessage(payload);
      return {
        model: { ...model, supportsStreaming: useStreamEndpoint },
        status: 'rate_limited',
        httpStatus: 429,
        isDailyQuota,
        detail: isDailyQuota
          ? 'HTTP 429: Daily quota (RPD) reached'
          : 'HTTP 429: Per-minute rate limit (RPM) reached',
      };
    }

    if (response.status === 503) {
      return {
        model: { ...model, supportsStreaming: useStreamEndpoint },
        status: 'overloaded',
        httpStatus: 503,
        detail: 'HTTP 503: Google servers temporarily overloaded',
      };
    }

    if (response.status === 504 || response.status === 408) {
      return {
        model: { ...model, supportsStreaming: useStreamEndpoint },
        status: 'timed_out',
        httpStatus: response.status,
        detail: `HTTP ${response.status}: Gateway timed out during verification`,
      };
    }

    if (response.status === 403 || isModelUnavailableMessage(response.status, detail)) {
      return { model, status: 'dead', httpStatus: response.status, detail };
    }

    return { model, status: 'unknown', httpStatus: response.status, detail };
  } catch (err: unknown) {
    if (err instanceof GeminiError && err.kind === 'invalid_key') {
      throw err;
    }
    if (err instanceof GeminiError && (err.kind === 'timeout' || /timed out/i.test(err.message))) {
      return {
        model: { ...model, supportsStreaming: useStreamEndpoint },
        status: 'timed_out',
        detail: 'Probe timed out waiting for response',
      };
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

  for (let i = 0; i < probePool.length; i += PROBE_CONCURRENCY) {
    if (okIds.size >= VERIFICATION_LIVE_TARGET) {
      break;
    }

    const batch = probePool.slice(i, i + PROBE_CONCURRENCY);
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
    // Nothing verified cleanly (e.g., all 503/timeout or offline): surface seed list flagged unverified.
    return {
      verified: false,
      models: SEED_MODELS.map((m) => ({ ...m, unverified: true })),
    };
  }

  // Keep ok, rate_limited, temporarily overloaded (503), and timed-out top models in canonical
  // capability order while recording explicit reasons so cooldowns stay transparent and bounded.
  const usableModels: GeminiModelInfo[] = [];
  const unknownModels: GeminiModelInfo[] = [];

  for (const outcome of rankedOutcomes) {
    if (outcome.status === 'ok') {
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'rate_limited') {
      recordModelCooldown(outcome.model.id, Date.now(), {
        isDaily: outcome.isDailyQuota,
        reason: outcome.isDailyQuota ? 'rpd' : 'rpm',
        detail: outcome.detail,
        httpStatus: outcome.httpStatus,
      });
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'overloaded') {
      recordModelCooldown(outcome.model.id, Date.now(), {
        reason: 'overloaded',
        detail: outcome.detail,
        httpStatus: outcome.httpStatus,
      });
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'timed_out') {
      recordModelCooldown(outcome.model.id, Date.now(), {
        reason: 'timeout',
        detail: outcome.detail,
        httpStatus: outcome.httpStatus,
      });
      usableModels.push({ ...outcome.model, unverified: false });
    } else if (outcome.status === 'unknown') {
      unknownModels.push({ ...outcome.model, unverified: true });
    }
  }

  const combined = [...usableModels, ...unknownModels].slice(0, VERIFICATION_TARGET_COUNT);
  return {
    verified: true,
    models: applyVerifiedFirstBadge(combined, okIds),
  };
}
