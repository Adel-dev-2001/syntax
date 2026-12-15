import React from 'react';
import { StorageService } from '../../services/storageService';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

interface DataTabProps {
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onClearConversations: () => void;
  onClose: () => void;
}

export const DataTab: React.FC<DataTabProps> = ({
  onRequestConfirm,
  onClearConversations,
  onClose,
}) => {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] flex items-center justify-between gap-4 shadow-sm">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Clear chat conversations
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Deletes saved Syntax chat threads from browser storage.
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onRequestConfirm({
              title: 'Clear all chat conversations?',
              message:
                'This permanently deletes all saved conversation history while keeping your API key, instructions, and memory.',
              confirmLabel: 'Clear history',
              onConfirm: () => {
                onClearConversations();
                onClose();
              },
            });
          }}
          className="px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/20 text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
        >
          Clear history
        </button>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] flex items-center justify-between gap-4 shadow-sm">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Factory reset
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Resets Syntax API key, custom instructions, chats, and memory to defaults.
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onRequestConfirm({
              title: 'Factory reset Syntax?',
              message:
                'This deletes all saved Syntax chats, your API key, custom instructions, memory, and settings from this browser and reloads the app. Other websites and apps are not affected.',
              confirmLabel: 'Reset Syntax data',
              onConfirm: () => {
                StorageService.clearAll();
                window.location.reload();
              },
            });
          }}
          className="px-3.5 py-2 rounded-xl bg-zinc-200 dark:bg-white/5 hover:bg-zinc-300 dark:hover:bg-white/10 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-white/10 text-xs font-medium whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
        >
          Reset data
        </button>
      </div>
    </div>
  );
};
