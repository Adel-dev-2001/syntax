import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sendGeminiChat } from './chat';
import { GeminiError, classifyHttpError } from './errors';
import { verifyCandidatesLazy } from './probe';
import { orderFailoverModels } from './modelCatalog';
import { SEED_MODELS } from './config';
import {
  clearAllModelCooldowns,
  clearTemporaryModelCooldowns,
  hasDailyQuotaHitToday,
  isModelInCooldown,
  isModelOverloaded,
  recordModelCooldown,
} from './cooldowns';
import {
  fetchLiveAvailableModels,
  getCachedAvailableModels,
  getPreferredActiveModel,
} from './discovery';
import { readGeminiSseStream } from './stream';
import { formatMarkdownToHtml } from '../pdf/markdownToPrintHtml';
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

  it('drops zero-quota (limit: 0) paid models on free keys while preserving non-zero 429 cooldown recovery order', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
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
          id: 'gemini-4-carbon',
          name: 'Gemini 4 Carbon',
          description: 'Gemini 4 Carbon',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-4-argon',
          name: 'Gemini 4 Argon',
          description: 'Gemini 4 Argon',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaPaidCooldownKey'
    );

    expect(verification.verified).toBe(true);
    expect(verification.models.map((m) => m.id)).toEqual(['gemini-4-carbon', 'gemini-4-argon']);
    expect(verification.models[1].badge).toBe('Newest');
    // Right now gemini-4-carbon is cooling, so live 200 OK gemini-4-argon is selected immediately.
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-argon');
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

    const serverWithRegionWord = classifyHttpError(503, {
      message: 'Backend overloaded in region europe-west1',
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
        if (body.generationConfig?.thinkingConfig) {
          expect(body.generationConfig?.maxOutputTokens).toBe(16);
          return new Response(
            JSON.stringify({ error: { message: 'Invalid argument: thinkingConfig unsupported' } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        expect(body.generationConfig?.maxOutputTokens).toBe(32);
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
    expect(parsedBody.generationConfig.maxOutputTokens).toBeUndefined();
    expect(parsedBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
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

  it('fails over immediately on 503 high-demand spikes without duplicate quota burn and preserves overloaded top models for auto-recovery', async () => {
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

    expect(attempts.hydrogen).toBe(1);
    expect(attempts.flash38).toBe(1);
    expect(verification.verified).toBe(true);
    // Excludes limit:0 (argon) while retaining overloaded 503 (hydrogen) in canonical priority order
    // on a short overload cooldown so 3.8-flash activates now and hydrogen recovers once demand eases.
    expect(verification.models.map((m) => m.id)).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
    ]);
    expect(verification.models.every((m) => m.probed)).toBe(true);
    expect(isModelOverloaded('gemini-4-hydrogen')).toBe(true);
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-3.8-flash');
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-hydrogen');
  });

  it('retains a timed-out top model on overload cooldown while activating live backups, and stays unverified if all time out', async () => {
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
    expect(isModelOverloaded('gemini-4-hydrogen')).toBe(true);
    expect(getPreferredActiveModel(mixed.models)).toBe('gemini-3.5-flash-lite');
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(mixed.models)).toBe('gemini-4-hydrogen');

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

  it('aborts a stalled SSE stream that emits no visible tokens within firstTokenTimeoutMs instead of hanging on Thinking', async () => {
    const encoder = new TextEncoder();
    const stalledStream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Emit only hidden thought chunks and never emit a visible answer token
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"internal thought","thought":true}]}}]}\n\n'
          )
        );
      },
    });
    const fakeResponse = new Response(stalledStream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });

    await expect(
      readGeminiSseStream(fakeResponse, () => {}, {
        firstTokenTimeoutMs: 60,
        idleTimeoutMs: 200,
      })
    ).rejects.toMatchObject({
      name: 'GeminiError',
      kind: 'network',
    });
  });

  it('clears stale cooldown on 200 OK and parses array-wrapped Google SSE error payloads', async () => {
    recordModelCooldown('gemini-4-hydrogen', Date.now(), { isDaily: true });

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-4-argon')) {
        // Google streamGenerateContent error payloads can arrive wrapped in an array
        return new Response(
          JSON.stringify([{ error: { code: 429, message: 'Quota exceeded, limit: 0' } }]),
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
          description: 'Paid only',
          badge: 'Pro',
          maxTokens: 1_048_576,
          recommendedFor: 'Complex',
        },
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Recovered',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ],
      'AIzaClearCooldownKey'
    );

    expect(verification.verified).toBe(true);
    expect(verification.models.map((m) => m.id)).toEqual(['gemini-4-hydrogen']);
    expect(getPreferredActiveModel(verification.models)).toBe('gemini-4-hydrogen');
  });

  it('uses low thinking uniformly on Gemini 3+ and 4+ probes (avoiding 400 on 3.7/3.8 Flash) and avoids re-probing all models on same-day Test key when top model hit daily limit', async () => {
    const seenThinkingLevels: Record<string, string | undefined> = {};
    let probeCalls = 0;

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('models?pageSize=100')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-4-hydrogen',
                displayName: 'Gemini 4 Hydrogen',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.8-flash',
                displayName: 'Gemini 3.8 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      probeCalls += 1;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      expect(body.generationConfig?.maxOutputTokens).toBe(16);
      if (url.includes('gemini-4-hydrogen')) {
        seenThinkingLevels['gemini-4-hydrogen'] =
          body.generationConfig?.thinkingConfig?.thinkingLevel;
      }
      if (url.includes('gemini-3.8-flash')) {
        seenThinkingLevels['gemini-3.8-flash'] =
          body.generationConfig?.thinkingConfig?.thinkingLevel;
      }

      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    // Initial parallel verification confirms both live 200 OK models using low thinking.
    const initial = await fetchLiveAvailableModels('AIzaSameDayPingKey', true);
    expect(initial.unverified).toBe(false);
    expect(initial.models.map((m) => m.id)).toEqual(['gemini-4-hydrogen', 'gemini-3.8-flash']);
    expect(probeCalls).toBe(2);
    expect(seenThinkingLevels['gemini-4-hydrogen']).toBe('low');
    expect(seenThinkingLevels['gemini-3.8-flash']).toBe('low');

    // Simulate top model hitting daily RPD limit; rapid repeat Test key pings ONLY #2 (1 probe).
    recordModelCooldown('gemini-4-hydrogen', Date.now(), { isDaily: true });
    probeCalls = 0;

    const retest = await fetchLiveAvailableModels('AIzaSameDayPingKey', true);
    expect(retest.unverified).toBe(false);
    expect(probeCalls).toBe(1);
    expect(seenThinkingLevels['gemini-3.8-flash']).toBe('low');
    expect(getPreferredActiveModel(retest.models)).toBe('gemini-3.8-flash');
  });

  it('prunes standby limit:0 models on chat failover, handles late SSE 429 errors, and preserves daily limits when clearing temporary cooldowns', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-3.1-pro-preview',
          name: 'Gemini 3.1 Pro Preview',
          description: 'Paid standby',
          badge: 'Pro',
          maxTokens: 1_048_576,
          recommendedFor: 'Complex',
        },
        {
          id: 'gemini-3.8-flash',
          name: 'Gemini 3.8 Flash',
          description: 'Late SSE 429',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Healthy backup',
          badge: 'Lite',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
        },
      ])
    );

    const encoder = new TextEncoder();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-3.1-pro-preview')) {
        return new Response(
          JSON.stringify({ error: { code: 429, message: 'Quota exceeded, limit: 0' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('gemini-3.8-flash')) {
        // Late 429 error embedded inside an already-opened 200 OK SSE stream
        const errStream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"error":{"code":429,"message":"RequestsPerDay quota exceeded"}}\n\n'
              )
            );
            controller.close();
          },
        });
        return new Response(errStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      const okStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"candidates":[{"content":{"parts":[{"text":"Clean failover answer"}]},"finishReason":"STOP"}]}\n\n'
            )
          );
          controller.close();
        },
      });
      return new Response(okStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiChat({
      apiKey: 'AIzaPruneAndSseErrorKey',
      model: 'gemini-3.1-pro-preview',
      messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
      stream: true,
    });

    expect(res.modelUsed).toBe('gemini-3.5-flash-lite');
    expect(res.text).toBe('Clean failover answer');
    // Paid-only limit:0 standby model is pruned permanently from cached list
    expect(getCachedAvailableModels().map((m) => m.id)).toEqual([
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);
    // Late SSE RequestsPerDay error recorded daily limit; clearing temporary cooldowns preserves it
    expect(hasDailyQuotaHitToday('gemini-3.8-flash')).toBe(true);
    recordModelCooldown('gemini-3.5-flash-lite');
    expect(isModelInCooldown('gemini-3.5-flash-lite')).toBe(true);
    clearTemporaryModelCooldowns();
    expect(isModelInCooldown('gemini-3.5-flash-lite')).toBe(false);
    expect(hasDailyQuotaHitToday('gemini-3.8-flash')).toBe(true);
  });

  it('fails over immediately on chat HTTP 503 high-demand spikes without burning duplicate quota and reports overload rather than quota failover', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-hydrogen',
          name: 'Gemini 4 Hydrogen',
          description: 'Primary',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.6-flash',
          name: 'Gemini 3.6 Flash',
          description: 'Backup',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ])
    );

    let hydrogenCalls = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('gemini-4-hydrogen')) {
        hydrogenCalls += 1;
        return new Response(
          JSON.stringify({
            error: {
              code: 503,
              message: 'This model is currently experiencing high demand.',
              status: 'UNAVAILABLE',
            },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: 'Answered by Gemini 3.6 Flash' }] },
              finishReason: 'STOP',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiChat({
      apiKey: 'AIzaOverloadSwitchTestKey',
      model: 'gemini-4-hydrogen',
      messages: [{ id: 'u1', role: 'user', content: 'Hello', timestamp: 1000 }],
      stream: false,
    });

    expect(hydrogenCalls).toBe(1);
    expect(res.modelUsed).toBe('gemini-3.6-flash');
    expect(res.switchedFrom).toBe('gemini-4-hydrogen');
    expect(res.switchedReason).toBe('overload');
    expect(isModelOverloaded('gemini-4-hydrogen')).toBe(true);
  });

  it('probes all candidates in parallel without misclassifying paid keys on Carbon limit:0 and retains overloaded large models for auto-recovery', async () => {
    const catalog = [
      {
        id: 'gemini-4-carbon',
        name: 'Gemini 4 Carbon',
        description: 'Flagship',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-4-argon',
        name: 'Gemini 4 Argon',
        description: 'Paid',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-4-neon',
        name: 'Gemini 4 Neon',
        description: 'Paid',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-4-hydrogen',
        name: 'Gemini 4 Hydrogen',
        description: 'Free heavy',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-3.8-flash',
        name: 'Gemini 3.8 Flash',
        description: 'Currently 503',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-omni-1.1-flash',
        name: 'Gemini Omni 1.1 Flash',
        description: 'Hidden limit:0',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
      {
        id: 'gemini-3.5-flash-lite',
        name: 'Gemini 3.5 Flash Lite',
        description: 'Fast 500 RPD',
        badge: 'Lite',
        maxTokens: 1_048_576,
        recommendedFor: 'Fast',
      },
      {
        id: 'gemini-3-flash-preview',
        name: 'Gemini 3 Flash Preview',
        description: 'Fast Flash',
        badge: 'Preview',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      },
    ];

    // Free key: Carbon, Argon, Neon, and Omni all return real limit:0 -> excluded;
    // 3.8-flash returns 503 -> retained on short overload cooldown; 4-hydrogen activates #1.
    const probedFreeIds: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        const match = /models\/([^/:]+):/.exec(url);
        const id = match?.[1] || '';
        probedFreeIds.push(id);
        if (
          id === 'gemini-4-carbon' ||
          id === 'gemini-4-argon' ||
          id === 'gemini-4-neon' ||
          id === 'gemini-omni-1.1-flash'
        ) {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded, limit: 0' } }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (id === 'gemini-3.8-flash') {
          return new Response(
            JSON.stringify({ error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const freeRes = await verifyCandidatesLazy(catalog, 'AIzaAutoFreeKey');
    expect(freeRes.verified).toBe(true);
    expect(probedFreeIds[0]).toBe('gemini-4-carbon');
    expect(probedFreeIds).toContain('gemini-4-argon');
    expect(freeRes.models.map((m) => m.id)).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
    ]);
    expect(getPreferredActiveModel(freeRes.models)).toBe('gemini-4-hydrogen');
    expect(isModelOverloaded('gemini-3.8-flash')).toBe(true);
    expect(freeRes.models.every((m) => m.probed)).toBe(true);

    // Paid key where ONLY #1 Carbon returns limit:0 while Argon and Neon respond 200 OK:
    // must NOT assume free tier or drop Argon/Neon.
    clearAllModelCooldowns();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        const match = /models\/([^/:]+):/.exec(url);
        const id = match?.[1] || '';
        if (id === 'gemini-4-carbon' || id === 'gemini-omni-1.1-flash') {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded, limit: 0' } }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    const carbonRestrictedPaidRes = await verifyCandidatesLazy(catalog, 'AIzaCarbonRestrictedPaid');
    expect(carbonRestrictedPaidRes.verified).toBe(true);
    expect(carbonRestrictedPaidRes.models.slice(0, 2).map((m) => m.id)).toEqual([
      'gemini-4-argon',
      'gemini-4-neon',
    ]);
    expect(getPreferredActiveModel(carbonRestrictedPaidRes.models)).toBe('gemini-4-argon');

    // Paid key where Carbon, Argon, and Neon are temporarily 503 while Hydrogen responds 200 OK:
    // retains Carbon/Argon/Neon in canonical order on short overload cooldown so Hydrogen serves
    // immediately and Carbon recovers automatically once cooldown clears (not banished for 4 hours).
    clearAllModelCooldowns();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        const match = /models\/([^/:]+):/.exec(url);
        const id = match?.[1] || '';
        if (id === 'gemini-4-carbon' || id === 'gemini-4-argon' || id === 'gemini-4-neon') {
          return new Response(
            JSON.stringify({ error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const paid503Res = await verifyCandidatesLazy(catalog, 'AIzaPaid503Key');
    expect(paid503Res.verified).toBe(true);
    expect(paid503Res.models.slice(0, 4).map((m) => m.id)).toEqual([
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-neon',
      'gemini-4-hydrogen',
    ]);
    expect(getPreferredActiveModel(paid503Res.models)).toBe('gemini-4-hydrogen');
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(paid503Res.models)).toBe('gemini-4-carbon');

    // Even when 10 higher models are all 503 overloaded, a confirmed 200 OK backup at #11 is
    // guaranteed to stay inside the capped VERIFICATION_TARGET_COUNT list.
    clearAllModelCooldowns();
    const elevenModels = Array.from({ length: 10 }, (_, idx) => ({
      id: `gemini-4-busy-${idx}`,
      name: `Gemini 4 Busy ${idx}`,
      description: 'Busy',
      badge: 'Stable',
      maxTokens: 1_048_576,
      recommendedFor: 'General',
    })).concat([
      {
        id: 'gemini-3.5-flash-lite',
        name: 'Gemini 3.5 Flash Lite',
        description: 'Healthy backup',
        badge: 'Lite',
        maxTokens: 1_048_576,
        recommendedFor: 'Fast',
      },
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('gemini-3.5-flash-lite')) {
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    const elevenRes = await verifyCandidatesLazy(elevenModels, 'AIzaTenBusyOneLiveKey');
    expect(elevenRes.verified).toBe(true);
    expect(elevenRes.models.length).toBe(10);
    expect(elevenRes.models.some((m) => m.id === 'gemini-3.5-flash-lite')).toBe(true);
    expect(getPreferredActiveModel(elevenRes.models)).toBe('gemini-3.5-flash-lite');

    // Paid key with 15 eligible models where ONLY #1 Carbon is temporarily 503 and #2..#15 all
    // return 200 OK: must trim from the lowest-ranked tail and keep Carbon at #1 for auto-recovery.
    clearAllModelCooldowns();
    const fifteenPaidModels = [
      {
        id: 'gemini-4-carbon',
        name: 'Gemini 4 Carbon',
        description: 'Top flagship',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'Complex',
      },
      {
        id: 'gemini-4-argon',
        name: 'Gemini 4 Argon',
        description: 'Second flagship',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'Complex',
      },
      ...Array.from({ length: 13 }, (_, idx) => ({
        id: `gemini-3.${8 - Math.min(idx, 8)}-flash-${idx}`,
        name: `Gemini 3 Flash ${idx}`,
        description: 'Healthy lower model',
        badge: 'Stable',
        maxTokens: 1_048_576,
        recommendedFor: 'General',
      })),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('gemini-4-carbon')) {
          return new Response(
            JSON.stringify({ error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' } }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    const fifteenRes = await verifyCandidatesLazy(fifteenPaidModels, 'AIzaFifteenPaidCarbon503');
    expect(fifteenRes.verified).toBe(true);
    expect(fifteenRes.models.length).toBe(10);
    expect(fifteenRes.models[0].id).toBe('gemini-4-carbon');
    expect(fifteenRes.models[1].id).toBe('gemini-4-argon');
    expect(getPreferredActiveModel(fifteenRes.models)).toBe('gemini-4-argon');
    clearAllModelCooldowns();
    expect(getPreferredActiveModel(fifteenRes.models)).toBe('gemini-4-carbon');

    // Chat encountering 429 limit:0 on a cached model reports 'deprecated' (not 'quota') and prunes it.
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-omni-1.1-flash',
          name: 'Gemini Omni 1.1 Flash',
          description: 'Paid only',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Healthy backup',
          badge: 'Lite',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
        },
      ])
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('gemini-omni-1.1-flash')) {
          return new Response(
            JSON.stringify({ error: { code: 429, message: 'Quota exceeded, limit: 0' } }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Answered by Lite' }] }, finishReason: 'STOP' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const zeroQuotaChat = await sendGeminiChat({
      apiKey: 'AIzaZeroQuotaLabelKey',
      model: 'gemini-omni-1.1-flash',
      messages: [{ id: 'u_zq', role: 'user', content: 'Hi', timestamp: 1000 }],
      stream: false,
    });
    expect(zeroQuotaChat.modelUsed).toBe('gemini-3.5-flash-lite');
    expect(zeroQuotaChat.switchedFrom).toBe('gemini-omni-1.1-flash');
    expect(zeroQuotaChat.switchedReason).toBe('deprecated');
    expect(getCachedAvailableModels().map((m) => m.id)).toEqual(['gemini-3.5-flash-lite']);
  });

  it('uses low Gen-4 thinking automatically, skips per-model 403 mid-chain, and fails on explicit API_KEY_INVALID', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-4-argon-restricted',
          name: 'Gemini 4 Argon Restricted',
          description: 'Restricted standby',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
          probed: false,
        },
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Auto default',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
          probed: true,
        },
        {
          id: 'gemini-4-neon',
          name: 'Gemini 4 Neon',
          description: 'Allowed model',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
          probed: false,
        },
      ])
    );

    const triedUrls: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      triedUrls.push(url);
      if (url.includes('gemini-4-argon-restricted')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 403,
              message: 'Caller does not have access to this restricted model.',
              status: 'PERMISSION_DENIED',
            },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('gemini-3.5-flash-lite')) {
        return new Response(
          JSON.stringify({
            error: { code: 503, message: 'Temporary overload', status: 'UNAVAILABLE' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Answered by Gemini 4 Neon' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendGeminiChat({
      apiKey: 'AIzaPaidRestrictedMidChainKey',
      model: 'gemini-4-argon-restricted',
      messages: [{ id: 'u1', role: 'user', content: 'Hi', timestamp: 1000 }],
      stream: false,
    });

    expect(triedUrls[0]).toContain('gemini-4-argon-restricted');
    expect(res.modelUsed).toBe('gemini-4-neon');
    expect(res.text).toBe('Answered by Gemini 4 Neon');
    // Restricted 403 model was pruned cleanly from cached routing list
    expect(getCachedAvailableModels().map((m) => m.id)).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-4-neon',
    ]);

    // Automatic Gen-4 chat uses fast thinkingLevel: 'low' and honest standby context
    const neonCall = fetchMock.mock.calls.find(([u]) => String(u).includes('gemini-4-neon')) as [
      string,
      RequestInit,
    ];
    const parsedBody = JSON.parse(String(neonCall[1].body || '{}'));
    expect(parsedBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(String(parsedBody.systemInstruction?.parts?.[0]?.text || '')).toContain(
      'standby catalog'
    );

    // Explicit API_KEY_INVALID on 403 still throws invalid_key immediately
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: 403, message: 'API key not valid. Pass a valid key.' },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    await expect(
      sendGeminiChat({
        apiKey: 'AIzaTrulyInvalidKey',
        model: 'gemini-4-neon',
        messages: [{ id: 'u2', role: 'user', content: 'Hi', timestamp: 1001 }],
        stream: false,
      })
    ).rejects.toMatchObject({ name: 'GeminiError', kind: 'invalid_key' });
  });

  it('recovers SSE parsing after a corrupted event, respects pinned -latest aliases, fails fast on region 400 probes, and protects URLs/code in PDF HTML', async () => {
    const encoder = new TextEncoder();
    const mixedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {corrupted-json\n\n' +
              'data: {"candidates":[{"content":{"parts":[{"text":"Recovered token"}]},"finishReason":"STOP"}]}\n\n'
          )
        );
        controller.close();
      },
    });
    const streamRes = await readGeminiSseStream(
      new Response(mixedStream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
      () => {}
    );
    expect(streamRes.text).toBe('Recovered token');

    // Explicitly pinning a -latest alias places it first while keeping other -latest aliases last
    const pinnedLatestOrder = orderFailoverModels(
      [
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Primary',
          badge: 'Lite',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
        },
        {
          id: 'gemini-flash-latest',
          name: 'Gemini Flash Latest',
          description: 'Alias',
          badge: 'Stable',
          maxTokens: 1_048_576,
          recommendedFor: 'Fallback',
        },
        {
          id: 'gemini-pro-latest',
          name: 'Gemini Pro Latest',
          description: 'Alias 2',
          badge: 'Pro',
          maxTokens: 1_048_576,
          recommendedFor: 'Fallback',
        },
      ],
      'gemini-flash-latest'
    );
    expect(pinnedLatestOrder).toEqual([
      'gemini-flash-latest',
      'gemini-3.5-flash-lite',
      'gemini-pro-latest',
    ]);

    // Region-blocked HTTP 400 throws immediately on probe #1 without retrying
    const regionFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 400, message: 'User location is not supported for the API use.' },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', regionFetch);
    await expect(
      verifyCandidatesLazy(
        [
          {
            id: 'gemini-4-hydrogen',
            name: 'Gemini 4 Hydrogen',
            description: 'Gen 4',
            badge: 'Stable',
            maxTokens: 1_048_576,
            recommendedFor: 'General',
          },
        ],
        'AIzaRegionBlockedKey'
      )
    ).rejects.toMatchObject({ name: 'GeminiError', kind: 'region' });
    expect(regionFetch).toHaveBeenCalledTimes(1);

    // PDF markdown formatter preserves '*' inside link href attributes and inline code spans
    const pdfHtml = formatMarkdownToHtml(
      'See [docs](https://example.com/glob/*) for *details* and `a * b * c`.'
    );
    expect(pdfHtml).toContain('href="https://example.com/glob/*"');
    expect(pdfHtml).toContain('>a * b * c</code>');
    expect(pdfHtml).toContain('>details</em>');
  });

  it('aborts an in-flight chat stream immediately on user Stop without recording cooldown or failing over', async () => {
    localStorage.setItem(
      STORAGE_KEYS.LIVE_MODELS,
      JSON.stringify([
        {
          id: 'gemini-3.5-flash-lite',
          name: 'Gemini 3.5 Flash Lite',
          description: 'Primary',
          badge: 'Newest',
          maxTokens: 1_048_576,
          recommendedFor: 'Fast',
        },
        {
          id: 'gemini-3-flash-preview',
          name: 'Gemini 3 Flash Preview',
          description: 'Backup',
          badge: 'Preview',
          maxTokens: 1_048_576,
          recommendedFor: 'General',
        },
      ])
    );

    const encoder = new TextEncoder();
    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => {
        fetchCount += 1;
        const slowStream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"candidates":[{"content":{"parts":[{"text":"Partial start..."}]}}]}\n\n'
              )
            );
          },
        });
        return new Response(slowStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      })
    );

    const abortController = new AbortController();
    const seenTokens: string[] = [];

    const chatPromise = sendGeminiChat({
      apiKey: 'AIzaAbortStreamTestKey',
      model: 'gemini-3.5-flash-lite',
      messages: [{ id: 'u_abort', role: 'user', content: 'Write a long essay', timestamp: 1000 }],
      stream: true,
      signal: abortController.signal,
      onToken: (text) => {
        seenTokens.push(text);
        abortController.abort();
      },
    });

    await expect(chatPromise).rejects.toMatchObject({
      name: 'GeminiError',
      kind: 'aborted',
    });
    expect(seenTokens).toEqual(['Partial start...']);
    expect(fetchCount).toBe(1);
    expect(isModelInCooldown('gemini-3.5-flash-lite')).toBe(false);
  });
});
