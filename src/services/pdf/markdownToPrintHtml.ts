export function renderSyntaxLogoSvg(prefix: string): string {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" width="36" height="36" style="display: block; flex-shrink: 0;">
  <defs>
    <linearGradient id="syntax-spark-grad-${prefix}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5" />
      <stop offset="40%" stop-color="#6366f1" />
      <stop offset="75%" stop-color="#06b6d4" />
      <stop offset="100%" stop-color="#38bdf8" />
    </linearGradient>
    <linearGradient id="inner-spark-${prefix}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="100%" stop-color="#e0e7ff" />
    </linearGradient>
  </defs>
  <path d="M50 6 C50 32 32 50 6 50 C32 50 50 68 50 94 C50 68 68 50 94 50 C68 50 50 32 50 6 Z" fill="url(#syntax-spark-grad-${prefix})" />
  <path d="M50 30 C50 42 42 50 30 50 C42 50 50 58 50 70 C50 58 58 50 70 50 C58 50 50 42 50 30 Z" fill="url(#inner-spark-${prefix})" opacity="0.9" />
</svg>
`;
}

export const USER_AVATAR_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13">
  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
  <circle cx="12" cy="7" r="4"/>
</svg>
`;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeRasterDataUrl(src: string): boolean {
  return /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/i.test(src.trim());
}

/**
 * Formats markdown content into escaped static HTML suitable for vector print output.
 * Extracts fenced code blocks before inline transforms so code syntax is preserved intact.
 */
export function formatMarkdownToHtml(content: string): string {
  if (!content) return '';

  const codeBlocks: string[] = [];
  let text = escapeHtml(content).replace(
    /```([a-zA-Z0-9_\-+.#]*)[ \t]*\r?\n([\s\S]*?)```/g,
    (_, lang, code) => {
      const safeLang = escapeHtml(lang || 'Code');
      const blockHtml = `<div style="background: #0f172a; color: #f8fafc; border-radius: 8px; padding: 12px 16px; margin: 12px 0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; direction: ltr; text-align: left; border: 1px solid #1e293b;"><div style="color: #94a3b8; font-size: 10px; text-transform: uppercase; margin-bottom: 6px; font-weight: bold; border-bottom: 1px solid #334155; padding-bottom: 4px;">${safeLang}</div>${code}</div>`;
      const index = codeBlocks.length;
      codeBlocks.push(blockHtml);
      return `\n@@SYNTAX_CODE_BLOCK_${index}@@\n`;
    }
  );

  // Protect inline code spans before link/bold/italic transforms so syntax inside code stays intact.
  const inlineTokens: string[] = [];
  const stashToken = (html: string): string => {
    const idx = inlineTokens.length;
    inlineTokens.push(html);
    return `@@SYNTAX_INLINE_${idx}@@`;
  };

  text = text.replace(/`([^`]+)`/g, (_, codeText) =>
    stashToken(
      `<code style="background: #f1f5f9; color: #4338ca; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 12px; border: 1px solid #e2e8f0;">${codeText}</code>`
    )
  );

  // Headings
  text = text.replace(
    /^### (.*$)/gim,
    '<h3 style="font-size: 14.5px; font-weight: 700; color: #0f172a; margin: 12px 0 6px 0; direction: auto;">$1</h3>'
  );
  text = text.replace(
    /^## (.*$)/gim,
    '<h2 style="font-size: 16px; font-weight: 700; color: #0f172a; margin: 14px 0 6px 0; direction: auto;">$1</h2>'
  );
  text = text.replace(
    /^# (.*$)/gim,
    '<h1 style="font-size: 18px; font-weight: 800; color: #0f172a; margin: 16px 0 8px 0; direction: auto;">$1</h1>'
  );

  // Replace external markdown image links with text references instead of loading remote assets.
  text = text.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, _alt, url) =>
    stashToken(
      `<span style="color: #64748b; font-style: italic;">[External image omitted: ${url}]</span>`
    )
  );

  // Safe HTTP(S) markdown links stashed before bold/italic so '*' inside URLs never breaks href.
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
    stashToken(`<a href="${url}" style="color: #4338ca; text-decoration: underline;">${label}</a>`)
  );

  // Bold and italic
  text = text.replace(
    /\*\*([^*]+)\*\*/g,
    '<strong style="color: #0f172a; font-weight: 700;">$1</strong>'
  );
  text = text.replace(/\*([^*\n]+)\*/g, '<em style="color: #334155;">$1</em>');

  // List items grouped by contiguous blocks (- or *) and numbered items
  text = text.replace(/^\s*[-*]\s+(.*$)/gim, '<li style="margin: 4px 0; direction: auto;">$1</li>');
  text = text.replace(
    /^\s*\d+\.\s+(.*$)/gim,
    '<li style="margin: 4px 0; direction: auto;">$1</li>'
  );
  text = text.replace(
    /((?:<li[^>]*>[^\n]*<\/li>\r?\n?)+)/g,
    '<ul style="margin: 6px 0 6px 18px; padding-left: 8px;">$1</ul>'
  );

  // Paragraph and line breaks
  text = text.replace(/\r?\n\r?\n/g, '<div style="height: 8px;"></div>');
  text = text.replace(/\r?\n/g, '<br/>');

  // Restore stashed inline tokens and fenced code blocks
  text = text.replace(/@@SYNTAX_INLINE_(\d+)@@/g, (_, idx) => inlineTokens[Number(idx)] || '');
  text = text.replace(/@@SYNTAX_CODE_BLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');

  return text;
}
