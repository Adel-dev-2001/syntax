import { ChatMessage } from '../../types/chat';
import { geminiFetch } from './client';
import { buildChatRequestBody, buildGeminiContents } from './chatRequest';
import { SEED_MODELS } from './config';
import { getModelCooldownInfo, isModelInCooldown, recordModelCooldown } from './cooldowns';
import { getCachedAvailableModels } from './discovery';
import {
  classifyHttpError,
  GeminiError,
  isDailyQuotaErrorMessage,
  isModelUnavailableMessage,
  isQuotaErrorMessage,
  isStreamingUnsupportedMessage,
} from './errors';
import { orderFailoverModels, parseModelVersion } from './modelCatalog';
import { resolveModelProfile } from './modelProfiles';
import { buildCreatorDirective, buildLocalFallbackResponse } from './prompts';
import { computeTokenCount, extractPartsText, readGeminiSseStream } from './stream';
import { GeminiChatResponse, GenerateContentResponse, GoogleErrorPayload } from './types';

export interface SendGeminiChatParams {
  apiKey: string;
  model: string;
  manualModelPin?: boolean;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  stream?: boolean;
  onToken?: (accumulatedText: string, activeModelId: string) => void;
}

export async function sendGeminiChat({
  apiKey,
  model,
  manualModelPin = false,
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
  // When the user explicitly pinned a model, honor it first; otherwise evaluate in canonical
  // capability order so higher-priority models automatically recover once cooldown expires.
  const orderedIds = manualModelPin
    ? orderFailoverModels(baseModels, model)
    : orderFailoverModels(baseModels);
  const requestedModel = model && orderedIds.includes(model) ? model : orderedIds[0];
  const requestedIdx = requestedModel ? orderedIds.indexOf(requestedModel) : 0;

  const readyIds = orderedIds.filter((id) => !isModelInCooldown(id));
  const coolingIds = orderedIds.filter((id) => isModelInCooldown(id));
  const candidatesToTry = readyIds.length > 0 ? [...readyIds, ...coolingIds] : orderedIds;

  const primaryModel = requestedModel || candidatesToTry[0];
  const primaryCooldown = primaryModel ? getModelCooldownInfo(primaryModel) : null;
  const bypassedPrimaryOnCooldown = Boolean(
    primaryModel && isModelInCooldown(primaryModel) && candidatesToTry[0] !== primaryModel
  );
  const contents = buildGeminiContents(messages);
  let lastError: GeminiError | null = null;
  let lastSwitchReason: 'quota' | 'overloaded' | 'timeout' | 'deprecated' | undefined =
    bypassedPrimaryOnCooldown
      ? primaryCooldown?.reason === 'overloaded'
        ? 'overloaded'
        : primaryCooldown?.reason === 'timeout'
          ? 'timeout'
          : 'quota'
      : undefined;
  let lastSwitchDetail: string | undefined = bypassedPrimaryOnCooldown
    ? primaryCooldown?.detail
    : undefined;

  for (const activeModel of candidatesToTry) {
    const activeInfo = baseModels.find((m) => m.id === activeModel);
    const profile = resolveModelProfile(
      activeModel,
      parseModelVersion(activeModel),
      activeInfo?.maxOutputTokens
    );

    const verifiedModelsContext = baseModels
      .filter((m) => !m.unverified)
      .map((m) => ({
        id: m.id,
        name: m.name,
        inCooldown: isModelInCooldown(m.id),
        routedToModelId: m.routedToModelId,
      }));

    const fullSystemText = [
      buildCreatorDirective({
        activeModelId: activeModel,
        activeModelName: activeInfo?.name,
        activeRoutingNotice: activeInfo?.routingNotice || profile.routingNotice,
        verifiedModels: verifiedModelsContext,
      }),
      systemInstruction?.trim() || '',
    ]
      .filter(Boolean)
      .join('\n\n');

    let useStreamForModel = stream && activeInfo?.supportsStreaming !== false;
    const sentThinkingConfig = profile.supportsThinkingLevel;

    const executeRequest = (useStream: boolean, includeThinkingConfig: boolean) =>
      geminiFetch(
        `models/${encodeURIComponent(activeModel)}:${
          useStream ? 'streamGenerateContent?alt=sse' : 'generateContent'
        }`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            buildChatRequestBody(
              activeModel,
              activeInfo,
              contents,
              fullSystemText,
              temperature,
              includeThinkingConfig
            )
          ),
        },
        trimmedKey,
        profile.timeouts.headerTimeoutMs
      );

    let response: Response;
    try {
      response = await executeRequest(useStreamForModel, sentThinkingConfig);

      if (useStreamForModel && (response.status === 400 || response.status === 404)) {
        const cloneBody = (await response
          .clone()
          .json()
          .catch(() => undefined)) as { error?: GoogleErrorPayload } | undefined;
        if (isStreamingUnsupportedMessage(response.status, cloneBody?.error?.message || '')) {
          useStreamForModel = false;
          response = await executeRequest(false, sentThinkingConfig);
        }
      }

      if (response.status === 400 && sentThinkingConfig) {
        response = await executeRequest(useStreamForModel, false);
      }
    } catch (err: unknown) {
      const isTimeout =
        err instanceof GeminiError && (err.kind === 'timeout' || /timed out/i.test(err.message));
      if (isTimeout) {
        recordModelCooldown(activeModel, Date.now(), {
          reason: 'timeout',
          detail: err.message,
        });
        lastSwitchReason = 'timeout';
        lastSwitchDetail = err.message;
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
        const body = (await response.json()) as { error?: GoogleErrorPayload };
        payload = body?.error;
      } catch {
        // Non-JSON error bodies still classify cleanly by status code.
      }

      const classified = classifyHttpError(response.status, payload);
      // Auth (401), permission (403), and region restrictions never silently fail over.
      if (
        classified.kind === 'invalid_key' ||
        classified.kind === 'permission' ||
        classified.kind === 'region'
      ) {
        throw classified;
      }

      const detail = payload?.message || '';
      if (response.status === 429 || isQuotaErrorMessage(detail)) {
        const isDaily = isDailyQuotaErrorMessage(payload);
        recordModelCooldown(activeModel, Date.now(), {
          isDaily,
          reason: isDaily ? 'rpd' : 'rpm',
          detail: classified.message,
          httpStatus: 429,
        });
        lastSwitchReason = 'quota';
        lastSwitchDetail = classified.message;
        lastError = classified;
        continue;
      }

      if (response.status === 503) {
        recordModelCooldown(activeModel, Date.now(), {
          reason: 'overloaded',
          detail: classified.message,
          httpStatus: 503,
        });
        lastSwitchReason = 'overloaded';
        lastSwitchDetail = classified.message;
        lastError = classified;
        continue;
      }

      if (response.status === 504 || response.status === 408) {
        recordModelCooldown(activeModel, Date.now(), {
          reason: 'timeout',
          detail: classified.message,
          httpStatus: response.status,
        });
        lastSwitchReason = 'timeout';
        lastSwitchDetail = classified.message;
        lastError = classified;
        continue;
      }

      if (response.status === 404 || isModelUnavailableMessage(response.status, detail)) {
        lastSwitchReason = 'deprecated';
        lastSwitchDetail = classified.message;
        lastError = classified;
        continue;
      }

      lastError = classified;
      continue;
    }

    let finalText: string;
    let finishReason: string | undefined;
    let usageMetadata;

    if (useStreamForModel && response.body) {
      let emittedAnyToken = false;
      try {
        const streamed = await readGeminiSseStream(
          response,
          (accumulated) => {
            emittedAnyToken = true;
            onToken?.(accumulated, activeModel);
          },
          {
            firstTokenTimeoutMs: profile.timeouts.firstTokenTimeoutMs,
            idleTimeoutMs: profile.timeouts.idleTimeoutMs,
            maxThinkingDurationMs: profile.timeouts.maxThinkingDurationMs,
          }
        );
        finalText = streamed.text;
        finishReason = streamed.finishReason;
        usageMetadata = streamed.usageMetadata;
      } catch (err: unknown) {
        if (emittedAnyToken) {
          throw err instanceof GeminiError
            ? err
            : new GeminiError('network', 'Response stream was interrupted before completion.');
        }
        const timeoutErr =
          err instanceof GeminiError
            ? err
            : new GeminiError('timeout', 'Response stream timed out waiting for the model.');
        recordModelCooldown(activeModel, Date.now(), {
          reason: 'timeout',
          detail: timeoutErr.message,
        });
        lastSwitchReason = 'timeout';
        lastSwitchDetail = timeoutErr.message;
        lastError = timeoutErr;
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

    const latencyMs = Math.round(performance.now() - startTime);
    const activeIdx = orderedIds.indexOf(activeModel);
    const switched = Boolean(primaryModel && activeModel !== primaryModel);
    const recoveredHigherModel =
      !manualModelPin && switched && activeIdx >= 0 && activeIdx < requestedIdx;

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
      switchDetail: switched && !recoveredHigherModel ? lastSwitchDetail : undefined,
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
