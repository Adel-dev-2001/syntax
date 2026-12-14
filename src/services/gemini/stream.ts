import { STREAM_FIRST_TOKEN_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS } from './config';
import { classifyHttpError, extractGoogleErrorPayload, GeminiError } from './errors';
import { GeminiCandidate, GenerateContentChunk, UsageMetadata } from './types';

export function extractPartsText(candidate?: GeminiCandidate): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text ?? '')
    .join('');
}

export function computeTokenCount(usage: UsageMetadata | undefined, fallbackChars: number): number {
  const total = usage?.totalTokenCount;
  if (typeof total === 'number' && total > 0) return total;
  const output = usage?.candidatesTokenCount;
  if (typeof output === 'number' && output > 0) return output;
  return Math.max(1, Math.round(fallbackChars / 4));
}

export interface StreamReadResult {
  text: string;
  usageMetadata?: UsageMetadata;
  finishReason?: string;
}

export interface ReadGeminiStreamOptions {
  firstTokenTimeoutMs?: number;
  idleTimeoutMs?: number;
  signal?: AbortSignal;
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number,
  timeoutMessage: string,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal?.aborted) {
    throw new GeminiError('aborted', 'Response stopped.');
  }

  let timerId: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new GeminiError('network', timeoutMessage));
    }, timeoutMs);
  });

  const racers: Array<Promise<ReadableStreamReadResult<Uint8Array>>> = [
    reader.read(),
    timeoutPromise,
  ];
  if (signal) {
    racers.push(
      new Promise<never>((_, reject) => {
        onAbort = () => reject(new GeminiError('aborted', 'Response stopped.'));
        signal.addEventListener('abort', onAbort, { once: true });
      })
    );
  }

  try {
    return await Promise.race(racers);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

/**
 * Parses Server-Sent Events (SSE) payloads returned by Google Gemini `:streamGenerateContent`
 * line-by-line (flushing complete JSON payloads immediately) with both a first-visible-token
 * deadline and a per-chunk idle timeout.
 */
export async function readGeminiSseStream(
  response: Response,
  onChunk: (accumulatedText: string) => void,
  options?: ReadGeminiStreamOptions
): Promise<StreamReadResult> {
  if (!response.body) {
    throw new Error('Response body is unavailable for streaming.');
  }

  const firstTokenTimeoutMs = options?.firstTokenTimeoutMs ?? STREAM_FIRST_TOKEN_TIMEOUT_MS;
  const idleTimeoutMs = options?.idleTimeoutMs ?? STREAM_IDLE_TIMEOUT_MS;
  const signal = options?.signal;
  const streamStartedAt = Date.now();

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let pendingDataLines: string[] = [];
  let accumulatedText = '';
  let usageMetadata: UsageMetadata | undefined;
  let finishReason: string | undefined;

  const flushPendingJson = () => {
    if (pendingDataLines.length === 0) return;
    const payloadStr = pendingDataLines.join('\n').trim();
    if (!payloadStr || payloadStr === '[DONE]') {
      pendingDataLines = [];
      return;
    }

    let parsed: GenerateContentChunk;
    try {
      parsed = JSON.parse(payloadStr) as GenerateContentChunk;
      pendingDataLines = [];
    } catch {
      // Wait for continuation lines if a JSON payload spans multiple data lines.
      return;
    }

    // Handle late quota/server errors embedded inside an already-opened 200 OK SSE stream.
    if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
      const errorPayload = extractGoogleErrorPayload(parsed);
      const status = typeof errorPayload?.code === 'number' ? errorPayload.code : 500;
      throw classifyHttpError(status, errorPayload);
    }

    if (parsed.usageMetadata) {
      usageMetadata = parsed.usageMetadata;
    }

    const candidate = parsed.candidates?.[0];
    if (candidate?.finishReason) {
      finishReason = candidate.finishReason;
    }

    const deltaText = extractPartsText(candidate);
    if (deltaText) {
      accumulatedText += deltaText;
      onChunk(accumulatedText);
    }
  };

  const processLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushPendingJson();
      // Blank line terminates the SSE event; discard any malformed leftover so later events parse.
      pendingDataLines = [];
      return;
    }
    if (trimmed.startsWith('data:')) {
      pendingDataLines.push(trimmed.slice(5).trimStart());
      flushPendingJson();
    }
  };

  try {
    while (true) {
      const hasVisibleText = accumulatedText.length > 0;
      const elapsed = Date.now() - streamStartedAt;
      const effectiveTimeoutMs = hasVisibleText
        ? idleTimeoutMs
        : Math.min(idleTimeoutMs, Math.max(1, firstTokenTimeoutMs - elapsed));

      if (!hasVisibleText && elapsed >= firstTokenTimeoutMs) {
        throw new GeminiError(
          'network',
          'Response stream timed out waiting for the model to reply.'
        );
      }

      const { done, value } = await readChunkWithTimeout(
        reader,
        effectiveTimeoutMs,
        hasVisibleText
          ? 'Response stream stalled before finishing.'
          : 'Response stream timed out waiting for the model to reply.',
        signal
      );
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processLine(line);
      }
    }

    buffer += decoder.decode();
    if (buffer) {
      for (const line of buffer.split(/\r?\n/)) {
        processLine(line);
      }
    }
    flushPendingJson();

    return { text: accumulatedText, usageMetadata, finishReason };
  } catch (err: unknown) {
    await reader.cancel().catch(() => {
      // Best-effort stream cancel on timeout or disconnect.
    });
    throw err;
  }
}
