import React, { useState } from 'react';
import { ChatMessage as ChatMessageType } from '../types/chat';
import { logger } from '../services/logger';
import { Copy, Check, Sparkles } from 'lucide-react';
import { MarkdownContent } from './chat/MarkdownContent';
import { UserMessageBubble } from './chat/UserMessageBubble';
import { ErrorMessageBubble } from './chat/ErrorMessageBubble';

interface ChatMessageProps {
  message: ChatMessageType;
  onImageClick?: (url: string) => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
  onRetry?: () => void;
}

/**
 * Renders either a user message bubble or a formatted assistant reply card.
 */
export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onImageClick,
  onEditMessage,
  onRetry,
}) => {
  const [copiedRole, setCopiedRole] = useState<'assistant' | 'user' | null>(null);

  const handleCopyContent = async (target: 'assistant' | 'user') => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedRole(target);
      setTimeout(() => setCopiedRole((prev) => (prev === target ? null : prev)), 2000);
    } catch (err: unknown) {
      logger.error('Failed to copy message content:', err instanceof Error ? err.message : err);
    }
  };

  if (message.role === 'user') {
    return (
      <UserMessageBubble
        message={message}
        copied={copiedRole === 'user'}
        onCopy={() => handleCopyContent('user')}
        onImageClick={onImageClick}
        onEditMessage={onEditMessage}
      />
    );
  }

  return (
    <div className="py-4 px-4 w-full">
      <div className="max-w-3xl mx-auto w-full">
        {/* Subtle Assistant Brand Header */}
        <div className="flex items-center gap-2 mb-2.5 select-none">
          <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-[1.5px] shadow-sm shadow-indigo-500/20 flex items-center justify-center">
            <div className="w-full h-full rounded-full bg-white dark:bg-[#12131b] flex items-center justify-center">
              <Sparkles className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
            </div>
          </div>
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-200 tracking-tight">
            Syntax
          </span>
          {message.model === 'Local onboarding' && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-white/10 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10">
              Local onboarding (No model was called)
            </span>
          )}
        </div>

        {/* Content Box - Spans 100% width, perfectly parallel with command bar */}
        {message.error ? (
          <ErrorMessageBubble content={message.content} onRetry={onRetry} />
        ) : (
          <div className="w-full text-zinc-800 dark:text-zinc-200" dir="auto">
            <MarkdownContent
              content={message.content}
              isStreaming={message.isStreaming}
              onImageClick={onImageClick}
            />
            {message.interruptedReason && (
              <p className="mt-2.5 text-xs text-amber-600 dark:text-amber-400 italic">
                Stream interrupted: {message.interruptedReason}
              </p>
            )}
          </div>
        )}

        {/* Subtle Bottom Actions */}
        {!message.isStreaming && (
          <div className="flex items-center gap-2 mt-3 pt-1 text-zinc-400 dark:text-zinc-500 animate-fade-in">
            <button
              onClick={() => handleCopyContent('assistant')}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              title="Copy"
            >
              {copiedRole === 'assistant' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
