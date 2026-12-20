import React from 'react';
import { Plus, Search, X } from 'lucide-react';

/**
 * Sidebar collapse glyph button icon.
 */
const ModernSidebarCloseIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect width="18" height="18" x="3" y="3" rx="4" />
    <path d="M9 3v18" />
    <path d="m14 9.5-2.5 2.5 2.5 2.5" />
  </svg>
);

interface SidebarHeaderProps {
  showSearch: boolean;
  searchQuery: string;
  onToggleSearch: () => void;
  onSearchQueryChange: (query: string) => void;
  onCloseSidebar: () => void;
  onNewChat: () => void;
}

/**
 * Top section of the navigation sidebar with brand mark, collapsible search input, and New chat trigger.
 */
export const SidebarHeader: React.FC<SidebarHeaderProps> = ({
  showSearch,
  searchQuery,
  onToggleSearch,
  onSearchQueryChange,
  onCloseSidebar,
  onNewChat,
}) => (
  <div className="p-3 pb-2">
    <div className="flex items-center justify-between px-1 mb-3 pt-1">
      <div className="flex items-center gap-2.5">
        <img src="./favicon.svg" alt="Syntax" className="w-6 h-6 flex-shrink-0 drop-shadow-sm" />
        <span className="font-semibold text-sm tracking-tight text-zinc-900 dark:text-white">
          Syntax
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleSearch}
          aria-label="Search chats"
          aria-expanded={showSearch}
          className={`p-1.5 rounded-xl transition-colors ${
            showSearch
              ? 'bg-zinc-200 dark:bg-white/15 text-zinc-900 dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
          }`}
          title="Search chats (Ctrl+K / Cmd+K)"
        >
          <Search aria-hidden="true" className="w-4 h-4" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={onCloseSidebar}
          aria-label="Close sidebar"
          className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
          title="Close sidebar"
        >
          <ModernSidebarCloseIcon className="w-4 h-4" />
        </button>
      </div>
    </div>

    {showSearch && (
      <div className="mb-2.5 px-0.5 animate-fade-in">
        <div className="relative flex items-center">
          <Search
            aria-hidden="true"
            className="w-3.5 h-3.5 absolute left-2.5 text-zinc-400 dark:text-zinc-500 pointer-events-none"
            strokeWidth={1.8}
          />
          <input
            type="text"
            aria-label="Search chats"
            dir="auto"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search chats..."
            className="w-full bg-white/90 dark:bg-[#151620] rounded-xl pl-8 pr-7 py-1.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-all shadow-sm"
            autoFocus
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              aria-label="Clear search"
              className="absolute right-2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-0.5 transition-colors"
              title="Clear"
            >
              <X aria-hidden="true" className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    )}

    <div className="relative group/newchat mb-2">
      <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-indigo-500/20 via-purple-500/15 to-cyan-500/15 dark:from-indigo-500/25 dark:via-purple-500/20 dark:to-cyan-400/15 blur-md opacity-30 group-hover/newchat:opacity-90 transition-all duration-300 pointer-events-none" />

      <button
        type="button"
        onClick={onNewChat}
        className="relative w-full flex items-center justify-between py-2 px-3 rounded-xl bg-white/85 dark:bg-[#161722]/90 hover:bg-white dark:hover:bg-[#1d1f2d] text-zinc-800 dark:text-zinc-100 text-xs font-medium shadow-sm shadow-indigo-500/[0.04] dark:shadow-black/30 transition-all cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Plus
            aria-hidden="true"
            className="w-4 h-4 text-indigo-600 dark:text-indigo-400 group-hover/newchat:scale-110 transition-transform"
          />
          <span className="font-semibold">New chat</span>
        </span>
      </button>
    </div>
  </div>
);
