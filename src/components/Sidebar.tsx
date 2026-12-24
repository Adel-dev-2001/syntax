import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MessageSquare, Settings, MoreHorizontal, Pin } from 'lucide-react';
import { ChatSession } from '../types/chat';
import { ConversationOptionsMenu } from './ConversationOptionsMenu';
import { SidebarHeader } from './sidebar/SidebarHeader';

interface SidebarProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onRequestDeleteSession: (session: ChatSession) => void;
  onRenameSession?: (id: string) => void;
  onExportPdf?: (session: ChatSession) => void;
  onTogglePin?: (sessionId: string) => void;
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  loadingSessionIds?: Record<string, boolean>;
}

export const Sidebar: React.FC<SidebarProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onRequestDeleteSession,
  onRenameSession,
  onExportPdf,
  onTogglePin,
  isOpen,
  onClose,
  onOpenSettings,
  loadingSessionIds,
}) => {
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = asideRef.current;
    if (!el) return;
    el.toggleAttribute('inert', !isOpen);
  }, [isOpen]);

  // Keyboard shortcut: Ctrl+K / Cmd+K to toggle conversation search when sidebar is visible
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!isOpen) return;
        e.preventDefault();
        setShowSearch((prev) => {
          if (prev) setSearchQuery('');
          return !prev;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Filter sessions by title or message content (strictly exclude 0-message empty chats, always newest first)
  const filteredSessions = useMemo(() => {
    const valid = [...sessions]
      .filter((s) => s.messages && s.messages.length > 0)
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

    if (!searchQuery.trim()) return valid;
    const q = searchQuery.toLowerCase().trim();
    return valid.filter((s) => {
      const titleMatch = (s.title || '').toLowerCase().includes(q);
      const messageMatch = s.messages?.some((m) => (m.content || '').toLowerCase().includes(q));
      return titleMatch || messageMatch;
    });
  }, [sessions, searchQuery]);

  const renderSessionRow = (s: ChatSession) => {
    const isActive = s.id === activeSessionId;
    const isGenerating = !!(loadingSessionIds && loadingSessionIds[s.id]);
    return (
      <div
        key={s.id}
        className={`group relative pr-1.5 rounded-xl flex items-center justify-between text-xs transition-colors ${
          isActive
            ? 'bg-zinc-200/70 dark:bg-white/[0.08] text-zinc-900 dark:text-white font-medium shadow-sm shadow-indigo-500/[0.04]'
            : 'hover:bg-zinc-200/50 dark:hover:bg-white/[0.04] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
        }`}
      >
        <button
          type="button"
          aria-current={isActive ? 'true' : undefined}
          onClick={() => {
            onSelectSession(s.id);
            if (window.innerWidth < 768) onClose();
          }}
          className="flex items-center gap-2 truncate flex-1 min-w-0 pl-2.5 py-2 pr-1 text-left cursor-pointer rounded-xl focus:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500"
        >
          {isGenerating ? (
            <span
              className="relative flex h-2 w-2 flex-shrink-0 mx-0.5"
              title="Generating response..."
            >
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
            </span>
          ) : s.isPinned ? (
            <Pin
              aria-hidden="true"
              className="w-3.5 h-3.5 flex-shrink-0 text-amber-500 fill-amber-500/20"
            />
          ) : (
            <MessageSquare
              aria-hidden="true"
              className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400 dark:text-zinc-500'}`}
            />
          )}
          <span className="truncate" dir="auto">
            {s.title || 'New conversation'}
          </span>
        </button>

        {/* Chat Item Actions: Clean 3-dots Menu Button */}
        <div className="relative flex items-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenuId(openMenuId === s.id ? null : s.id);
            }}
            className={`p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-opacity ${
              openMenuId === s.id
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100'
            }`}
            title="Options"
            aria-label="Conversation options"
            aria-haspopup="menu"
            aria-expanded={openMenuId === s.id}
          >
            <MoreHorizontal aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <ConversationOptionsMenu
            isOpen={openMenuId === s.id}
            onClose={() => setOpenMenuId(null)}
            isPinned={s.isPinned}
            onTogglePin={onTogglePin ? () => onTogglePin(s.id) : undefined}
            onRenameChat={onRenameSession ? () => onRenameSession(s.id) : undefined}
            onExportPdf={onExportPdf ? () => onExportPdf(s) : undefined}
            onDeleteChat={() => onRequestDeleteSession(s)}
            align="sidebar-item"
          />
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Responsive collapsible sidebar */}
      <aside
        ref={asideRef}
        aria-label="Conversation sidebar"
        aria-hidden={!isOpen || undefined}
        className={`fixed md:static top-0 bottom-0 left-0 bg-[#f8f8fb]/95 dark:bg-[#0c0d14]/95 backdrop-blur-2xl flex flex-col z-40 transition-all duration-300 ease-in-out overflow-hidden shadow-[2px_0_30px_rgba(99,102,241,0.06)] dark:shadow-[2px_0_35px_rgba(99,102,241,0.08)] ${
          isOpen
            ? 'w-64 translate-x-0 opacity-100'
            : 'w-0 -translate-x-full md:translate-x-0 md:w-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="w-64 min-w-[256px] flex flex-col h-full min-h-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <SidebarHeader
            showSearch={showSearch}
            searchQuery={searchQuery}
            onToggleSearch={() => {
              setShowSearch(!showSearch);
              if (showSearch) setSearchQuery('');
            }}
            onSearchQueryChange={setSearchQuery}
            onCloseSidebar={onClose}
            onNewChat={() => {
              onNewSession();
              if (window.innerWidth < 768) onClose();
            }}
          />

          {/* Sessions List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {filteredSessions.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-zinc-400 dark:text-zinc-500">
                {searchQuery ? `No chats matching "${searchQuery}"` : 'No saved chats yet'}
              </div>
            ) : (
              <>
                {/* 1. Pinned Chats Group (if any) */}
                {(() => {
                  const pinned = filteredSessions.filter((s) => s.isPinned);
                  const hasRecent = filteredSessions.some((s) => !s.isPinned);
                  if (pinned.length === 0) return null;
                  return (
                    <div className="mb-3 space-y-0.5">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Pin aria-hidden="true" className="w-3 h-3 text-amber-500" />
                          <span>Pinned</span>
                        </span>
                        {searchQuery && !hasRecent && (
                          <span className="text-[10px] text-zinc-500 font-mono whitespace-nowrap">
                            {filteredSessions.length} found
                          </span>
                        )}
                      </div>
                      {pinned.map((s) => renderSessionRow(s))}
                    </div>
                  );
                })()}

                {/* 2. Recent Chats Group */}
                {(() => {
                  const recent = filteredSessions.filter((s) => !s.isPinned);
                  if (recent.length === 0) return null;
                  const hasPinned = filteredSessions.some((s) => s.isPinned);
                  return (
                    <div className="space-y-0.5">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider flex items-center justify-between">
                        <span>
                          {searchQuery ? 'Search results' : hasPinned ? 'Recent' : 'Recent chats'}
                        </span>
                        {searchQuery && (
                          <span className="text-[10px] text-zinc-500 font-mono whitespace-nowrap">
                            {filteredSessions.length} found
                          </span>
                        )}
                      </div>
                      {recent.map((s) => renderSessionRow(s))}
                    </div>
                  );
                })()}
              </>
            )}
          </div>

          {/* Footer settings button */}
          <div className="p-3 pt-1">
            <div className="relative group/settings">
              <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-indigo-500/20 via-purple-500/15 to-cyan-500/15 dark:from-indigo-500/30 dark:via-purple-500/25 dark:to-cyan-400/20 blur-md opacity-45 group-hover/settings:opacity-100 transition-all duration-300 pointer-events-none" />

              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  if (window.innerWidth < 768) onClose();
                }}
                className="relative w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#161722]/90 backdrop-blur-md text-zinc-700 dark:text-zinc-200 text-xs font-medium shadow-sm shadow-indigo-500/[0.05] dark:shadow-black/40 hover:bg-white dark:hover:bg-[#1d1e2b] transition-all duration-200 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="font-medium">Settings</span>
                </span>
                <Settings
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-400 group-hover/settings:rotate-45 transition-transform duration-300"
                />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
