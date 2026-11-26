import { ChatMessage, ModelRoutingMode } from '../../types/chat';
import { geminiFetch } from './client';
import { CHAT_TIMEOUT_MS, SEED_MODELS } from './config';
import { clearModelCooldown, isModelInCooldown, recordModelCooldown } from './cooldowns';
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
  routingMode?: ModelRoutingMode;
  stream?: boolean;
  onToken?: (accumulatedText: string, activeModelId: string) => void;
}

const DATA_URL_REGEX = /^data:([^;]+);base64,(.+)$/;

function buildGeminiContents(messages: ChatMessage[]): GeminiRequestContent[] {
  const contents: GeminiRequestContent[] = [];
  for (const msg of messages) {
    if (msg.error) continue;
    const parts: GeminiPart[] = [];
    for (const imgUrl of msg.images || []) {
      const match = DATA_URL_REGEX.exec(imgUrl);
      if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
    }
    if (msg.content?.trim()) parts.push({ text: msg.content });
    if (parts.length > 0) {
      contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts });
    }
  }
  return contents;
}

function buildChatRequestBody(
  activeModel: string,
  contents: GeminiRequestContent[],
  fullSystemText: string,
  temperature: number,
  includeThinkingConfig: boolean,
  routingMode: ModelRoutingMode
): GeminiRequestBody {
  const parsedVersion = parseModelVersion(activeModel);
  const isGen4OrNewer = parsedVersion !== null && parsedVersion.major >= 4;
  const isGen3OrNewer = parsedVersion !== null && parsedVersion.major >= 3;
  const gen4ThinkingLevel = routingMode === 'latest' ? 'medium' : 'low';

  return {
    contents,
    generationConfig: {
      ...(isGen3OrNewer ? {} : { maxOutputTokens: 8192 }),
      ...(isGen4OrNewer ? {} : { temperature }),
      ...(isGen4OrNewer && includeThinkingConfig
        ? { thinkingConfig: { thinkingLevel: gen4ThinkingLevel } }
        : {}),
    },
    systemInstruction: { parts: [{ text: fullSystemText }] },
  };
}

function applyQuotaAction(modelId: string, payload?: GoogleErrorPayload): void {
  if (isZeroQuotaMessage(payload)) {
    pruneUnavailableCachedModel(modelId);
  } else {
    recordModelCooldown(modelId, Date.now(), { isDaily: isDailyQuotaErrorMessage(payload) });
  }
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
    applyQuotaAction(activeModel, payload);
    return 'quota';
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
  routingMode = 'balanced',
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
    ? 'quota'
    : undefined;

  for (const activeModel of candidatesToTry) {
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
          body: JSON.stringify(
            buildChatRequestBody(
              activeModel,
              contents,
              fullSystemText,
              temperature,
              includeThinkingConfig,
              routingMode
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
        const streamed = await readGeminiSseStream(response, (accumulated) => {
          emittedAnyToken = true;
          onToken?.(accumulated, activeModel);
        });
        finalText = streamed.text;
        finishReason = streamed.finishReason;
        usageMetadata = streamed.usageMetadata;
      } catch (err: unknown) {
        if (emittedAnyToken) {
          throw err instanceof GeminiError
            ? err
            : new GeminiError('network', 'Response stream was interrupted before completion.');
        }
        const streamErr =
          err instanceof GeminiError
            ? err
            : new GeminiError('network', 'Response stream timed out waiting for the model.');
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
          : lastSwitchReason || 'quota'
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
