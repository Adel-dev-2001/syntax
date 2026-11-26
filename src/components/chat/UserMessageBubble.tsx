import React, { useState } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import { ChatMessage as ChatMessageType } from '../../types/chat';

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
          <div className="w-fit min-w-[280px] sm:min-w-[360px] max-w-[88%] sm:max-w-[80%] md:max-w-[72%] rounded-2xl bg-[#f4f5f8] dark:bg-[#23242e] shadow-xl shadow-black/10 dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)] p-3.5 sm:p-4 transition-all duration-150">
            <textarea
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
              className="w-full bg-transparent text-[14.5px] text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none resize-none leading-relaxed selection:bg-indigo-500/25 px-1 py-0.5"
              rows={Math.min(Math.max(editText.split('\n').length, 1), 6)}
              autoFocus
              dir="auto"
            />
            <div className="flex items-center justify-end gap-2 mt-2">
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
    );
  }

  return (
    <div className="py-2.5 px-4 w-full">
      <div className="max-w-3xl mx-auto w-full flex flex-col items-end group">
        <div className="w-fit max-w-[85%] sm:max-w-[78%] md:max-w-[72%] rounded-2xl sm:rounded-[22px] bg-[#f0f2f5] dark:bg-[#282932] px-4 py-2.5 sm:px-5 sm:py-3 text-[14.5px] sm:text-[15px] text-zinc-900 dark:text-[#f3f4f6] shadow-sm shadow-indigo-500/[0.04] dark:shadow-[0_2px_14px_rgba(0,0,0,0.25),0_0_15px_rgba(99,102,241,0.04)] leading-relaxed transition-all duration-150 selection:bg-indigo-500/25">
          {message.images && message.images.length > 0 && (
            <div className={`flex flex-wrap gap-2 ${message.content ? 'mb-2.5' : ''}`}>
              {message.images.map((img, i) => (
                <div
                  key={i}
                  onClick={() => onImageClick?.(img)}
                  className="relative cursor-pointer rounded-xl overflow-hidden border border-zinc-300 dark:border-white/15 max-w-[200px] max-h-[150px] shadow"
                >
                  <img src={img} alt="Attachment" className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
          )}
          {message.content && (
            <p
              className="whitespace-pre-wrap selection:bg-indigo-500/25 font-sans leading-[1.65]"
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
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors flex items-center gap-1 text-[11px] cursor-pointer"
            title="Copy prompt"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Copied!
                </span>
              </>
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          {onEditMessage && (
            <button
              type="button"
              onClick={() => {
                setEditText(message.content);
                setIsEditing(true);
              }}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              title="Edit message"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
