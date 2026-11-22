import { STREAM_FIRST_TOKEN_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS } from './config';
import { GeminiError } from './errors';
import { GeminiCandidate, GenerateContentChunk, UsageMetadata } from './types';

export function extractPartsText(candidate?: GeminiCandidate): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text ?? '')
    .join('');
}

function hasThoughtParts(candidate?: GeminiCandidate): boolean {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return false;
  return parts.some((p) => Boolean(p.thought));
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
  maxThinkingDurationMs?: number;
  onActivity?: (kind: 'thinking' | 'text') => void;
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new GeminiError('timeout', timeoutMessage));
    }, timeoutMs);
  });

  try {
    return await Promise.race([reader.read(), timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

/**
 * Parses Server-Sent Events (SSE) payloads from Google Gemini `:streamGenerateContent`.
 * Treats active reasoning frames (`thought: true`) as live progress so slow thinking
 * models are never aborted prematurely while still working; only silent/stalled streams time out.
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
  const maxThinkingDurationMs =
    options?.maxThinkingDurationMs ?? Math.max(firstTokenTimeoutMs * 2, 180_000);
  const streamStartedAt = Date.now();

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulatedText = '';
  let receivedAnyStreamData = false;
  let usageMetadata: UsageMetadata | undefined;
  let finishReason: string | undefined;

  const processEventBlock = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const payloadStr = dataLines.join('\n').trim();
    if (!payloadStr || payloadStr === '[DONE]') return;

    let parsed: GenerateContentChunk;
    try {
      parsed = JSON.parse(payloadStr) as GenerateContentChunk;
    } catch {
      // Ignore partial or keepalive non-JSON SSE lines safely.
      return;
    }

    receivedAnyStreamData = true;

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
      options?.onActivity?.('text');
      onChunk(accumulatedText);
    } else if (hasThoughtParts(candidate)) {
      options?.onActivity?.('thinking');
    }
  };

  try {
    while (true) {
      const hasVisibleText = accumulatedText.length > 0;
      const elapsed = Date.now() - streamStartedAt;

      // Only enforce a hard cap before visible text if reasoning exceeds the generous safety ceiling.
      if (!hasVisibleText && elapsed >= maxThinkingDurationMs) {
        throw new GeminiError(
          'timeout',
          'The model exceeded the maximum thinking duration without producing a visible answer.'
        );
      }

      // Before any bytes arrive, allow the model's full first-token window (e.g., 90s-120s for reasoning).
      // Once SSE frames (including thinking chunks) are flowing, keep the stream alive via idleTimeoutMs.
      let effectiveTimeoutMs: number;
      if (hasVisibleText) {
        effectiveTimeoutMs = idleTimeoutMs;
      } else if (receivedAnyStreamData) {
        effectiveTimeoutMs = Math.min(idleTimeoutMs, Math.max(1, maxThinkingDurationMs - elapsed));
      } else {
        effectiveTimeoutMs = Math.max(1, firstTokenTimeoutMs - elapsed);
      }

      const { done, value } = await readChunkWithTimeout(
        reader,
        effectiveTimeoutMs,
        hasVisibleText
          ? 'Response stream went silent before finishing.'
          : 'Response stream timed out waiting for the model to begin responding.'
      );
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        processEventBlock(frame);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processEventBlock(buffer);
    }

    return { text: accumulatedText, usageMetadata, finishReason };
  } catch (err: unknown) {
    await reader.cancel().catch(() => {
      // Best-effort stream cancel on timeout or disconnect.
    });
    throw err;
  }
}
