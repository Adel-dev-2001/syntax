import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import { ChatMessage as ChatMessageType } from '../../types/chat';
import { MessageImageSlider } from './MessageImageSlider';

const EDIT_TEXTAREA_MIN_HEIGHT_PX = 44;
const EDIT_TEXTAREA_MAX_HEIGHT_PX = 320;

interface UserMessageBubbleProps {
  message: ChatMessageType;
  copied: boolean;
  onCopy: () => void;
  onImageClick?: (url: string) => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
}

/**
 * Renders a user chat bubble with attachment thumbnails, inline copy, and in-place editing.
 */
export const UserMessageBubble: React.FC<UserMessageBubbleProps> = ({
  message,
  copied,
  onCopy,
  onImageClick,
  onEditMessage,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isEditing) return;
    const resizeEditTextarea = () => {
      const el = editTextareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const nextHeight = Math.min(
        Math.max(el.scrollHeight, EDIT_TEXTAREA_MIN_HEIGHT_PX),
        EDIT_TEXTAREA_MAX_HEIGHT_PX
      );
      el.style.height = `${nextHeight}px`;
    };

    resizeEditTextarea();
    window.addEventListener('resize', resizeEditTextarea);
    return () => window.removeEventListener('resize', resizeEditTextarea);
  }, [isEditing, editText]);

  useEffect(() => {
    if (!isEditing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, [isEditing]);

  const handleSaveEdit = () => {
    const trimmed = editText.trim();
    if (!trimmed) return;
    if (onEditMessage) {
      onEditMessage(message.id, trimmed);
    }
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="py-2.5 px-4 w-full animate-fade-in">
        <div className="max-w-3xl mx-auto w-full flex justify-end">
          <div className="w-full max-w-[92%] sm:max-w-[86%] md:max-w-[82%] min-w-0 rounded-2xl bg-[#f4f5f8] dark:bg-[#23242e] border border-indigo-500/25 dark:border-indigo-400/20 shadow-xl shadow-black/10 dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)] p-3.5 sm:p-4 transition-all duration-150">
            <textarea
              ref={editTextareaRef}
              aria-label="Edit message"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSaveEdit();
                } else if (e.key === 'Escape') {
                  setIsEditing(false);
                  setEditText(message.content);
                }
              }}
              className="w-full bg-transparent text-[14.5px] text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none resize-none leading-[1.65] selection:bg-indigo-500/25 px-1.5 py-1 max-h-[320px] overflow-y-auto break-words [overflow-wrap:anywhere] block"
              rows={1}
              autoFocus
              dir="auto"
            />
            <div className="flex items-center justify-between gap-2 mt-2.5 pt-2">
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                Shift+Enter for new line
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditText(message.content);
                  }}
                  className="px-3.5 py-1.5 rounded-full text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/50 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={!editText.trim()}
                  className="px-4 py-1.5 rounded-full text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-600/30 dark:shadow-indigo-500/25 transition-all duration-150 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-2.5 px-4 w-full">
      <div className="max-w-3xl mx-auto w-full flex flex-col items-end group">
        <div className="w-fit max-w-[85%] sm:max-w-[78%] md:max-w-[72%] min-w-0 rounded-2xl sm:rounded-[22px] bg-[#f0f2f5] dark:bg-[#282932] px-4 py-2.5 sm:px-5 sm:py-3 text-[14.5px] sm:text-[15px] text-zinc-900 dark:text-[#f3f4f6] shadow-sm shadow-indigo-500/[0.04] dark:shadow-[0_2px_14px_rgba(0,0,0,0.25),0_0_15px_rgba(99,102,241,0.04)] leading-relaxed transition-all duration-150 selection:bg-indigo-500/25">
          {message.images && message.images.length > 0 && (
            <MessageImageSlider
              images={message.images}
              hasTextBelow={Boolean(message.content)}
              onImageClick={onImageClick}
            />
          )}
          {message.content && (
            <p
              className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] selection:bg-indigo-500/25 font-sans leading-[1.65]"
              dir="auto"
            >
              {message.content}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 mt-1 pr-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            onClick={onCopy}
            aria-label={copied ? 'Copied' : 'Copy prompt'}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors flex items-center gap-1 text-[11px] whitespace-nowrap cursor-pointer"
            title="Copy prompt"
          >
            {copied ? (
              <>
                <Check
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400"
                />
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Copied
                </span>
              </>
            ) : (
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
            )}
          </button>

          {onEditMessage && (
            <button
              type="button"
              onClick={() => {
                setEditText(message.content);
                setIsEditing(true);
              }}
              aria-label="Edit message"
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              title="Edit message"
            >
              <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
