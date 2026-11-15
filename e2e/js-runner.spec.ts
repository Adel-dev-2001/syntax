import { test, expect, Page } from '@playwright/test';
import { setupGeminiMock } from './helpers/geminiMock';

const MOCK_API_KEY = 'AIzaMockPlaywrightKeyForE2EOnly';

async function installTopWindowHooks(page: Page, apiKey: string) {
  await page.addInitScript((key) => {
    if (window.top !== window) return;
    window.sessionStorage.setItem('syntax_api_key_v1', key);
    (window as unknown as { __cspHits: string[] }).__cspHits = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __cspHits: string[] }).__cspHits.push(
        `${e.violatedDirective}:${e.blockedURI}`
      );
    });
  }, apiKey);
}

async function runSnippetInChat(page: Page, snippet: string) {
  await setupGeminiMock(page, {
    sseChunks: ['```javascript\n' + snippet + '\n```'],
  });
  await installTopWindowHooks(page, MOCK_API_KEY);

  await page.goto('/');

  await page
    .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
    .fill('Execute snippet');
  await page.getByTitle('Send message').click();

  const runButton = page.getByRole('button', { name: 'Run' });
  await expect(runButton).toBeVisible();
  await runButton.click();
}

test.describe('JavaScript worker runner under production CSP (R1)', () => {
  test('runs console logs, warn/error prefixes, trailing comments, and return values with zero CSP violations', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const cspConsoleMsgs: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (/Content Security Policy|CSP/i.test(msg.text())) {
        cspConsoleMsgs.push(msg.text());
      }
    });

    await runSnippetInChat(
      page,
      "console.log('hi', 1 + 1);\nconsole.warn('caution');\nconsole.error('oops');\nreturn 42 // trailing comment"
    );

    await expect(page.getByText('hi 2')).toBeVisible();
    await expect(page.getByText('[WARN] caution')).toBeVisible();
    await expect(page.getByText('[ERROR] oops')).toBeVisible();
    await expect(page.getByText('Return: 42')).toBeVisible();

    const cspHits = await page.evaluate(
      () => (window as unknown as { __cspHits: string[] }).__cspHits
    );
    expect(cspHits).toEqual([]);
    expect(cspConsoleMsgs).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('reports syntax error cleanly without eval CSP violations', async ({
    page,
    browserName,
  }) => {
    const cspConsoleMsgs: string[] = [];
    page.on('console', (msg) => {
      if (/Content Security Policy|CSP/i.test(msg.text())) {
        cspConsoleMsgs.push(msg.text());
      }
    });

    await runSnippetInChat(page, 'function broken( { return 1; }');

    await expect(page.getByText('Error', { exact: true })).toBeVisible();
    if (browserName === 'chromium') {
      await expect(page.locator('pre').filter({ hasText: /Error:.*SyntaxError/i })).toBeVisible();
    } else {
      await expect(
        page
          .locator('pre')
          .filter({ hasText: /Error: .*(SyntaxError|Script syntax or runtime error)/i })
      ).toBeVisible();
    }

    const cspHits = await page.evaluate(
      () => (window as unknown as { __cspHits: string[] }).__cspHits
    );
    expect(cspHits).toEqual([]);
    expect(cspConsoleMsgs).toEqual([]);
  });

  test('reports runtime error message and preserves prior logs', async ({ page }) => {
    await runSnippetInChat(page, "console.log('before boom');\nthrow new Error('boom');");

    await expect(page.getByText('Error', { exact: true })).toBeVisible();
    await expect(page.locator('pre')).toContainText('before boom');
    await expect(page.locator('pre')).toContainText('Error: boom');
  });

  test('terminates infinite loops after ~5000ms while keeping UI thread responsive', async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupGeminiMock(page, {
      sseChunks: ['```javascript\nwhile (true) {}\n```'],
    });
    await installTopWindowHooks(page, MOCK_API_KEY);

    await page.goto('/');
    await page.evaluate(() => {
      (window as unknown as { __hbCount: number }).__hbCount = 0;
      (window as unknown as { __hbTimer: number }).__hbTimer = window.setInterval(() => {
        (window as unknown as { __hbCount: number }).__hbCount += 1;
      }, 50);
    });

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Run infinite loop');
    await page.getByTitle('Send message').click();

    const runButton = page.getByRole('button', { name: 'Run' });
    await expect(runButton).toBeVisible();

    const startedAt = Date.now();
    await runButton.click();

    await expect(page.getByText('Error: Execution timed out after 5000ms.')).toBeVisible({
      timeout: 14_000,
    });
    const elapsedMs = Date.now() - startedAt;

    const hbCount = await page.evaluate(() => {
      window.clearInterval((window as unknown as { __hbTimer: number }).__hbTimer);
      return (window as unknown as { __hbCount: number }).__hbCount;
    });

    const cspHits = await page.evaluate(
      () => (window as unknown as { __cspHits: string[] }).__cspHits
    );

    expect(elapsedMs).toBeGreaterThanOrEqual(4500);
    expect(elapsedMs).toBeLessThan(14_000);
    expect(hbCount).toBeGreaterThanOrEqual(40);
    expect(cspHits).toEqual([]);
    expect(pageErrors).toEqual([]);
    console.log(
      `[js-runner][${testInfo.project.name}] infinite-loop elapsedMs=${elapsedMs} hbCount=${hbCount}`
    );
  });
});
