import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CodeBlock } from '../CodeBlock';
import { PREVIEW_SECURITY_NOTICE, SANDBOX_MESSAGE_TYPES } from './constants';
import { buildJsWorkerRunnerHtml, getExecutableHtml } from './sandboxHtml';

describe('CodeBlock hardening, worker timeout isolation, and postMessage checks', () => {
  it('uses structured message objects and checks window.parent in preview scripts', () => {
    const html = getExecutableHtml('<div>Hello</div>');
    expect(html).toContain(SANDBOX_MESSAGE_TYPES.PAUSE);
    expect(html).toContain(SANDBOX_MESSAGE_TYPES.RESUME);
    expect(html).toContain(SANDBOX_MESSAGE_TYPES.EXIT_FULLSCREEN);
    expect(html).toContain('e.source !== window.parent');
  });

  it('executes JavaScript inside a terminable Blob Web Worker inside the sandbox iframe without eval', () => {
    const runnerHtml = buildJsWorkerRunnerHtml();
    expect(runnerHtml).toContain('new Worker(blobUrl)');
    expect(runnerHtml).toContain('worker.terminate()');
    expect(runnerHtml).toContain('Execution timed out after 5000ms.');
    expect(runnerHtml).not.toContain('new AsyncFn');
    expect(runnerHtml).not.toContain('AsyncFunction');
    expect(runnerHtml).not.toContain('new Function(');
    expect(runnerHtml).not.toContain('eval(');
  });

  it('shows the preview network disclosure notice and ignores untrusted EXIT_FULLSCREEN messages', () => {
    render(<CodeBlock language="html" code="<div>Preview App</div>" />);

    fireEvent.click(screen.getByRole('button', { name: /Live App/i }));
    expect(screen.getByText(PREVIEW_SECURITY_NOTICE)).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Fullscreen'));
    expect(screen.getByText(/Exit fullscreen/i)).toBeInTheDocument();

    // Dispatching EXIT_FULLSCREEN from an unknown source must NOT close fullscreen
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SANDBOX_MESSAGE_TYPES.EXIT_FULLSCREEN },
        source: window,
      })
    );
    expect(screen.getByText(/Exit fullscreen/i)).toBeInTheDocument();
    // Only one live preview iframe is mounted while fullscreen is active
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('injects pause interceptor into <head> without matching <header> and allows typing in preview inputs', () => {
    const doc =
      '<!DOCTYPE html><html><body><header>Title</header><input type="text"/></body></html>';
    const html = getExecutableHtml(doc);
    expect(html).toContain('<html><head>');
    expect(html).toContain('<header>Title</header>');
    expect(html).toContain("target.tagName === 'INPUT'");
  });
});
