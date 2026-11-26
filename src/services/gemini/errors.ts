import { GeminiErrorKind } from '../../types/chat';
import { GoogleErrorPayload } from './types';

export class GeminiError extends Error {
  readonly kind: GeminiErrorKind;
  readonly statusCode?: number;
  readonly payload?: GoogleErrorPayload;

  constructor(
    kind: GeminiErrorKind,
    message: string,
    statusCode?: number,
    payload?: GoogleErrorPayload
  ) {
    super(message);
    this.name = 'GeminiError';
    this.kind = kind;
    this.statusCode = statusCode;
    this.payload = payload;
  }
}

export function extractGoogleErrorPayload(raw: unknown): GoogleErrorPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const nested = extractGoogleErrorPayload(item);
      if (nested) return nested;
    }
    return undefined;
  }
  const candidate = raw as { error?: unknown; message?: unknown; code?: unknown; status?: unknown };
  if (candidate.error && typeof candidate.error === 'object') {
    return candidate.error as GoogleErrorPayload;
  }
  if (typeof candidate.message === 'string' || typeof candidate.code === 'number') {
    return candidate as GoogleErrorPayload;
  }
  return undefined;
}

export function isQuotaErrorMessage(message: string): boolean {
  return /quota|rate[_\s-]*limit|resource[_\s-]*exhausted|too many requests|429/i.test(message);
}

/**
 * Detects Google 429 responses indicating `limit: 0` — meaning the model has no quota
 * allocated on the active API key's billing tier (e.g., paid-only model on a free-tier key).
 */
export function isZeroQuotaMessage(payload?: GoogleErrorPayload): boolean {
  if (!payload) return false;
  const serialized = `${payload.message || ''} ${
    payload.details ? JSON.stringify(payload.details) : ''
  }`;
  return /\blimit\s*:\s*0\b|"quotaValue"\s*:\s*"?0"?|not available on the free tier|requires billing/i.test(
    serialized
  );
}

/**
 * Detects Google 429 responses indicating per-day (RPD) quota exhaustion so the
 * exhausted model rests until midnight Pacific Time (PT) instead of bouncing every minute.
 */
export function isDailyQuotaErrorMessage(payload?: GoogleErrorPayload): boolean {
  if (!payload) return false;
  const serialized = `${payload.message || ''} ${
    payload.details ? JSON.stringify(payload.details) : ''
  }`;
  return /RequestsPerDay|PerDay|per_day|daily[_\s-]*quota|requests[_\s-]*per[_\s-]*day|\brpd\b/i.test(
    serialized
  );
}

export function isExplicitInvalidKeyError(status: number, detail: string): boolean {
  return status === 401 || /api key not valid|api_key_invalid/i.test(detail);
}

export function isModelUnavailableMessage(status: number, message: string): boolean {
  if (status === 404) return true;
  if (
    status === 400 &&
    /model[^\n]*not found|not supported for generateContent|deprecated|retired|decommissioned/i.test(
      message
    )
  ) {
    return true;
  }
  return /no longer available|does not exist|not supported for generateContent/i.test(message);
}

export function classifyHttpError(status: number, payload?: GoogleErrorPayload): GeminiError {
  const detail = payload?.message || '';

  if (/user location is not supported|location is not supported for the api use/i.test(detail)) {
    return new GeminiError(
      'region',
      'Google Gemini API is not available in your current region or IP location.',
      status,
      payload
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    /api key not valid|api_key_invalid|permission denied/i.test(detail)
  ) {
    return new GeminiError(
      'invalid_key',
      'Your Google Gemini API key was rejected. Open Settings to verify or replace it.',
      status,
      payload
    );
  }

  if (status === 429 || isQuotaErrorMessage(detail)) {
    return new GeminiError(
      'quota',
      'Rate limit reached across available models. Wait a minute or retry after midnight Pacific Time (PT).',
      status,
      payload
    );
  }

  if (status >= 500 || status === 408) {
    return new GeminiError(
      'server',
      'Google Gemini servers returned a temporary error. Wait a moment and click Retry.',
      status,
      payload
    );
  }

  return new GeminiError(
    'server',
    detail
      ? `Request failed: ${detail.slice(0, 180)}`
      : 'The request could not be completed. Click Retry to try again.',
    status,
    payload
  );
}
