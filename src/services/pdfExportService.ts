import { ChatSession } from '../types/chat';

function renderSyntaxLogoSvg(prefix: string): string {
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

const USER_AVATAR_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#334155" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13">
  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
  <circle cx="12" cy="7" r="4"/>
</svg>
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeRasterDataUrl(src: string): boolean {
  return /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/i.test(src.trim());
}

/**
 * Formats markdown content into escaped static HTML suitable for vector print output.
 * Extracts fenced code blocks before inline transforms so code syntax is preserved intact.
 */
function formatMarkdownToHtml(content: string): string {
  if (!content) return '';

  const codeBlocks: string[] = [];
  let text = escapeHtml(content).replace(/```([a-zA-Z0-9_\-+.#]*)[ \t]*\r?\n([\s\S]*?)```/g, (_, lang, code) => {
    const safeLang = escapeHtml(lang || 'Code');
    const blockHtml = `<div style="background: #0f172a; color: #f8fafc; border-radius: 8px; padding: 12px 16px; margin: 12px 0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; direction: ltr; text-align: left; border: 1px solid #1e293b;"><div style="color: #94a3b8; font-size: 10px; text-transform: uppercase; margin-bottom: 6px; font-weight: bold; border-bottom: 1px solid #334155; padding-bottom: 4px;">${safeLang}</div>${code}</div>`;
    const index = codeBlocks.length;
    codeBlocks.push(blockHtml);
    return `\n@@SYNTAX_CODE_BLOCK_${index}@@\n`;
  });

  // Inline code
  text = text.replace(
    /`([^`]+)`/g,
    '<code style="background: #f1f5f9; color: #4338ca; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 12px; border: 1px solid #e2e8f0;">$1</code>'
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

  // Safe HTTP(S) markdown links
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" style="color: #4338ca; text-decoration: underline;">$1</a>'
  );

  // Bold and italic
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong style="color: #0f172a; font-weight: 700;">$1</strong>');
  text = text.replace(/\*([^*\n]+)\*/g, '<em style="color: #334155;">$1</em>');

  // List items grouped by contiguous blocks (- or *) and numbered items
  text = text.replace(/^\s*[-*]\s+(.*$)/gim, '<li style="margin: 4px 0; direction: auto;">$1</li>');
  text = text.replace(/^\s*\d+\.\s+(.*$)/gim, '<li style="margin: 4px 0; direction: auto;">$1</li>');
  text = text.replace(
    /((?:<li[^>]*>[^\n]*<\/li>\r?\n?)+)/g,
    '<ul style="margin: 6px 0 6px 18px; padding-left: 8px;">$1</ul>'
  );

  // Paragraph and line breaks
  text = text.replace(/\r?\n\r?\n/g, '<div style="height: 8px;"></div>');
  text = text.replace(/\r?\n/g, '<br/>');

  // Restore extracted code blocks
  text = text.replace(/@@SYNTAX_CODE_BLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');

  return text;
}

/**
 * Generates a selectable multi-language vector PDF report using the browser's print pipeline.
 */
export async function exportConversationToPdf(session: ChatSession): Promise<void> {
  if (!session || !session.messages || session.messages.length === 0) {
    throw new Error('Conversation has no messages to export.');
  }

  const rawTitle = session.title || 'Syntax Conversation';
  const safeTitleHtml = escapeHtml(rawTitle);
  const safeFileTitle =
    rawTitle
      .replace(/[^a-zA-Z0-9_\u0600-\u06FF\s-]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'Syntax_Conversation';

  const dateStr = escapeHtml(
    new Date(session.createdAt || Date.now()).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );

  const safeModelName = escapeHtml(session.model || 'Gemini 2.5 Flash');

  const messagesHtml = session.messages
    .map((msg, msgIndex) => {
      const isUser = msg.role === 'user';
      const senderTitle = isUser ? 'You' : 'Syntax';
      const time = escapeHtml(
        new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
      const formattedBody = formatMarkdownToHtml(msg.content);

      const validImages = (msg.images || []).filter(isSafeRasterDataUrl);
      const imagesHtml =
        validImages.length > 0
          ? `<div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px;">
              ${validImages
                .map(
                  (img) =>
                    `<img src="${escapeHtml(img)}" alt="Attachment" style="max-height: 200px; max-width: 100%; border-radius: 8px; border: 1px solid #e2e8f0; object-fit: contain;" />`
                )
                .join('')}
             </div>`
          : '';

      return `
        <div class="message-card" style="margin-bottom: 18px; page-break-inside: avoid; break-inside: avoid;">
          <div style="background: ${isUser ? '#f8fafc' : '#ffffff'}; border: 1px solid ${isUser ? '#e2e8f0' : '#e0e7ff'}; border-radius: 12px; padding: 16px 18px; box-shadow: ${isUser ? 'none' : '0 2px 6px rgba(99, 102, 241, 0.04)'};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid ${isUser ? '#edf2f7' : '#f1f5f9'};">
              <div style="display: flex; align-items: center; gap: 8px;">
                ${
                  isUser
                    ? `<div style="width: 22px; height: 22px; border-radius: 6px; background: #e2e8f0; display: flex; align-items: center; justify-content: center;">${USER_AVATAR_SVG}</div>`
                    : `<div style="width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;">${renderSyntaxLogoSvg(`msg-${msgIndex}`)}</div>`
                }
                <span style="font-weight: 700; font-size: 12.5px; color: ${isUser ? '#1e293b' : '#4338ca'};">
                  ${senderTitle}
                </span>
              </div>
              <span style="font-size: 10px; color: #94a3b8; font-weight: 500;">${time}</span>
            </div>

            ${imagesHtml}

            <div style="font-size: 13px; line-height: 1.7; color: #1e293b; direction: auto; text-align: start; unicode-bidi: plaintext; user-select: text !important;">
              ${formattedBody}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const fullPrintHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Syntax_${escapeHtml(safeFileTitle)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Inter:wght@400;500;600;700;800&display=swap');

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background: #ffffff;
      color: #1e293b;
      font-family: 'Cairo', 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 24px 32px;
      margin: 0 auto;
      max-width: 820px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      user-select: text !important;
    }

    @page {
      size: A4;
      margin: 14mm 12mm;
    }

    .header-container {
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 22px;
    }

    .brand-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    .brand-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-title {
      font-size: 19px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.3px;
    }

    .brand-sub {
      font-size: 11px;
      color: #64748b;
      font-weight: 500;
    }

    .meta-badge {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 6px 12px;
      text-align: right;
    }

    .doc-title {
      font-size: 19px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 10px;
      margin-bottom: 4px;
      direction: auto;
      text-align: start;
    }

    .meta-details {
      display: flex;
      gap: 12px;
      font-size: 11px;
      color: #64748b;
      margin-top: 4px;
    }

    .footer-bar {
      border-top: 1.5px solid #e2e8f0;
      padding-top: 14px;
      margin-top: 26px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      color: #94a3b8;
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="header-container">
    <div class="brand-row">
      <div class="brand-left">
        ${renderSyntaxLogoSvg('header')}
        <div>
          <div class="brand-title">Syntax</div>
          <div class="brand-sub">Conversational AI Workspace • Created by Adel Mohamed</div>
        </div>
      </div>
      <div class="meta-badge">
        <div style="font-size: 9.5px; font-weight: 700; color: #6366f1; text-transform: uppercase;">Conversation Export</div>
        <div style="font-size: 10.5px; color: #475569; font-weight: 600;">${dateStr}</div>
      </div>
    </div>

    <div class="doc-title">${safeTitleHtml}</div>
    <div class="meta-details">
      <span><strong>Model:</strong> ${safeModelName}</span>
      <span>•</span>
      <span><strong>Messages:</strong> ${session.messages.length}</span>
      <span>•</span>
      <span>Vector Text &amp; Multi-Language Support</span>
    </div>
  </div>

  <div class="messages-container">
    ${messagesHtml}
  </div>

  <div class="footer-bar">
    <span>Generated by <strong>Syntax</strong> • Developed by <strong>Adel Mohamed</strong></span>
    <span>Selectable &amp; Searchable PDF Document</span>
  </div>
</body>
</html>`;

  const printIframe = document.createElement('iframe');
  printIframe.style.position = 'fixed';
  printIframe.style.right = '0';
  printIframe.style.bottom = '0';
  printIframe.style.width = '0';
  printIframe.style.height = '0';
  printIframe.style.border = '0';
  printIframe.style.visibility = 'hidden';

  document.body.appendChild(printIframe);

  try {
    const iframeDoc = printIframe.contentWindow?.document;
    if (!iframeDoc) throw new Error('Could not access print frame.');

    iframeDoc.open();
    iframeDoc.write(fullPrintHtml);
    iframeDoc.close();

    // Allow fonts and SVG vectors to finish layout before opening the print dialog
    await new Promise((res) => setTimeout(res, 400));

    printIframe.contentWindow?.focus();
    printIframe.contentWindow?.print();

    setTimeout(() => {
      if (document.body.contains(printIframe)) {
        document.body.removeChild(printIframe);
      }
    }, 2000);
  } catch (err) {
    if (document.body.contains(printIframe)) {
      document.body.removeChild(printIframe);
    }
    throw err;
  }
}
