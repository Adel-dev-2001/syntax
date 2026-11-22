import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sendGeminiChat } from './chat';
import { GeminiError, classifyHttpError } from './errors';
import { orderFailoverModels } from './modelCatalog';
import { SEED_MODELS } from './config';
import { clearAllModelCooldowns, recordModelCooldown } from './cooldowns';
import {
  fetchLiveAvailableModels,
  getPreferredActiveModel,
  resetAllKeyScopedCaches,
} from './discovery';
import { probeSingleCandidate, verifyCandidatesLazy } from './probe';
import { readGeminiSseStream } from './stream';
import { STORAGE_KEYS } from '../storageKeys';

describe('Gemini client header auth, real errors, failover, and lazy verification', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses x-goog-api-key header cleanly without query ?key= and throws GeminiError on HTTP 500 across all models', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Internal backend error' } }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      sendGeminiChat({
        apiKey: 'AIzaSecretTestKey123456',
        model: 'gemini-2.5-flash',
        messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
        stream: false,
      })
    ).rejects.toMatchObject({
      name: 'GeminiError',
      kind: 'server',
    });

    expect(fetchMock).toHaveBeenCalled();
    for (const call of fetchMock.mock.calls) {
      const [url, init] = call as [string, RequestInit];
      expect(url).not.toContain('key=');
      expect(url).not.toContain('AIzaSecretTestKey123456');
      const headers = new Headers(init.headers);
      expect(headers.get('x-goog-api-key')).toBe('AIzaSecretTestKey123456');
    }
  });

  it('returns Local onboarding only when no API key is configured', async () => {
    const res = await sendGeminiChat({
      apiKey: '',
      model: 'gemini-2.5-flash',
      messages: [{ id: 'u1', role: 'user', content: 'Hello', timestamp: 1000 }],
    });

    expect(res.modelUsed).toBe('Local onboarding');
    expect(res.usedLocalOnboarding).toBe(true);
    expect(res.text).toContain('Configure your API key');
    expect(res.text).toContain('no AI model was called');
    expect(res.text).not.toContain('actively working on it');
  });

  it('marks 5xx and network probe failures as unverified and falls back to unverified seed list when 0 probes verify', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Service unavailable' } }), {
        status: 503,
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const verification = await verifyCandidatesLazy(
      [
        {
          id: 'gemini-3-flash',
          name: 'Gemini 3 Flash',
          description: 'Gemini 3 Flash',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General chat',
        },
      ],
      'AIzaProbeKey'
    );

    expect(verification.verified).toBe(false);
    expect(verification.models).toHaveLength(SEED_MODELS.length);
    expect(verification.models.every((m) => m.unverified === true)).toBe(true);
  });

  it('keeps -latest aliases at the very end of the failover chain', () => {
    const ordered = orderFailoverModels(
      [
        {
          id: 'gemini-flash-latest',
          name: 'Gemini Flash Latest',
          description: 'Alias',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'Fallback',
        },
        {
          id: 'gemini-3-flash',
          name: 'Gemini 3 Flash',
          description: 'Latest',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-2.5-flash',
          name: 'Gemini 2.5 Flash',
          description: 'Stable',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'gemini-3-flash'
    );

    expect(ordered).toEqual(['gemini-3-flash', 'gemini-2.5-flash', 'gemini-flash-latest']);
    expect(() => new GeminiError('network', 'Offline')).not.toThrow();
  });

  it('drops zero-quota (limit: 0) models on free keys while preserving canonical rank order and selecting the live 200 OK model', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-4-argon')) {
        return new Response(
          JSON.stringify({
            error: {
              message:
                'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0',
            },
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('gemini-4-carbon')) {
        return new Response(
          JSON.stringify({ error: { message: 'Resource has been exhausted (429).' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const verification = await verifyCandidatesLazy(
      [
        {
          id: 'gemini-4-argon',
          name: 'Gemini 4 Argon',
          description: 'Gemini 4 Argon',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-4-carbon',
          name: 'Gemini 4 Carbon',
          description: 'Gemini 4 Carbon',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Gemini 4 Hydrogen',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaFreeTierKey'
    );

    expect(verification.verified).toBe(true);
    expect(verification.models.map((m) => m.id)).toEqual(['gemini-4-carbon', 'gemini-4-hydrogen']);
    expect(verification.models[1].badge).toBe('Newest');
    // Right now gemini-4-carbon is cooling, so live 200 OK gemini-4-hydrogen is selected immediately.
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-hydrogen');
    // Once cooldown expires, canonical rank order restores gemini-4-carbon automatically.
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-carbon');
  });

  it('sets switchedFrom and switchedReason when bypassing a primary model already in cooldown', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-argon',
          name: 'Gemini 4 Argon',
          description: 'Primary',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Backup',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ])
    );
    recordModelCooldown('gemini-4-argon');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Answer from backup' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiChat({
      apiKey: 'AIzaTestFailoverNotifyKey',
      model: 'gemini-4-argon',
      messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
      stream: false,
    });

    expect(res.modelUsed).toBe('gemini-4-hydrogen');
    expect(res.switchedFrom).toBe('gemini-4-argon');
    expect(res.switchedReason).toBe('quota');
  });

  it('paginates remote models endpoint via nextPageToken and merges results', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('models?pageSize=100') && !url.includes('pageToken=')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-flash-lite',
                displayName: 'Gemini 2.5 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
            nextPageToken: 'page_two_token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('pageToken=page_two_token')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-flash',
                displayName: 'Gemini 2.5 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const live = await fetchLiveAvailableModels('AIzaPaginationKey', true);
    expect(live.unverified).toBe(false);
    expect(live.models.map((m) => m.id)).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('pageToken=page_two_token'))).toBe(
      true
    );
  });

  it('omits interruptedReason from subsequent Gemini request contents', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Continued cleanly' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await sendGeminiChat({
      apiKey: 'AIzaInterruptedTestKey',
      model: 'gemini-2.5-flash',
      messages: [
        { id: 'u1', role: 'user', content: 'Write code', timestamp: 1000 },
        {
          id: 'a1',
          role: 'assistant',
          content: 'Partial answer',
          interruptedReason: 'Connection dropped mid-stream',
          timestamp: 1001,
        },
        { id: 'u2', role: 'user', content: 'Continue', timestamp: 1002 },
      ],
      stream: false,
    });

    const [, reqInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const bodyText = String(reqInit.body || '');
    expect(bodyText).toContain('Partial answer');
    expect(bodyText).not.toContain('Connection dropped mid-stream');
    expect(bodyText).not.toContain('Stream interrupted');
  });

  it('narrows region classification to explicit Google location-unsupported messages', () => {
    const quotaWithRegionWord = classifyHttpError(429, {
      message: 'Quota exceeded in region us-central1',
    });
    expect(quotaWithRegionWord.kind).toBe('quota');

    const overloadedWithRegionWord = classifyHttpError(503, {
      message: 'Backend overloaded in region europe-west1',
    });
    expect(overloadedWithRegionWord.kind).toBe('overloaded');

    const serverWithRegionWord = classifyHttpError(500, {
      message: 'Internal error in region europe-west1',
    });
    expect(serverWithRegionWord.kind).toBe('server');

    const realRegionError = classifyHttpError(400, {
      message: 'User location is not supported for the API use.',
    });
    expect(realRegionError.kind).toBe('region');

    const invalidKeyError = classifyHttpError(403, {
      message: 'API key not valid. Please pass a valid API key.',
    });
    expect(invalidKeyError.kind).toBe('invalid_key');
  });

  it('probes Gemini 4+ models safely without temperature, falls back on 400 thinkingConfig, and probes past 12 limit:0 models', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.includes('gemini-4-paid-')) {
        return new Response(JSON.stringify({ error: { message: 'Quota exceeded, limit: 0' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('gemini-4-hydrogen')) {
        expect(body.generationConfig?.temperature).toBeUndefined();
        expect(body.generationConfig?.maxOutputTokens).toBe(128);
        if (body.generationConfig?.thinkingConfig) {
          return new Response(
            JSON.stringify({ error: { message: 'Invalid argument: thinkingConfig unsupported' } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const paidCandidates = Array.from({ length: 15 }, (_, idx) => ({
      id: `gemini-4-paid-${idx}`,
      name: `Gemini 4 Paid ${idx}`,
      description: 'Paid only',
      badge: 'Pro',
      maxTokens: 1_048_576,
      recommendedFor: 'Complex',
    }));

    const verification = await verifyCandidatesLazy(
      [
        ...paidCandidates,
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Gemini 4 Hydrogen',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaFreeProbeBeyond12Key'
    );

    expect(verification.verified).toBe(true);
    expect(verification.models.map((m) => m.id)).toEqual(['gemini-4-hydrogen']);
  });

  it('automatically recovers to a higher-priority model once cooldown clears and omits temperature on Gemini 4+ chat', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Top model',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-2.5-flash',
          name: 'Gemini 2.5 Flash',
          description: 'Fallback model',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ])
    );

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: 'Recovered on Gemini 4 Hydrogen' }] },
              finishReason: 'STOP',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiChat({
      apiKey: 'AIzaRecoveryKey',
      model: 'gemini-2.5-flash',
      messages: [{ id: 'u1', role: 'user', content: 'Hello', timestamp: 1000 }],
      stream: false,
    });

    expect(res.modelUsed).toBe('gemini-4-hydrogen');
    expect(res.switchedFrom).toBe('gemini-2.5-flash');
    expect(res.switchedReason).toBe('recovered');

    const [, reqInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(reqInit.body || '{}'));
    expect(parsedBody.generationConfig.temperature).toBeUndefined();
    expect(parsedBody.generationConfig.maxOutputTokens).toBe(65_536);
    expect(parsedBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'medium' });
    // Live workspace context accurately injects the full verified failover pipeline
    const sysText = String(parsedBody.systemInstruction?.parts?.[0]?.text || '');
    expect(sysText).toContain('Gemini 4 Hydrogen (gemini-4-hydrogen)');
    expect(sysText).toContain('Gemini 2.5 Flash (gemini-2.5-flash)');
    expect(sysText).toContain('NOT permanently locked to one model');
  });

  it('re-probes live models when verified cache TTL expires', async () => {
    let probeCalls = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('models?pageSize=100')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-4-hydrogen',
                displayName: 'Gemini 4 Hydrogen',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      probeCalls += 1;
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await fetchLiveAvailableModels('AIzaTtlTestKey', false);
    expect(probeCalls).toBe(1);

    // Within TTL -> uses cache without re-probing
    await fetchLiveAvailableModels('AIzaTtlTestKey', false);
    expect(probeCalls).toBe(1);

    // Age the stored cache metadata past the 4-hour TTL
    const rawMeta = localStorage.getItem(STORAGE_KEYS.VERIFIED_MODELS_SIG);
    const meta = JSON.parse(rawMeta || '{}') as { sig: string; verifiedAt: number };
    localStorage.setItem(
      STORAGE_KEYS.VERIFIED_MODELS_SIG,
      JSON.stringify({ ...meta, verifiedAt: Date.now() - (4 * 60 * 60_000 + 60_000) })
    );

    await fetchLiveAvailableModels('AIzaTtlTestKey', false);
    expect(probeCalls).toBe(2);
  });

  it('retries transient 503 high-demand spikes once and preserves still-overloaded top models on cooldown for auto-recovery', async () => {
    const attempts: Record<string, number> = {};
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-4-argon')) {
        return new Response(JSON.stringify({ error: { message: 'Quota exceeded, limit: 0' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('gemini-4-hydrogen')) {
        attempts.hydrogen = (attempts.hydrogen || 0) + 1;
        return new Response(JSON.stringify({ error: { message: 'High demand (503).' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('gemini-3.8-flash')) {
        attempts.flash38 = (attempts.flash38 || 0) + 1;
        if (attempts.flash38 === 1) {
          return new Response(JSON.stringify({ error: { message: 'High demand (503).' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const verification = await verifyCandidatesLazy(
      [
        {
          id: 'gemini-4-argon',
          name: 'Gemini 4 Argon',
          description: 'Paid only',
          badge: 'Pro',
          maxTokens: 1_048_576,
          recommendedFor: 'Complex',
        },
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Gen 4 free',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.8-flash',
          name: 'Gemini 3.8 Flash',
          description: 'Gen 3.8',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.6-flash',
          name: 'Gemini 3.6 Flash',
          description: 'Gen 3.6',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaOverloadKey'
    );

    expect(attempts.hydrogen).toBe(2);
    expect(attempts.flash38).toBe(2);
    expect(verification.verified).toBe(true);
    expect(verification.models.map((m) => m.id)).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
    ]);
    // Immediately activates live 200 OK gemini-3.8-flash while gemini-4-hydrogen cools down from 503
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-3.8-flash');
    // Once cooldown clears, restores gemini-4-hydrogen automatically
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-hydrogen');
  });

  it('preserves a timed-out top model on cooldown when other models confirm, while staying unverified if all time out', async () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-4-hydrogen')) {
        throw abortErr;
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const mixed = await verifyCandidatesLazy(
      [
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Congested top model',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Fast live backup',
          badge: 'Lite',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
        },
      ],
      'AIzaTimeoutRecoveryKey'
    );

    expect(mixed.verified).toBe(true);
    expect(mixed.models.map((m) => m.id)).toEqual(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
    expect(getPreferredActiveModel(mixed.models)).toBe('gemini-3.5-flash-lite');

    // If ALL models time out, verification must still report unverified
    const allTimeout = await verifyCandidatesLazy(
      [
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Offline',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaTimeoutRecoveryKey'
    );
    expect(allTimeout.verified).toBe(false);
  });

  it('keeps active reasoning SSE streams alive while thought frames arrive, and times out only on silent stalls', async () => {
    const encoder = new TextEncoder();

    // Case 1: Slow reasoning stream that sends thought frames past firstTokenTimeoutMs, then emits answer
    const activeThinkingStream = new ReadableStream<Uint8Array>({
      start(controller) {
        setTimeout(() => {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"step 1","thought":true}]}}]}\n\n'
            )
          );
        }, 25);
        setTimeout(() => {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"step 2","thought":true}]}}]}\n\n'
            )
          );
        }, 55);
        setTimeout(() => {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"Final answer!"}]},"finishReason":"STOP"}]}\n\n'
            )
          );
          controller.close();
        }, 90);
      },
    });
    const activeRes = new Response(activeThinkingStream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });

    const result = await readGeminiSseStream(activeRes, () => {}, {
      firstTokenTimeoutMs: 50,
      idleTimeoutMs: 80,
      maxThinkingDurationMs: 500,
    });
    expect(result.text).toBe('Final answer!');

    // Case 2: Truly silent/hung stream times out cleanly with kind: 'timeout'
    const silentStream = new ReadableStream<Uint8Array>({
      start() {
        // Intentionally never emits any bytes
      },
    });
    const silentRes = new Response(silentStream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
    await expect(
      readGeminiSseStream(silentRes, () => {}, {
        firstTokenTimeoutMs: 60,
        idleTimeoutMs: 80,
      })
    ).rejects.toMatchObject({
      name: 'GeminiError',
      kind: 'timeout',
    });
  });

  it('differentiates 401, 403, 404, 429, 503, and 504 errors and never silently fails over on 401 or 403', async () => {
    expect(classifyHttpError(401, { message: 'Unauthorized' }).kind).toBe('invalid_key');
    expect(classifyHttpError(403, { message: 'Permission denied on resource' }).kind).toBe(
      'permission'
    );
    expect(classifyHttpError(404, { message: 'Model not found' }).kind).toBe('not_found');
    expect(classifyHttpError(429, { message: 'Quota exceeded, limit: 20 PerDay' }).kind).toBe(
      'quota'
    );
    expect(classifyHttpError(503, { message: 'Service overloaded' }).kind).toBe('overloaded');
    expect(classifyHttpError(504, { message: 'Gateway timeout' }).kind).toBe('timeout');

    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Primary',
          badge: 'Hydrogen',
          maxTokens: 1_048_576,
          maxOutputTokens: 65_536,
          recommendedFor: 'Reasoning',
        },
        {
          id: 'gemini-3.8-flash',
          name: 'Gemini 3.8 Flash',
          description: 'Backup',
          badge: 'Stable',
          maxTokens: 1_048_576,
          maxOutputTokens: 65_536,
          recommendedFor: 'General',
        },
      ])
    );

    const fetch403 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Permission denied for project' } }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetch403);

    await expect(
      sendGeminiChat({
        apiKey: 'AIzaForbiddenKey',
        model: 'gemini-4-hydrogen',
        messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
        stream: false,
      })
    ).rejects.toMatchObject({ kind: 'permission', statusCode: 403 });
    // Must stop immediately on 403 without silently falling over to backup models
    expect(fetch403).toHaveBeenCalledTimes(1);
  });

  it('probes streamGenerateContent first, falls back to generateContent if streaming is unsupported, and wipes all key caches on reset', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes(':streamGenerateContent')) {
        return new Response(
          JSON.stringify({ error: { message: 'streamGenerateContent is not supported' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const outcome = await probeSingleCandidate(
      {
        id: 'gemini-3.7-flash',
        name: 'Gemini 3.7 Flash',
        description: 'Gemini 3.7 Flash',
        badge: 'Routed',
        tier: 'flash',
        maxTokens: 1_048_576,
        maxOutputTokens: 65_536,
        supportsStreaming: true,
        recommendedFor: 'General',
      },
      'AIzaStreamCheckKey'
    );
    expect(outcome.status).toBe('ok');
    expect(outcome.model.supportsStreaming).toBe(false);

    // Key cache reset clears models, signatures, and cooldowns atomically
    localStorage.setItem(STORAGE_KEYS.LIVE_MODELS, '[{"id":"gemini-4-hydrogen"}]');
    localStorage.setItem(STORAGE_KEYS.VERIFIED_MODELS_SIG, '{"sig":"v4:test","verifiedAt":1}');
    recordModelCooldown('gemini-4-hydrogen', Date.now(), { reason: 'rpm' });
    resetAllKeyScopedCaches();
    expect(localStorage.getItem(STORAGE_KEYS.LIVE_MODELS)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.VERIFIED_MODELS_SIG)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.MODEL_COOLDOWNS)).toBeNull();
  });

  it('includes transparent failure reason (switchDetail) on HTTP 504 failover and respects manualModelPin', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Primary',
          badge: 'Hydrogen',
          maxTokens: 1_048_576,
          maxOutputTokens: 65_536,
          recommendedFor: 'Reasoning',
        },
        {
          id: 'gemini-3.8-flash',
          name: 'Gemini 3.8 Flash',
          description: 'Secondary',
          badge: 'Stable',
          maxTokens: 1_048_576,
          maxOutputTokens: 65_536,
          recommendedFor: 'General',
        },
      ])
    );

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-3.8-flash')) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Answered by 3.8 Flash' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Gateway timeout' } }), {
        status: 504,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Manual pin to 3.8 Flash calls 3.8 Flash directly without silently overriding to Hydrogen
    const pinnedRes = await sendGeminiChat({
      apiKey: 'AIzaPinAndFailoverKey',
      model: 'gemini-3.8-flash',
      manualModelPin: true,
      messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
      stream: false,
    });
    expect(pinnedRes.modelUsed).toBe('gemini-3.8-flash');
    expect(pinnedRes.switchedFrom).toBeUndefined();

    // Calling Hydrogen when it returns 504 fails over transparently with explicit reason
    const failoverRes = await sendGeminiChat({
      apiKey: 'AIzaPinAndFailoverKey',
      model: 'gemini-4-hydrogen',
      manualModelPin: true,
      messages: [{ id: 'u2', role: 'user', content: 'Hi again', timestamp: 1001 }],
      stream: false,
    });
    expect(failoverRes.modelUsed).toBe('gemini-3.8-flash');
    expect(failoverRes.switchedFrom).toBe('gemini-4-hydrogen');
    expect(failoverRes.switchedReason).toBe('timeout');
    expect(failoverRes.switchDetail).toMatch(/504/i);
  });
});
