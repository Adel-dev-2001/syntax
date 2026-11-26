import React from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmDialogState } from './DataTab';

interface SettingsConfirmDialogProps {
  dialog: ConfirmDialogState;
  onDismiss: () => void;
}

/**
 * Confirmation modal shown for destructive actions inside the Settings modal.
 */
export const SettingsConfirmDialog: React.FC<SettingsConfirmDialogProps> = ({
  dialog,
  onDismiss,
}) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label={dialog.title}
    className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in select-none"
    onClick={onDismiss}
  >
    <div
      className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#181922] border border-zinc-200/90 dark:border-white/10 shadow-2xl p-5 space-y-4 animate-slide-up text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200/70 dark:border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center flex-shrink-0">
          <Trash2 className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-zinc-900 dark:text-white tracking-tight">
            {dialog.title}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {dialog.message}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={onDismiss}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            const confirmAction = dialog.onConfirm;
            onDismiss();
            confirmAction();
          }}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white shadow-sm transition-all active:scale-95 cursor-pointer"
        >
          {dialog.confirmLabel}
        </button>
      </div>
    </div>
  </div>
);
