import React from 'react';
import { Sparkles } from 'lucide-react';

export type SettingsTabType = 'general' | 'instructions' | 'memory' | 'data';

export interface SettingsTabItem {
  id: SettingsTabType;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface SettingsSidebarNavProps {
  tabs: SettingsTabItem[];
  activeTab: SettingsTabType;
  onSelectTab: (tab: SettingsTabType) => void;
  hasApiKey: boolean;
}

/**
 * Left navigation rail inside the Settings dialog displaying category tabs and API key status.
 */
export const SettingsSidebarNav: React.FC<SettingsSidebarNavProps> = ({
  tabs,
  activeTab,
  onSelectTab,
  hasApiKey,
}) => (
  <div className="w-full md:w-60 bg-zinc-50 dark:bg-[#101013] border-b md:border-b-0 md:border-r border-zinc-200 dark:border-white/[0.06] p-2.5 sm:p-4 flex flex-col justify-between flex-shrink-0">
    <div>
      <div className="flex items-center gap-2.5 px-1.5 py-1 md:px-2 md:py-2 mb-2 md:mb-3">
        <div className="w-7 h-7 rounded-xl bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-sm">
          <Sparkles aria-hidden="true" className="w-3.5 h-3.5" />
        </div>
        <div>
          <h2 className="text-xs font-semibold text-zinc-900 dark:text-white tracking-tight">
            Settings
          </h2>
          <p className="text-[10px] text-zinc-500">Powered by Google Gemini</p>
        </div>
      </div>

      <nav
        aria-label="Settings sections"
        className="grid grid-cols-2 gap-1.5 md:flex md:flex-col md:gap-1"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(tab.id)}
              className={`flex items-center justify-between px-2.5 py-1.5 md:px-3 md:py-2 rounded-xl text-[11.5px] md:text-xs font-medium transition-all min-w-0 md:w-full text-left ${
                isActive
                  ? 'bg-zinc-200/80 dark:bg-white/[0.1] text-zinc-900 dark:text-white shadow-sm border border-zinc-300/70 dark:border-white/10'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-200/40 dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  aria-hidden="true"
                  className={`w-4 h-4 flex-shrink-0 ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
              </span>

              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono flex-shrink-0 ml-1.5 ${
                    isActive
                      ? 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30'
                      : 'bg-zinc-200 dark:bg-white/5 text-zinc-600 dark:text-zinc-500'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>

    <div className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-white/[0.02] border border-zinc-200 dark:border-white/[0.04]">
      <div
        className={`w-2 h-2 rounded-full ${
          hasApiKey
            ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50'
            : 'bg-zinc-400 dark:bg-zinc-600'
        }`}
      />
      <span className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
        {hasApiKey ? 'API key configured' : 'No key saved'}
      </span>
    </div>
  </div>
);
