import { GeminiErrorKind } from '../../types/chat';
import { GoogleErrorPayload } from './types';

export class GeminiError extends Error {
  readonly kind: GeminiErrorKind;
  readonly statusCode?: number;

  constructor(kind: GeminiErrorKind, message: string, statusCode?: number) {
    super(message);
    this.name = 'GeminiError';
    this.kind = kind;
    this.statusCode = statusCode;
  }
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

export function isStreamingUnsupportedMessage(status: number, message: string): boolean {
  return (
    (status === 400 || status === 404) &&
    /streamGenerateContent|streaming.*not supported|not supported for stream/i.test(message)
  );
}

/**
 * Classifies Google Gemini HTTP error responses with distinct handling for
 * 401 (auth), 403 (permission), 404 (missing/retired), 429 (quota/RPD/RPM),
 * 503 (overload), and 504 (gateway timeout).
 */
export function classifyHttpError(status: number, payload?: GoogleErrorPayload): GeminiError {
  const detail = payload?.message || '';

  if (/user location is not supported|location is not supported for the api use/i.test(detail)) {
    return new GeminiError(
      'region',
      'Google Gemini API is not available in your current region or IP location.',
      status
    );
  }

  if (status === 401 || /api key not valid|api_key_invalid/i.test(detail)) {
    return new GeminiError(
      'invalid_key',
      'HTTP 401: Your Google Gemini API key was rejected. Open Settings to verify or replace it.',
      status
    );
  }

  if (status === 403 || /permission denied/i.test(detail)) {
    return new GeminiError(
      'permission',
      'HTTP 403: Access denied for this API key or model. Check key restrictions and project permissions in Google AI Studio.',
      status
    );
  }

  if (status === 404 || isModelUnavailableMessage(status, detail)) {
    return new GeminiError(
      'not_found',
      'HTTP 404: This model was not found or has been retired on Google Gemini servers.',
      status
    );
  }

  if (status === 429 || isQuotaErrorMessage(detail)) {
    if (isZeroQuotaMessage(payload)) {
      return new GeminiError(
        'quota',
        'HTTP 429 (limit: 0): This model is not allocated on your current Google AI Studio billing tier.',
        status
      );
    }
    if (isDailyQuotaErrorMessage(payload)) {
      return new GeminiError(
        'quota',
        'HTTP 429 (Daily RPD limit): Daily request quota exhausted. Limits reset at midnight Pacific Time (PT).',
        status
      );
    }
    return new GeminiError(
      'quota',
      'HTTP 429 (Rate limit): Per-minute quota reached. Wait about a minute or retry shortly.',
      status
    );
  }

  if (status === 503) {
    return new GeminiError(
      'overloaded',
      'HTTP 503: Google Gemini servers are temporarily overloaded with high demand.',
      status
    );
  }

  if (status === 504 || status === 408) {
    return new GeminiError(
      'timeout',
      `HTTP ${status}: Google Gemini gateway timed out before finishing the response.`,
      status
    );
  }

  if (status >= 500) {
    return new GeminiError(
      'server',
      `HTTP ${status}: Google Gemini servers returned a temporary error. Wait a moment and click Retry.`,
      status
    );
  }

  return new GeminiError(
    'server',
    detail
      ? `HTTP ${status}: ${detail.slice(0, 180)}`
      : `HTTP ${status}: The request could not be completed. Click Retry to try again.`,
    status
  );
}
