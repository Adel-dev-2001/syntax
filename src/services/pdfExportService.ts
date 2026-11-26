import { ChatSession } from '../types/chat';
import { resolveSessionModelDisplay } from './sessionModel';
import {
  USER_AVATAR_SVG,
  escapeHtml,
  formatMarkdownToHtml,
  isSafeRasterDataUrl,
  renderSyntaxLogoSvg,
} from './pdf/markdownToPrintHtml';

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

  const exportMessages = session.messages.filter((msg) => !msg.error);
  const safeModelName = escapeHtml(resolveSessionModelDisplay(session));

  const messagesHtml = exportMessages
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
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
  <title>Syntax_${escapeHtml(safeFileTitle)}</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background: #ffffff;
      color: #1e293b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, "Noto Sans Arabic", sans-serif;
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
      <span><strong>Messages:</strong> ${exportMessages.length}</span>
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
