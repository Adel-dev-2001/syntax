import { test, expect, Page } from '@playwright/test';
import { setupGeminiMock } from './helpers/geminiMock';

const MOCK_API_KEY = 'AIzaMockPlaywrightCspKey';

async function installTopSessionKey(page: Page, key: string) {
  await page.addInitScript((k) => {
    if (window.top !== window) return;
    window.sessionStorage.setItem('syntax_api_key_v1', k);
  }, key);
}

test.describe('CSP allowlist and interactive HTML preview sandboxing (R2 & R7 #1, #10)', () => {
  test('boots cleanly with zero console errors, zero page errors, and zero CSP violations', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const cspMessages: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      if (
        /Content Security Policy|Content-Security-Policy|securitypolicyviolation/i.test(msg.text())
      ) {
        cspMessages.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      if (window.top !== window) return;
      (window as unknown as { __cspHits: string[] }).__cspHits = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __cspHits: string[] }).__cspHits.push(
          `${e.violatedDirective}:${e.blockedURI}`
        );
      });
    });

    await page.goto('/');
    await expect(page.getByText('Where should we begin?')).toBeVisible();

    const cspHits = await page.evaluate(
      () => (window as unknown as { __cspHits: string[] }).__cspHits
    );
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(cspMessages).toEqual([]);
    expect(cspHits).toEqual([]);
  });

  test('executes inline script inside interactive HTML preview iframe under CSP', async ({
    page,
  }) => {
    const htmlCode = [
      '<!doctype html><html><body>',
      '<div id="status">before-inline</div>',
      '<script>document.getElementById("status").textContent = "after-inline-ok";</script>',
      '</body></html>',
    ].join('\n');

    await setupGeminiMock(page, { sseChunks: ['```html\n' + htmlCode + '\n```'] });
    await installTopSessionKey(page, MOCK_API_KEY);
    await page.goto('/');

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Preview inline script');
    await page.getByTitle('Send message').click();

    await page.getByRole('button', { name: 'Live App' }).click();

    const previewFrame = page.frameLocator('iframe[title="Interactive App Sandbox"]');
    await expect(previewFrame.locator('#status')).toHaveText('after-inline-ok');
  });

  test('blocks disallowed external script domain https://example.com/x.js via CSP allowlist', async ({
    page,
  }) => {
    let exampleNetworkHits = 0;
    await page.route('https://example.com/**', async (route) => {
      exampleNetworkHits += 1;
      await route.abort();
    });

    const cspConsoleNotices: string[] = [];
    page.on('console', (msg) => {
      if (
        /Content Security Policy|Content-Security-Policy|Refused to load|example\.com/i.test(
          msg.text()
        )
      ) {
        cspConsoleNotices.push(msg.text());
      }
    });

    const htmlCode = [
      '<!doctype html><html><body>',
      '<div id="probe">csp-blocked-check</div>',
      '<script src="https://example.com/x.js"></script>',
      '</body></html>',
    ].join('\n');

    await setupGeminiMock(page, { sseChunks: ['```html\n' + htmlCode + '\n```'] });
    await installTopSessionKey(page, MOCK_API_KEY);
    await page.goto('/');

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Test disallowed CDN');
    await page.getByTitle('Send message').click();

    await page.getByRole('button', { name: 'Live App' }).click();

    const previewFrame = page.frameLocator('iframe[title="Interactive App Sandbox"]');
    await expect(previewFrame.locator('#probe')).toHaveText('csp-blocked-check');
    await expect.poll(() => cspConsoleNotices.length, { timeout: 6000 }).toBeGreaterThan(0);
    expect(exampleNetworkHits).toBe(0);
  });

  test('loads allowlisted https://cdnjs.cloudflare.com library inside preview iframe', async ({
    page,
  }) => {
    let cdnNetworkHits = 0;
    await page.route('https://cdnjs.cloudflare.com/**', async (route) => {
      cdnNetworkHits += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window._ = { camelCase: function () { return "syntaxCdnAllowed"; } };',
      });
    });

    const htmlCode = [
      '<!doctype html><html><body>',
      '<div id="lib-out">pending</div>',
      '<script src="https://cdnjs.cloudflare.com/ajax/libs/lodash.js/4.17.21/lodash.min.js"></script>',
      '<script>',
      'if (window._ && typeof window._.camelCase === "function") {',
      '  document.getElementById("lib-out").textContent = window._.camelCase("syntax cdn allowed");',
      '}',
      '</script>',
      '</body></html>',
    ].join('\n');

    await setupGeminiMock(page, { sseChunks: ['```html\n' + htmlCode + '\n```'] });
    await installTopSessionKey(page, MOCK_API_KEY);
    await page.goto('/');

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Test allowlisted CDN');
    await page.getByTitle('Send message').click();

    await page.getByRole('button', { name: 'Live App' }).click();

    const previewFrame = page.frameLocator('iframe[title="Interactive App Sandbox"]');
    await expect(previewFrame.locator('#lib-out')).toHaveText('syntaxCdnAllowed', {
      timeout: 12_000,
    });
    expect(cdnNetworkHits).toBe(1);
  });
});
