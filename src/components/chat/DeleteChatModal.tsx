import React, { useEffect } from 'react';
import { ChatSession } from '../../types/chat';

interface DeleteChatModalProps {
  session: ChatSession | null;
  onCancel: () => void;
  onConfirm: (sessionId: string) => void;
}

/**
 * Confirmation dialog before permanently deleting a conversation session.
 */
export const DeleteChatModal: React.FC<DeleteChatModalProps> = ({
  session,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!session) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [session, onCancel]);

  if (!session) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Delete chat confirmation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1a1b24] border border-zinc-200/80 dark:border-white/10 shadow-2xl p-5 space-y-4 animate-slide-up text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-zinc-900 dark:text-white tracking-tight">
            Delete chat?
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            This will delete{' '}
            <strong className="text-zinc-800 dark:text-zinc-200">
              &quot;{session.title || 'this conversation'}&quot;
            </strong>
            . This action cannot be undone.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="w-[84px] h-[34px] rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 transition-all flex items-center justify-center cursor-pointer active:scale-95"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(session.id);
              onCancel();
            }}
            className="w-[84px] h-[34px] rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all flex items-center justify-center cursor-pointer active:scale-95"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
};
