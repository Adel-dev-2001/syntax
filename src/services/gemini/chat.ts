import { ChatMessage } from '../../types/chat';
import { geminiFetch } from './client';
import { CHAT_TIMEOUT_MS, SEED_MODELS } from './config';
import { isModelInCooldown, recordModelCooldown } from './cooldowns';
import { getCachedAvailableModels } from './discovery';
import {
  classifyHttpError,
  GeminiError,
  isDailyQuotaErrorMessage,
  isModelUnavailableMessage,
  isQuotaErrorMessage,
} from './errors';
import { orderFailoverModels } from './modelCatalog';
import { buildCreatorDirective, buildLocalFallbackResponse } from './prompts';
import { computeTokenCount, extractPartsText, readGeminiSseStream } from './stream';
import {
  GeminiChatResponse,
  GeminiPart,
  GeminiRequestBody,
  GeminiRequestContent,
  GenerateContentResponse,
  GoogleErrorPayload,
} from './types';

export interface SendGeminiChatParams {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  stream?: boolean;
  onToken?: (accumulatedText: string, activeModelId: string) => void;
}

const DATA_URL_REGEX = /^data:([^;]+);base64,(.+)$/;

function buildGeminiContents(messages: ChatMessage[]): GeminiRequestContent[] {
  const contents: GeminiRequestContent[] = [];

  for (const msg of messages) {
    if (msg.error) continue;

    const parts: GeminiPart[] = [];
    if (msg.images && msg.images.length > 0) {
      for (const imgUrl of msg.images) {
        const match = DATA_URL_REGEX.exec(imgUrl);
        if (match) {
          parts.push({
            inlineData: { mimeType: match[1], data: match[2] },
          });
        }
      }
    }

    if (msg.content && msg.content.trim()) {
      parts.push({ text: msg.content });
    }

    if (parts.length > 0) {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  return contents;
}

export async function sendGeminiChat({
  apiKey,
  model,
  messages,
  systemInstruction,
  temperature = 0.7,
  stream = true,
  onToken,
}: SendGeminiChatParams): Promise<GeminiChatResponse> {
  const startTime = performance.now();
  const trimmedKey = (apiKey || '').trim();

  if (!trimmedKey) {
    return {
      text: buildLocalFallbackResponse(),
      modelUsed: 'Local onboarding',
      latencyMs: 0,
      estimatedTokens: 0,
      usedLocalOnboarding: true,
    };
  }

  const cachedModels = getCachedAvailableModels();
  const baseModels = cachedModels.length > 0 ? cachedModels : SEED_MODELS;
  const orderedIds = orderFailoverModels(baseModels, model);

  // Try non-cooldown candidates first, then fall back to cooldown models only if none remain.
  const readyIds = orderedIds.filter((id) => !isModelInCooldown(id));
  const coolingIds = orderedIds.filter((id) => isModelInCooldown(id));
  const candidatesToTry = readyIds.length > 0 ? [...readyIds, ...coolingIds] : orderedIds;

  const primaryModel = orderedIds[0] || candidatesToTry[0];
  const bypassedPrimaryOnCooldown = Boolean(
    primaryModel && candidatesToTry[0] && candidatesToTry[0] !== primaryModel
  );
  const contents = buildGeminiContents(messages);
  let lastError: GeminiError | null = null;
  let lastSwitchReason: 'quota' | 'deprecated' | undefined = bypassedPrimaryOnCooldown
    ? 'quota'
    : undefined;

  for (const activeModel of candidatesToTry) {
    const fullSystemText = [buildCreatorDirective(activeModel), systemInstruction?.trim() || '']
      .filter(Boolean)
      .join('\n\n');

    const requestBody: GeminiRequestBody = {
      contents,
      generationConfig: {
        temperature,
        maxOutputTokens: 8192,
      },
      systemInstruction: {
        parts: [{ text: fullSystemText }],
      },
    };

    const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    let response: Response;
    try {
      response = await geminiFetch(
        `models/${encodeURIComponent(activeModel)}:${action}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        },
        trimmedKey,
        CHAT_TIMEOUT_MS
      );
    } catch (err: unknown) {
      lastError =
        err instanceof GeminiError
          ? err
          : new GeminiError(
              'network',
              'Could not reach Google Gemini servers. Check your connection and click Retry.'
            );
      continue;
    }

    if (!response.ok) {
      let payload: GoogleErrorPayload | undefined;
      try {
        const body = (await response.json()) as { error?: GoogleErrorPayload };
        payload = body?.error;
      } catch {
        // Non-JSON error bodies still classify cleanly by HTTP status code.
      }

      const classified = classifyHttpError(response.status, payload);
      if (classified.kind === 'invalid_key' || classified.kind === 'region') {
        throw classified;
      }

      const detail = payload?.message || '';
      if (response.status === 429 || isQuotaErrorMessage(detail)) {
        recordModelCooldown(activeModel, Date.now(), {
          isDaily: isDailyQuotaErrorMessage(payload),
        });
        lastSwitchReason = 'quota';
        lastError = classified;
        continue;
      }

      if (isModelUnavailableMessage(response.status, detail)) {
        lastSwitchReason = 'deprecated';
        lastError = classified;
        continue;
      }

      lastError = classified;
      continue;
    }

    let finalText: string;
    let finishReason: string | undefined;
    let usageMetadata;

    if (stream && response.body) {
      const streamed = await readGeminiSseStream(response, (accumulated) => {
        onToken?.(accumulated, activeModel);
      });
      finalText = streamed.text;
      finishReason = streamed.finishReason;
      usageMetadata = streamed.usageMetadata;
    } else {
      const data = (await response.json()) as GenerateContentResponse;
      const candidate = data.candidates?.[0];
      finishReason = candidate?.finishReason;
      usageMetadata = data.usageMetadata;
      finalText = extractPartsText(candidate);
    }

    if (!finalText.trim() && finishReason === 'SAFETY') {
      throw new GeminiError(
        'blocked',
        'This response was filtered by Google Gemini safety guidelines. Rephrase your prompt and try again.'
      );
    }

    if (!finalText.trim()) {
      lastError = new GeminiError(
        'empty',
        'Google Gemini returned an empty response. Click Retry to try again.'
      );
      continue;
    }

    const latencyMs = Math.round(performance.now() - startTime);
    const switched = Boolean(primaryModel && activeModel !== primaryModel);

    return {
      text: finalText,
      modelUsed: activeModel,
      latencyMs,
      estimatedTokens: computeTokenCount(usageMetadata, finalText.length),
      switchedFrom: switched ? primaryModel : undefined,
      switchedReason: switched ? lastSwitchReason || 'quota' : undefined,
      isSafetyBlocked: finishReason === 'SAFETY',
    };
  }

  throw (
    lastError ||
    new GeminiError(
      'all_models_failed',
      'All available models failed to answer this request. Check your connection or API key and click Retry.'
    )
  );
}
