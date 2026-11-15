import { GeminiModelInfo } from '../../types/chat';
import { geminiFetch } from './client';
import {
  PROBE_CONCURRENCY,
  PROBE_TIMEOUT_MS,
  SEED_MODELS,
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
  isZeroQuotaMessage,
} from './errors';
import { applyVerifiedFirstBadge } from './modelCatalog';
import { GoogleErrorPayload, ProbeStatus } from './types';

export interface CandidateProbeOutcome {
  model: GeminiModelInfo;
  status: ProbeStatus;
}

export interface LazyVerificationResult {
  verified: boolean;
  models: GeminiModelInfo[];
}

export async function probeSingleCandidate(
  model: GeminiModelInfo,
  apiKey: string
): Promise<CandidateProbeOutcome> {
  try {
    const response = await geminiFetch(
      `models/${encodeURIComponent(model.id)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
          generationConfig: { maxOutputTokens: 1, temperature: 0 },
        }),
      },
      apiKey,
      PROBE_TIMEOUT_MS
    );

    if (response.ok) {
      return { model, status: 'ok' };
    }

    let payload: GoogleErrorPayload | undefined;
    try {
      const body = (await response.json()) as { error?: GoogleErrorPayload };
      payload = body?.error;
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

    if (response.status === 403 || isModelUnavailableMessage(response.status, detail)) {
      return { model, status: 'dead' };
    }

    // 5xx or unexpected status remains unverified rather than falsely marked rate_limited.
    return { model, status: 'unknown' };
  } catch (err: unknown) {
    if (err instanceof GeminiError && err.kind === 'invalid_key') {
      throw err;
    }
    return { model, status: 'unknown' };
  }
}

export async function verifyCandidatesLazy(
  candidates: GeminiModelInfo[],
  apiKey: string
): Promise<LazyVerificationResult> {
  const probePool = candidates.slice(0, VERIFICATION_MAX_PROBES);
  const okModels: GeminiModelInfo[] = [];
  const rateLimitedModels: GeminiModelInfo[] = [];
  const unknownModels: GeminiModelInfo[] = [];
  const okIds = new Set<string>();

  for (let i = 0; i < probePool.length; i += PROBE_CONCURRENCY) {
    if (okModels.length >= VERIFICATION_TARGET_COUNT) {
      break;
    }

    const batch = probePool.slice(i, i + PROBE_CONCURRENCY);
    const outcomes = await Promise.all(
      batch.map((candidate) => probeSingleCandidate(candidate, apiKey))
    );

    for (const outcome of outcomes) {
      if (outcome.status === 'ok') {
        okIds.add(outcome.model.id);
        okModels.push({ ...outcome.model, unverified: false });
      } else if (outcome.status === 'rate_limited') {
        rateLimitedModels.push({ ...outcome.model, unverified: false });
      } else if (outcome.status === 'unknown') {
        unknownModels.push({ ...outcome.model, unverified: true });
      }
      // 'zero_quota' and 'dead' are excluded from this key's usable model list.
    }
  }

  const usableModels = [...okModels, ...rateLimitedModels];
  if (usableModels.length === 0) {
    // Nothing verified cleanly: surface stale seed list flagged unverified rather than claiming verified.
    return {
      verified: false,
      models: SEED_MODELS.map((m) => ({ ...m, unverified: true })),
    };
  }

  // Always promote live 200 OK models strictly ahead of rate-limited or unknown ones.
  const combined = [...usableModels, ...unknownModels].slice(0, VERIFICATION_TARGET_COUNT);
  return {
    verified: true,
    models: applyVerifiedFirstBadge(combined, okIds),
  };
}
