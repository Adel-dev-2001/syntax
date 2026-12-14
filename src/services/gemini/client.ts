import { GEMINI_API_BASE, GEMINI_API_VERSION } from './config';
import { GeminiError } from './errors';

/**
 * Single HTTP chokepoint for all Google Gemini API requests.
 * Keeps the API key out of URLs and only passes it via the x-goog-api-key header.
 */
export async function geminiFetch(
  path: string,
  init: RequestInit,
  apiKey: string,
  timeoutMs: number
): Promise<Response> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiError(
      'invalid_key',
      'No Google Gemini API key is configured. Add one in Settings.'
    );
  }

  if (/(?:^|[?&])key=/i.test(path)) {
    throw new Error('Refusing to send API keys in query strings.');
  }

  const normalizedPath = path.replace(/^\/+/, '');
  const endpoint = `${GEMINI_API_BASE}/${GEMINI_API_VERSION}/${normalizedPath}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const callerSignal = init.signal;
  const handleCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timeoutId);
      throw new GeminiError('aborted', 'Response stopped.');
    }
    callerSignal.addEventListener('abort', handleCallerAbort, { once: true });
  }

  const headers = new Headers(init.headers);
  headers.set('x-goog-api-key', trimmedKey);

  try {
    return await fetch(endpoint, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof GeminiError) {
      throw err;
    }
    if (callerSignal?.aborted) {
      throw new GeminiError('aborted', 'Response stopped.');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GeminiError(
        'network',
        'Request timed out waiting for Google Gemini servers. Check your connection and click Retry.'
      );
    }
    throw new GeminiError(
      'network',
      'Could not reach Google Gemini servers. Check your internet connection and click Retry.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', handleCallerAbort);
    }
  }
}
