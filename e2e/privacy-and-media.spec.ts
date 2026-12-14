import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { setupGeminiMock } from './helpers/geminiMock';

const MOCK_API_KEY = 'AIzaMockPrivacyMediaKey99';

// Minimal valid 1x1 transparent PNG
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

test.describe('Privacy, storage, RTL, image-only persistence, and exports (R4, R6, R7 #8, #11-#16)', () => {
  test('blocks remote HTTPS markdown images until Load external image is clicked', async ({
    page,
  }) => {
    let remoteImageHits = 0;
    await page.route('https://example.com/**', async (route) => {
      remoteImageHits += 1;
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: TINY_PNG_BYTES,
      });
    });

    await setupGeminiMock(page, {
      sseChunks: ['![diagram](https://example.com/a.png)'],
    });
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Show diagram');
    await page.getByTitle('Send message').click();

    const loadButton = page.getByRole('button', {
      name: /Load external image from example\.com/i,
    });
    await expect(loadButton).toBeVisible();
    expect(remoteImageHits).toBe(0);

    await loadButton.click();
    await expect(page.locator('img[src="https://example.com/a.png"]')).toBeVisible();
    expect(remoteImageHits).toBe(1);
  });

  test('isolates syntax_ keys during Clear history without touching foreign keys', async ({
    page,
  }) => {
    await setupGeminiMock(page);
    await page.goto('/');

    await page.evaluate((key) => {
      window.sessionStorage.setItem('syntax_api_key_v1', key);
      window.localStorage.setItem('foreign_key', 'stay_safe_value');
    }, MOCK_API_KEY);
    await page.reload();

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('First message');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('Hello from mocked Gemini.')).toBeVisible();

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Data controls/i }).click();
    await page.getByRole('button', { name: /^Clear history$/i }).click();
    await page.getByRole('button', { name: 'Clear history' }).last().click();

    await expect(page.getByText('Where should we begin?')).toBeVisible();
    const afterClear = await page.evaluate(() => ({
      sessions: window.localStorage.getItem('syntax_ai_sessions_v1'),
      sessionKey: window.sessionStorage.getItem('syntax_api_key_v1'),
      foreign: window.localStorage.getItem('foreign_key'),
    }));
    expect(afterClear.sessions).toBeNull();
    expect(afterClear.sessionKey).toBe(MOCK_API_KEY);
    expect(afterClear.foreign).toBe('stay_safe_value');
  });

  test('isolates syntax_ keys during Factory reset without touching foreign keys', async ({
    page,
  }) => {
    await setupGeminiMock(page);
    await page.goto('/');

    await page.evaluate((key) => {
      window.sessionStorage.setItem('syntax_api_key_v1', key);
      window.localStorage.setItem('foreign_key', 'stay_safe_value');
    }, MOCK_API_KEY);
    await page.reload();

    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Message before factory reset');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('Hello from mocked Gemini.')).toBeVisible();

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Data controls/i }).click();
    await page.getByRole('button', { name: /^Reset data$/i }).click();
    await page.getByRole('button', { name: 'Reset Syntax data' }).click();

    await expect(page.getByText('Where should we begin?')).toBeVisible();
    const afterReset = await page.evaluate(() => ({
      foreign: window.localStorage.getItem('foreign_key'),
      sessionKey: window.sessionStorage.getItem('syntax_api_key_v1'),
      settings: window.localStorage.getItem('syntax_ai_settings_v1'),
    }));
    expect(afterReset.foreign).toBe('stay_safe_value');
    expect(afterReset.sessionKey).toBeNull();
    expect(afterReset.settings).toBeNull();
  });

  test('keeps API key in sessionStorage by default and moves to localStorage only when Remember key is enabled', async ({
    page,
  }) => {
    await setupGeminiMock(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Settings' }).click();
    const rememberBox = page.getByRole('checkbox', { name: /Remember key on this device/i });
    await expect(rememberBox).not.toBeChecked();

    await page.getByPlaceholder('AIzaSy...').fill(MOCK_API_KEY);
    await page.getByRole('button', { name: /Save changes/i }).click();

    const storageDefault = await page.evaluate(() => ({
      sessionKey: window.sessionStorage.getItem('syntax_api_key_v1'),
      localKey: window.localStorage.getItem('syntax_api_key_v1'),
      settingsJson: window.localStorage.getItem('syntax_ai_settings_v1') || '',
    }));
    expect(storageDefault.sessionKey).toBe(MOCK_API_KEY);
    expect(storageDefault.localKey).toBeNull();
    expect(storageDefault.settingsJson).not.toContain(MOCK_API_KEY);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: /Remember key on this device/i }).check();
    await page.getByRole('button', { name: /Save changes/i }).click();

    const storageRemembered = await page.evaluate(() => ({
      sessionKey: window.sessionStorage.getItem('syntax_api_key_v1'),
      localKey: window.localStorage.getItem('syntax_api_key_v1'),
      settingsJson: window.localStorage.getItem('syntax_ai_settings_v1') || '',
    }));
    expect(storageRemembered.sessionKey).toBeNull();
    expect(storageRemembered.localKey).toBe(MOCK_API_KEY);
    expect(storageRemembered.settingsJson).not.toContain(MOCK_API_KEY);
  });

  test('sets dir="auto" and matches :dir(rtl) for Arabic prompts', async ({ page }) => {
    await setupGeminiMock(page);
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('مرحبا بالعالم');
    await page.getByTitle('Send message').click();

    const arabicParagraph = page.locator('p[dir="auto"]', { hasText: 'مرحبا بالعالم' });
    await expect(arabicParagraph).toBeVisible();
    const isRtl = await arabicParagraph.evaluate((el) => el.matches(':dir(rtl)'));
    expect(isRtl).toBe(true);
  });

  test('persists image-only messages without text across page reload (R4)', async ({ page }) => {
    await setupGeminiMock(page, { sseChunks: ['Image received clearly.'] });
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
    }, MOCK_API_KEY);

    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BYTES,
    });
    await page.getByTitle('Send message').click();

    await expect(page.getByText('Image received clearly.')).toBeVisible();
    await expect(page.locator('img[alt="Attachment"]')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Image received clearly.')).toBeVisible();
    await expect(page.locator('img[alt="Attachment"]')).toBeVisible();
  });

  test('downloads Markdown export with readable Arabic filename and zero API key leaks', async ({
    page,
  }) => {
    await setupGeminiMock(page, { sseChunks: ['إجابة بالعربية'] });
    // Force PDF print iframe failure cleanly in top page so Export triggers Markdown fallback download
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
      const origCreate = document.createElement.bind(document);
      document.createElement = function (tagName: string, options?: ElementCreationOptions) {
        const el = origCreate(tagName, options);
        if (tagName.toLowerCase() === 'iframe') {
          Object.defineProperty(el, 'contentWindow', {
            get() {
              return null;
            },
          });
        }
        return el;
      } as typeof document.createElement;
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('بحث ثنائي في C++');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('إجابة بالعربية')).toBeVisible();

    await page.getByTitle('Options').first().click({ force: true });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export' }).click();
    const download = await downloadPromise;

    const suggestedName = download.suggestedFilename();
    expect(suggestedName).toContain('بحث_ثنائي_في_C++');
    expect(suggestedName.endsWith('.md')).toBe(true);

    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    if (filePath) {
      const content = await readFile(filePath, 'utf8');
      expect(content).toContain('إجابة بالعربية');
      expect(content).not.toContain('AIza');
      expect(content).not.toContain(MOCK_API_KEY);
    }
  });

  test('generates sanitized print PDF HTML with no API keys, no @import, and no remote img tags', async ({
    page,
  }) => {
    await setupGeminiMock(page, {
      sseChunks: ['See chart:\n\n![remote](https://example.com/chart.png)'],
    });
    await page.addInitScript((key) => {
      if (window.top !== window) return;
      window.sessionStorage.setItem('syntax_api_key_v1', key);
      (window as unknown as { __capturedPrintHtml: string }).__capturedPrintHtml = '';
      (window as unknown as { __printCalled: boolean }).__printCalled = false;

      window.addEventListener('DOMContentLoaded', () => {
        const origAppend = document.body.appendChild.bind(document.body);
        document.body.appendChild = function <T extends Node>(node: T): T {
          const appended = origAppend(node);
          if (
            node instanceof HTMLIFrameElement &&
            node.style.visibility === 'hidden' &&
            node.contentWindow
          ) {
            const cw = node.contentWindow as Window & {
              Document: { prototype: { write: (...args: string[]) => void } };
            };
            const stubIframePrint = () => {
              try {
                Object.defineProperty(cw, 'print', {
                  configurable: true,
                  writable: true,
                  value: () => {
                    (window as unknown as { __printCalled: boolean }).__printCalled = true;
                  },
                });
              } catch {
                cw.print = () => {
                  (window as unknown as { __printCalled: boolean }).__printCalled = true;
                };
              }
            };
            stubIframePrint();
            const origProtoWrite = cw.Document.prototype.write;
            cw.Document.prototype.write = function (...args: string[]) {
              const markup = args.join('');
              if (markup.includes('Conversation Export')) {
                (window as unknown as { __capturedPrintHtml: string }).__capturedPrintHtml = markup;
                stubIframePrint();
              }
              return origProtoWrite.apply(this, args);
            };
          }
          return appended;
        };
      });
    }, MOCK_API_KEY);

    await page.goto('/');
    await page
      .getByPlaceholder('Message Syntax, ask a question, or analyze code...')
      .fill('Export print test');
    await page.getByTitle('Send message').click();
    await expect(
      page.getByRole('button', { name: /Load external image from example\.com/i })
    ).toBeVisible();

    await page.getByTitle('Options').first().click({ force: true });
    await page.getByRole('button', { name: 'Export' }).click();

    await expect(page.getByText(/Exporting PDF|PDF exported/i).first()).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __printCalled: boolean }).__printCalled)
      )
      .toBe(true);

    const html = await page.evaluate(
      () => (window as unknown as { __capturedPrintHtml: string }).__capturedPrintHtml
    );
    expect(html.length).toBeGreaterThan(200);
    expect(html).not.toContain('AIza');
    expect(html).not.toContain(MOCK_API_KEY);
    expect(html).not.toContain('@import');
    expect(html).not.toMatch(/<img[^>]+src=["']https?:/i);
    expect(html).toContain('[External image omitted: https://example.com/chart.png]');
  });
});
