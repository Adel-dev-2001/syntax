import { ChatMessage } from '../../types/chat';
import { geminiFetch } from './client';
import { CHAT_TIMEOUT_MS, SEED_MODELS } from './config';
import {
  clearModelCooldown,
  isModelInCooldown,
  isModelOverloaded,
  recordModelCooldown,
} from './cooldowns';
import { getCachedAvailableModels, pruneUnavailableCachedModel } from './discovery';
import {
  classifyHttpError,
  extractGoogleErrorPayload,
  GeminiError,
  isDailyQuotaErrorMessage,
  isExplicitInvalidKeyError,
  isModelUnavailableMessage,
  isQuotaErrorMessage,
  isZeroQuotaMessage,
} from './errors';
import { orderFailoverModels, parseModelVersion } from './modelCatalog';
import { buildCreatorDirective, buildLocalFallbackResponse } from './prompts';
import { buildChatRequestBody, buildGeminiContents } from './requestBody';
import { computeTokenCount, extractPartsText, readGeminiSseStream } from './stream';
import { GeminiChatResponse, GenerateContentResponse, GoogleErrorPayload } from './types';

export interface SendGeminiChatParams {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  stream?: boolean;
  signal?: AbortSignal;
  onToken?: (accumulatedText: string, activeModelId: string) => void;
}

function applyQuotaAction(modelId: string, payload?: GoogleErrorPayload): 'quota' | 'deprecated' {
  if (isZeroQuotaMessage(payload)) {
    pruneUnavailableCachedModel(modelId);
    return 'deprecated';
  }
  recordModelCooldown(modelId, Date.now(), { isDaily: isDailyQuotaErrorMessage(payload) });
  return 'quota';
}

function handleFailoverError(
  activeModel: string,
  err: GeminiError,
  status: number,
  payload?: GoogleErrorPayload
): 'quota' | 'overload' | 'deprecated' | undefined {
  const detail = payload?.message || err.message || '';
  if (err.kind === 'region') throw err;
  if (err.kind === 'invalid_key') {
    if (isExplicitInvalidKeyError(status, detail)) throw err;
    pruneUnavailableCachedModel(activeModel);
    return 'deprecated';
  }
  if (status === 429 || err.kind === 'quota' || isQuotaErrorMessage(detail)) {
    return applyQuotaAction(activeModel, payload);
  }
  if (status === 503) {
    recordModelCooldown(activeModel, Date.now(), { isOverload: true });
    return 'overload';
  }
  if (isModelUnavailableMessage(status, detail)) {
    pruneUnavailableCachedModel(activeModel);
    return 'deprecated';
  }
  return undefined;
}

export async function sendGeminiChat({
  apiKey,
  model,
  messages,
  systemInstruction,
  temperature = 0.7,
  stream = true,
  signal,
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
  const orderedIds = orderFailoverModels(baseModels);
  const requestedModel = model && orderedIds.includes(model) ? model : orderedIds[0];
  const requestedIdx = requestedModel ? orderedIds.indexOf(requestedModel) : 0;
  const readyIds = orderedIds.filter((id) => !isModelInCooldown(id));
  const coolingIds = orderedIds.filter((id) => isModelInCooldown(id));
  const candidatesToTry = readyIds.length > 0 ? [...readyIds, ...coolingIds] : orderedIds;

  const primaryModel = requestedModel || candidatesToTry[0];
  const bypassedPrimaryOnCooldown = Boolean(
    primaryModel && isModelInCooldown(primaryModel) && candidatesToTry[0] !== primaryModel
  );
  const contents = buildGeminiContents(messages);
  let lastError: GeminiError | null = null;
  let lastSwitchReason: 'quota' | 'overload' | 'deprecated' | undefined = bypassedPrimaryOnCooldown
    ? primaryModel && isModelOverloaded(primaryModel)
      ? 'overload'
      : 'quota'
    : undefined;

  for (const activeModel of candidatesToTry) {
    if (signal?.aborted) {
      throw new GeminiError('aborted', 'Response stopped.');
    }
    const activeInfo = baseModels.find((m) => m.id === activeModel);
    const verifiedModelsContext = baseModels
      .filter((m) => !m.unverified)
      .map((m) => ({
        id: m.id,
        name: m.name,
        inCooldown: isModelInCooldown(m.id),
        probed: m.probed,
      }));

    const fullSystemText = [
      buildCreatorDirective({
        activeModelId: activeModel,
        activeModelName: activeInfo?.name,
        verifiedModels: verifiedModelsContext,
      }),
      systemInstruction?.trim() || '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const parsedVersion = parseModelVersion(activeModel);
    const sentThinkingConfig = parsedVersion !== null && parsedVersion.major >= 4;
    const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';

    const executeRequest = (includeThinkingConfig: boolean) =>
      geminiFetch(
        `models/${encodeURIComponent(activeModel)}:${action}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify(
            buildChatRequestBody(
              activeModel,
              contents,
              fullSystemText,
              temperature,
              includeThinkingConfig
            )
          ),
        },
        trimmedKey,
        CHAT_TIMEOUT_MS
      );

    let response: Response;
    try {
      response = await executeRequest(sentThinkingConfig);
      if (response.status === 400 && sentThinkingConfig) {
        response = await executeRequest(false);
      }
    } catch (err: unknown) {
      if ((err instanceof GeminiError && err.kind === 'aborted') || signal?.aborted) {
        throw new GeminiError('aborted', 'Response stopped.');
      }
      if (err instanceof GeminiError && /timed out/i.test(err.message)) {
        recordModelCooldown(activeModel, Date.now(), { isOverload: true });
        lastSwitchReason = 'overload';
      }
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
        payload = extractGoogleErrorPayload(await response.json());
      } catch {
        // Non-JSON error bodies still classify cleanly by status code.
      }
      const classified = classifyHttpError(response.status, payload);
      const reason = handleFailoverError(activeModel, classified, response.status, payload);
      if (reason) lastSwitchReason = reason;
      lastError = classified;
      continue;
    }

    let finalText: string;
    let finishReason: string | undefined;
    let usageMetadata;

    if (stream && response.body) {
      let emittedAnyToken = false;
      try {
        const streamed = await readGeminiSseStream(
          response,
          (accumulated) => {
            emittedAnyToken = true;
            onToken?.(accumulated, activeModel);
          },
          { signal }
        );
        finalText = streamed.text;
        finishReason = streamed.finishReason;
        usageMetadata = streamed.usageMetadata;
      } catch (err: unknown) {
        if ((err instanceof GeminiError && err.kind === 'aborted') || signal?.aborted) {
          throw new GeminiError('aborted', 'Response stopped.');
        }
        const streamErr =
          err instanceof GeminiError
            ? err
            : new GeminiError(
                'network',
                emittedAnyToken
                  ? 'Response stream was interrupted before completion.'
                  : 'Response stream timed out waiting for the model.'
              );
        if (emittedAnyToken) {
          if (streamErr.kind === 'quota' || streamErr.statusCode === 429) {
            applyQuotaAction(activeModel, streamErr.payload);
          } else if (streamErr.statusCode === 503) {
            recordModelCooldown(activeModel, Date.now(), { isOverload: true });
          }
          throw streamErr;
        }
        const reason = handleFailoverError(
          activeModel,
          streamErr,
          streamErr.statusCode ?? 0,
          streamErr.payload
        );
        if (reason) {
          lastSwitchReason = reason;
        } else {
          recordModelCooldown(activeModel, Date.now(), { isOverload: true });
          lastSwitchReason = 'overload';
        }
        lastError = streamErr;
        continue;
      }
    } else {
      let data: GenerateContentResponse;
      try {
        data = (await response.json()) as GenerateContentResponse;
      } catch {
        if (signal?.aborted) {
          throw new GeminiError('aborted', 'Response stopped.');
        }
        lastError = new GeminiError('server', 'Received a malformed response from Google Gemini.');
        continue;
      }
      if (data && typeof data === 'object' && 'error' in data && data.error) {
        const payload = extractGoogleErrorPayload(data);
        const status = typeof payload?.code === 'number' ? payload.code : 500;
        const classified = classifyHttpError(status, payload);
        const reason = handleFailoverError(activeModel, classified, status, payload);
        if (reason) lastSwitchReason = reason;
        lastError = classified;
        continue;
      }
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

    clearModelCooldown(activeModel);

    const latencyMs = Math.round(performance.now() - startTime);
    const activeIdx = orderedIds.indexOf(activeModel);
    const switched = Boolean(primaryModel && activeModel !== primaryModel);
    const recoveredHigherModel = switched && activeIdx >= 0 && activeIdx < requestedIdx;

    return {
      text: finalText,
      modelUsed: activeModel,
      latencyMs,
      estimatedTokens: computeTokenCount(usageMetadata, finalText.length),
      switchedFrom: switched ? primaryModel : undefined,
      switchedReason: switched
        ? recoveredHigherModel
          ? 'recovered'
          : lastSwitchReason || 'overload'
        : undefined,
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
