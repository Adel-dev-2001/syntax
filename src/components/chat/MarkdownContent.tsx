import React, { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { CodeBlock } from '../CodeBlock';

function isSafeDataImageUrl(rawUrl: string): boolean {
  const url = rawUrl.trim();
  return /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(url);
}

function parseExternalHttpUrl(rawUrl: string): URL | null {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function formatInlineStyles(line: string): React.ReactNode[] {
  // Matches **bold**, *italic*, `code`, or safe HTTP(S) markdown links [text](url)
  const regex = /(\*\*.*?\*\*|\*[^*\n]+\*|`.*?`|\[(?:[^\]]+)\]\((?:https?:\/\/[^\s)]+)\))/g;
  const parts = line.split(regex);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-zinc-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-zinc-800 dark:text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-[#24242a] border border-zinc-200 dark:border-white/10 font-mono text-indigo-700 dark:text-indigo-300 text-xs mx-0.5"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

interface MarkdownContentProps {
  content: string;
  isStreaming?: boolean;
  onImageClick?: (url: string) => void;
}

/**
 * Renders assistant markdown text, fenced/streaming code blocks, safe data-URI images,
 * and click-to-load remote HTTP(S) images.
 */
export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  isStreaming,
  onImageClick,
}) => {
  const [loadedExternalUrls, setLoadedExternalUrls] = useState<Record<string, boolean>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const renderMarkdownImage = (key: number, src: string, altText: string, caption: string) => {
    if (failedImages[src]) {
      return (
        <div
          key={key}
          className="my-3 px-3.5 py-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/5 text-xs text-zinc-500 dark:text-zinc-400 max-w-lg"
        >
          Unable to load image{altText ? `: ${altText}` : '.'}
        </div>
      );
    }

    return (
      <div
        key={key}
        className="my-3 rounded-2xl overflow-hidden border border-zinc-200/80 dark:border-white/10 max-w-lg shadow-sm"
      >
        <button
          type="button"
          onClick={() => onImageClick?.(src)}
          aria-label={altText ? `View image: ${altText}` : 'View image'}
          className="block w-full p-0 border-0 bg-transparent cursor-pointer hover:opacity-95 transition-opacity"
        >
          <img
            src={src}
            alt={altText}
            referrerPolicy="no-referrer"
            className="w-full h-auto max-h-[360px] object-cover block"
            onError={() => setFailedImages((prev) => ({ ...prev, [src]: true }))}
          />
        </button>
        {caption && (
          <div className="p-2 text-[11px] text-zinc-500 text-center bg-zinc-50 dark:bg-black/20">
            {caption}
          </div>
        )}
      </div>
    );
  };

  const renderInlineMarkdown = (text: string) => {
    const lines = text.split('\n');
    return lines.map((line, idx) => {
      // Markdown Images: ![alt](url) - data URIs render directly; remote HTTP(S) waits for click
      const imgMatch = line.trim().match(/^!\[(.*?)\]\((.*?)\)$/);
      if (imgMatch) {
        const alt = imgMatch[1];
        const rawSrc = imgMatch[2].trim();
        if (isSafeDataImageUrl(rawSrc)) {
          return renderMarkdownImage(idx, rawSrc, alt, alt);
        }

        const externalUrl = parseExternalHttpUrl(rawSrc);
        if (externalUrl) {
          if (loadedExternalUrls[rawSrc]) {
            return renderMarkdownImage(
              idx,
              rawSrc,
              alt || `External image from ${externalUrl.hostname}`,
              alt
            );
          }

          return (
            <div key={idx} className="my-3">
              <button
                type="button"
                onClick={() =>
                  setLoadedExternalUrls((prev) => ({
                    ...prev,
                    [rawSrc]: true,
                  }))
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100 dark:hover:bg-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <ImageIcon aria-hidden="true" className="w-3.5 h-3.5 text-indigo-500" />
                <span>Load external image from {externalUrl.hostname}</span>
              </button>
            </div>
          );
        }
      }

      if (line.startsWith('# ')) {
        return (
          <h1
            key={idx}
            dir="auto"
            className="text-xl font-bold text-zinc-900 dark:text-white mt-5 mb-2.5 tracking-tight"
          >
            {formatInlineStyles(line.replace('# ', ''))}
          </h1>
        );
      }
      if (line.startsWith('## ')) {
        return (
          <h2
            key={idx}
            dir="auto"
            className="text-lg font-bold text-zinc-900 dark:text-white mt-5 mb-2.5 tracking-tight"
          >
            {formatInlineStyles(line.replace('## ', ''))}
          </h2>
        );
      }
      if (line.startsWith('### ')) {
        return (
          <h3
            key={idx}
            dir="auto"
            className="text-base font-bold text-zinc-900 dark:text-white mt-4 mb-2 tracking-tight"
          >
            {formatInlineStyles(line.replace('### ', ''))}
          </h3>
        );
      }
      if (line.startsWith('#### ')) {
        return (
          <h4
            key={idx}
            dir="auto"
            className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mt-3 mb-1"
          >
            {formatInlineStyles(line.replace('#### ', ''))}
          </h4>
        );
      }
      if (line.startsWith('> ')) {
        return (
          <blockquote
            key={idx}
            dir="auto"
            className="my-3 border-s-2 border-indigo-500 bg-indigo-50/50 dark:bg-white/[0.02] ps-3.5 py-1.5 rounded-e-xl text-zinc-700 dark:text-zinc-300 italic text-[14.5px]"
          >
            {formatInlineStyles(line.replace('> ', ''))}
          </blockquote>
        );
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return (
          <div
            key={idx}
            dir="auto"
            className="flex items-start gap-2.5 my-1.5 ps-1.5 text-zinc-800 dark:text-zinc-200 text-[14.5px]"
          >
            <span className="text-indigo-600 dark:text-indigo-400 mt-2 text-[6px]">•</span>
            <span className="leading-relaxed flex-1">{formatInlineStyles(line.substring(2))}</span>
          </div>
        );
      }
      const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
      if (numMatch) {
        return (
          <div
            key={idx}
            dir="auto"
            className="flex items-start gap-2.5 my-1.5 ps-1.5 text-zinc-800 dark:text-zinc-200 text-[14.5px]"
          >
            <span className="text-indigo-600 dark:text-indigo-400 font-semibold text-xs mt-0.5 min-w-[18px]">
              {numMatch[1]}.
            </span>
            <span className="leading-relaxed flex-1">{formatInlineStyles(numMatch[2])}</span>
          </div>
        );
      }
      if (line.trim() === '---' || line.trim() === '***') {
        return <div key={idx} className="my-3" />;
      }
      return (
        <p
          key={idx}
          dir="auto"
          className={line.trim() === '' ? 'h-2.5' : 'my-1.5 text-[15px] leading-[1.75]'}
        >
          {formatInlineStyles(line)}
        </p>
      );
    });
  };

  const renderTextBlock = (key: string, textChunk: string) => (
    <div key={key} className="whitespace-pre-wrap leading-7 text-zinc-800 dark:text-zinc-200">
      {renderInlineMarkdown(textChunk)}
    </div>
  );

  const codeBlockRegex = /```([a-zA-Z0-9_\-+.#]*)[ \t]*\r?\n([\s\S]*?)```/g;
  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    const matchIndex = match.index;
    if (matchIndex > lastIndex) {
      elements.push(renderTextBlock(`text-${lastIndex}`, content.substring(lastIndex, matchIndex)));
    }

    elements.push(
      <CodeBlock key={`code-${matchIndex}`} language={match[1] || 'plaintext'} code={match[2]} />
    );

    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < content.length) {
    const remainingText = content.substring(lastIndex);
    const openBlockMatch = remainingText.match(
      /^([\s\S]*?)```([a-zA-Z0-9_\-+.#]*)[ \t]*\r?\n([\s\S]*)$/
    );
    if (openBlockMatch) {
      if (openBlockMatch[1]) {
        elements.push(renderTextBlock(`text-${lastIndex}`, openBlockMatch[1]));
      }
      elements.push(
        <CodeBlock
          key={`code-stream-${lastIndex}`}
          language={openBlockMatch[2] || 'plaintext'}
          code={openBlockMatch[3]}
          isStreaming={isStreaming}
        />
      );
    } else {
      elements.push(renderTextBlock(`text-${lastIndex}`, remainingText));
    }
  }

  return elements.length > 0 ? (
    <>{elements}</>
  ) : (
    <p className="whitespace-pre-wrap leading-7">{content}</p>
  );
};
