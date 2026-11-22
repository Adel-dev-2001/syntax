import { Page, Route } from '@playwright/test';

export interface CapturedGeminiRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  postData: string | null;
}

export interface GeminiMockOptions {
  models?: Array<{ id: string; displayName?: string }>;
  sseChunks?: string[];
  onGenerate?: (
    route: Route,
    modelId: string,
    isStream: boolean,
    requestUrl: string
  ) => Promise<void> | void;
}

export function buildSseBody(chunks: string[]): string {
  return (
    chunks
      .map(
        (text) =>
          `data: ${JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text }] },
                finishReason: 'STOP',
              },
            ],
            usageMetadata: { totalTokenCount: Math.max(10, Math.round(text.length / 4)) },
          })}\n\n`
      )
      .join('') + 'data: [DONE]\n\n'
  );
}

export async function setupGeminiMock(
  page: Page,
  options: GeminiMockOptions = {}
): Promise<CapturedGeminiRequest[]> {
  const captured: CapturedGeminiRequest[] = [];
  const models = options.models || [
    { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite' },
  ];

  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const request = route.request();
    const url = request.url();
    captured.push({
      url,
      method: request.method(),
      headers: await request.allHeaders(),
      postData: request.postData(),
    });

    if (/\/v1beta\/models(?:\?|$)/.test(url)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          models: models.map((m) => ({
            name: `models/${m.id}`,
            displayName: m.displayName || m.id,
            supportedGenerationMethods: ['generateContent', 'streamGenerateContent'],
          })),
        }),
      });
      return;
    }

    const genMatch = /\/models\/([^/:]+):(streamGenerateContent|generateContent)/.exec(url);
    const modelId = genMatch?.[1] || models[0].id;
    const isStream = genMatch?.[2] === 'streamGenerateContent';

    // Handle lightweight verification probe requests transparently unless overridden
    const bodyJson = request.postDataJSON() as
      { generationConfig?: { maxOutputTokens?: number } } | undefined;
    const maxOut = bodyJson?.generationConfig?.maxOutputTokens;
    if (typeof maxOut === 'number' && maxOut <= 128) {
      await route.fulfill({
        status: 200,
        contentType: isStream ? 'text/event-stream; charset=utf-8' : 'application/json',
        body: isStream
          ? buildSseBody(['ok'])
          : JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
            }),
      });
      return;
    }

    if (options.onGenerate) {
      await options.onGenerate(route, modelId, isStream, url);
      return;
    }

    const chunks = options.sseChunks || ['Hello from mocked Gemini.'];
    if (isStream) {
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream; charset=utf-8',
        body: buildSseBody(chunks),
      });
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: chunks.join('') }] },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { totalTokenCount: 25 },
        }),
      });
    }
  });

  return captured;
}
