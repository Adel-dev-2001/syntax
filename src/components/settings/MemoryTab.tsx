import React from 'react';
import { Trash2, Plus, Pencil } from 'lucide-react';
import { AppSettings, MemoryItem } from '../../types/chat';

interface MemoryTabProps {
  formData: AppSettings;
  setFormData: React.Dispatch<React.SetStateAction<AppSettings>>;
  newMemoryText: string;
  setNewMemoryText: React.Dispatch<React.SetStateAction<string>>;
  editingMemoryId: string | null;
  setEditingMemoryId: React.Dispatch<React.SetStateAction<string | null>>;
  editingMemoryText: string;
  setEditingMemoryText: React.Dispatch<React.SetStateAction<string>>;
  onAddMemory: () => void;
  onStartEditMemory: (item: MemoryItem) => void;
  onSaveEditMemory: () => void;
  onDeleteMemory: (id: string) => void;
  onClearAllMemories: () => void;
}

export const MemoryTab: React.FC<MemoryTabProps> = ({
  formData,
  setFormData,
  newMemoryText,
  setNewMemoryText,
  editingMemoryId,
  setEditingMemoryId,
  editingMemoryText,
  setEditingMemoryText,
  onAddMemory,
  onStartEditMemory,
  onSaveEditMemory,
  onDeleteMemory,
  onClearAllMemories,
}) => {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] flex items-center justify-between gap-4 shadow-sm">
        <div className="space-y-0.5 min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Cross-session memory
          </span>
          <p className="text-zinc-500 dark:text-zinc-400 text-[11px]">
            Lets Syntax include your saved preferences across chats.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(formData.memoryEnabled)}
          aria-label="Toggle cross-session memory"
          onClick={() => setFormData((prev) => ({ ...prev, memoryEnabled: !prev.memoryEnabled }))}
          className={`w-11 h-6 rounded-full transition-colors relative p-0.5 flex-shrink-0 cursor-pointer ${
            formData.memoryEnabled ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'
          }`}
        >
          <span
            aria-hidden="true"
            className={`block w-5 h-5 rounded-full bg-white transition-transform ${
              formData.memoryEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
        <label
          htmlFor="new-memory-input"
          className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block"
        >
          Add knowledge item
        </label>
        <div className="flex gap-2">
          <input
            id="new-memory-input"
            type="text"
            dir="auto"
            value={newMemoryText}
            onChange={(e) => setNewMemoryText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddMemory();
              }
            }}
            placeholder="e.g. Prefer algorithms in C++ with space and time complexity..."
            className="flex-1 min-w-0 bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/10 rounded-xl px-3.5 py-2 text-base sm:text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm"
          />
          <button
            type="button"
            onClick={onAddMemory}
            disabled={!newMemoryText.trim()}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              newMemoryText.trim()
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-black shadow-sm hover:bg-zinc-800 dark:hover:bg-zinc-200'
                : 'bg-zinc-200 dark:bg-white/5 text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
            }`}
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs">
            Saved knowledge ({formData.memoryItems?.length || 0})
          </span>
          {formData.memoryItems && formData.memoryItems.length > 0 && (
            <button
              type="button"
              onClick={onClearAllMemories}
              className="text-[11px] text-red-500 hover:text-red-700 font-medium transition-colors"
            >
              Clear all
            </button>
          )}
        </div>

        {!formData.memoryItems || formData.memoryItems.length === 0 ? (
          <div className="p-6 rounded-xl bg-white dark:bg-[#121216] border border-dashed border-zinc-200 dark:border-white/10 text-center text-zinc-400 dark:text-zinc-500 text-xs">
            No memories saved yet. Add preferences or facts above.
          </div>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {formData.memoryItems.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/[0.06] flex items-start justify-between gap-3 text-xs group hover:border-zinc-300 dark:hover:border-white/10 transition-colors shadow-sm"
              >
                {editingMemoryId === item.id ? (
                  <div className="flex-1 flex gap-2">
                    <input
                      type="text"
                      aria-label="Edit knowledge item"
                      dir="auto"
                      value={editingMemoryText}
                      onChange={(e) => setEditingMemoryText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onSaveEditMemory();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingMemoryId(null);
                        }
                      }}
                      className="flex-1 bg-zinc-50 dark:bg-black/50 border border-indigo-500 rounded-lg px-2.5 py-1 text-xs text-zinc-900 dark:text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={onSaveEditMemory}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-black text-[11px] font-semibold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingMemoryId(null)}
                      className="px-2.5 py-1 rounded-lg bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-300 text-[11px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <p
                        dir="auto"
                        className="text-zinc-800 dark:text-zinc-200 leading-relaxed break-words"
                      >
                        {item.text}
                      </p>
                      <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-mono mt-1 block">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onStartEditMemory(item)}
                        aria-label="Edit knowledge item"
                        className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                        title="Edit"
                      >
                        <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(item.id)}
                        aria-label="Delete knowledge item"
                        className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400 hover:text-red-500"
                        title="Delete"
                      >
                        <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
