import { test, expect } from '@playwright/test';
import { buildSseBody, setupGeminiMock } from './helpers/geminiMock';

const MOCK_API_KEY = 'AIzaMockChatFailoverKey';

test.describe('Theme, onboarding, key auth, streaming, error retry, and failover (R7 #2-#7)', () => {
  test('applies dark class before React renders after reload with dark theme saved', async ({
    page,
  }) => {
    await page.goto('/');

    await page.getByTitle('Switch to dark mode').click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.addInitScript(() => {
      if (window.top !== window) return;
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __darkAtDomContentLoaded: boolean }).__darkAtDomContentLoaded =
          document.documentElement.classList.contains('dark');
      });
    });

    await page.reload();
    const darkBeforeReact = await page.evaluate(
      () => (window as unknown as { __darkAtDomContentLoaded: boolean }).__darkAtDomContentLoaded
    );
    expect(darkBeforeReact).toBe(true);
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('returns local onboarding message without calling Google servers when no key is set', async ({
    page,
  }) => {
    const captured = await setupGeminiMock(page);
    await page.goto('/');

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Hello without key');
    await page.getByTitle('Send message').click();

    await expect(page.getByText('Local onboarding (No model was called)')).toBeVisible();
    await expect(page.getByText('Configure your API key')).toBeVisible();
    expect(captured).toHaveLength(0);
  });

  test('verifies key with x-goog-api-key header and never puts key= in request URLs', async ({
    page,
  }) => {
    const captured = await setupGeminiMock(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByPlaceholder('AIzaSy...').fill(MOCK_API_KEY);
    await page.getByRole('button', { name: /Test key/i }).click();

    await expect(page.getByText('Verified', { exact: true })).toBeVisible();
    expect(captured.length).toBeGreaterThan(0);

    for (const req of captured) {
      expect(req.url).not.toContain('key=');
      expect(req.url).not.toContain(MOCK_API_KEY);
      expect(req.headers['x-goog-api-key']).toBe(MOCK_API_KEY);
    }
  });

  test('streams SSE chunks smoothly until completion', async ({ page }) => {
    await setupGeminiMock(page, {
      sseChunks: ['First streamed chunk ', 'followed by second chunk complete.'],
    });
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Stream test');
    await page.getByTitle('Send message').click();

    await expect(
      page.getByText('First streamed chunk followed by second chunk complete.')
    ).toBeVisible();
  });

  test('shows real error bubble with Retry on HTTP 500 and recovers on HTTP 200', async ({
    page,
  }) => {
    let shouldFail = true;
    await setupGeminiMock(page, {
      onGenerate: async (route, _modelId, isStream) => {
        if (shouldFail) {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ error: { message: 'Upstream 500 backend failure' } }),
          });
          return;
        }
        if (isStream) {
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream; charset=utf-8',
            body: buildSseBody(['Recovered response after retry.']),
          });
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Recovered response after retry.' }] } }],
            }),
          });
        }
      },
    });

    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Trigger 500');
    await page.getByTitle('Send message').click();

    const retryBtn = page.getByRole('button', { name: 'Retry' });
    await expect(retryBtn).toBeVisible();
    await expect(page.getByText('Local onboarding (No model was called)')).not.toBeVisible();

    shouldFail = false;
    await retryBtn.click();

    await expect(page.getByText('Recovered response after retry.')).toBeVisible();
  });

  test('fails over cleanly when primary model returns HTTP 429 and backup succeeds', async ({
    page,
  }) => {
    await setupGeminiMock(page, {
      onGenerate: async (route, modelId, isStream) => {
        if (modelId === 'gemini-2.5-flash') {
          await route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({ error: { message: 'Resource exhausted (429)' } }),
          });
          return;
        }
        if (isStream) {
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream; charset=utf-8',
            body: buildSseBody(['Answered smoothly by Flash-Lite backup.']),
          });
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              candidates: [
                { content: { parts: [{ text: 'Answered smoothly by Flash-Lite backup.' }] } },
              ],
            }),
          });
        }
      },
    });

    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Trigger failover');
    await page.getByTitle('Send message').click();

    await expect(page.getByText('Answered smoothly by Flash-Lite backup.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Gemini 2\.5 Flash-Lite/i })).toBeVisible();
    await expect(page.getByText('Rate limit failover')).toHaveCount(0);
    await expect(page.getByText(/Fallback/i)).toHaveCount(0);
  });

  test('stops an in-flight reply via the Stop button without errors and allows immediate resend', async ({
    page,
  }) => {
    let releaseFirstRequest: (() => void) | null = null;
    let callCount = 0;

    await setupGeminiMock(page, {
      onGenerate: async (route, _modelId, isStream) => {
        callCount += 1;
        if (callCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstRequest = resolve;
          });
          await route.abort().catch(() => {});
          return;
        }
        if (isStream) {
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream; charset=utf-8',
            body: buildSseBody(['Revised prompt answered cleanly.']),
          });
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Revised prompt answered cleanly.' }] } }],
            }),
          });
        }
      },
    });

    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    const input = page.getByPlaceholder('Message Syntax, ask a question, or analyze code...');
    await input.fill('First prompt to cancel');
    await page.getByTitle('Send message').click();

    const stopBtn = page.getByRole('button', { name: 'Stop generating' });
    await expect(stopBtn).toBeVisible();
    await stopBtn.click();

    await expect(stopBtn).toHaveCount(0);
    await expect(page.getByTitle('Send message')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);

    await input.fill('Revised prompt');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('Revised prompt answered cleanly.')).toBeVisible();

    releaseFirstRequest?.();
  });
});
