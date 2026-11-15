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

/**
 * Parses Server-Sent Events (SSE) payloads returned by Google Gemini `:streamGenerateContent`.
 */
export async function readGeminiSseStream(
  response: Response,
  onChunk: (accumulatedText: string) => void
): Promise<StreamReadResult> {
  if (!response.body) {
    throw new Error('Response body is unavailable for streaming.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulatedText = '';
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

  while (true) {
    const { done, value } = await reader.read();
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
}
