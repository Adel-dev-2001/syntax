import React from 'react';
import {
  Check,
  ExternalLink,
  Trash2,
  RefreshCw,
  Sparkles,
  Sun,
  Moon,
  Eye,
  EyeOff,
} from 'lucide-react';
import { AppSettings, GeminiModelInfo, ModelSyncError } from '../../types/chat';
import { ModelRoutingCard } from './ModelRoutingCard';

interface GeneralTabProps {
  formData: AppSettings;
  currentTheme: 'light' | 'dark';
  savedApiKey: string;
  setFormData: React.Dispatch<React.SetStateAction<AppSettings>>;
  probeReturnedUnverified: boolean;
  isSyncingModels?: boolean;
  syncError?: ModelSyncError | null;
  showKeyPassword: boolean;
  setShowKeyPassword: React.Dispatch<React.SetStateAction<boolean>>;
  testStatus: 'idle' | 'testing' | 'success' | 'error';
  setTestStatus: React.Dispatch<React.SetStateAction<'idle' | 'testing' | 'success' | 'error'>>;
  testMessage: string;
  modelList: GeminiModelInfo[];
  onSelectTheme: (theme: 'light' | 'dark') => void;
  onTestApiKey: () => void;
  onClearKey: () => void;
}

/**
 * General settings tab for interface theme, Google Gemini API key management,
 * and automatic model failover routing status.
 */
export const GeneralTab: React.FC<GeneralTabProps> = ({
  formData,
  currentTheme,
  savedApiKey,
  setFormData,
  probeReturnedUnverified,
  isSyncingModels = false,
  syncError = null,
  showKeyPassword,
  setShowKeyPassword,
  testStatus,
  setTestStatus,
  testMessage,
  modelList,
  onSelectTheme,
  onTestApiKey,
  onClearKey,
}) => {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
              Interface theme
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Select your preferred appearance mode
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            aria-pressed={currentTheme !== 'dark'}
            onClick={() => onSelectTheme('light')}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-semibold transition-all ${
              currentTheme !== 'dark'
                ? 'bg-white text-zinc-900 border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
                : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-200 dark:hover:bg-white/10'
            }`}
          >
            <Sun aria-hidden="true" className="w-4 h-4 text-amber-500" />
            <span>Light (default)</span>
          </button>

          <button
            type="button"
            aria-pressed={currentTheme === 'dark'}
            onClick={() => onSelectTheme('dark')}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-semibold transition-all ${
              currentTheme === 'dark'
                ? 'bg-[#18181c] text-white border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
                : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-200 dark:hover:bg-white/10'
            }`}
          >
            <Moon aria-hidden="true" className="w-4 h-4 text-indigo-400" />
            <span>Dark mode</span>
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <label
              htmlFor="gemini-api-key-input"
              className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block"
            >
              Google Gemini API key
            </label>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Direct client-side connection to Google AI Studio
            </span>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <a
              href="https://aistudio.google.com/usage"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 text-[11px] font-medium whitespace-nowrap transition-colors"
              title="Open Google AI Studio usage and quota monitor"
            >
              <span>Usage</span>
              <ExternalLink aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
            </a>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 text-[11px] font-medium whitespace-nowrap transition-colors"
            >
              <span>Get API key</span>
              <ExternalLink aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
            </a>
          </div>
        </div>

        <div className="relative">
          <input
            id="gemini-api-key-input"
            type={showKeyPassword ? 'text' : 'password'}
            value={formData.apiKey}
            onChange={(e) => {
              const nextValue = e.target.value;
              setFormData((prev) => ({ ...prev, apiKey: nextValue }));
              setTestStatus('idle');
            }}
            placeholder="AIzaSy..."
            className="w-full bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/10 rounded-xl pl-3.5 pr-10 py-2.5 text-base sm:text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono shadow-sm"
          />
          <button
            type="button"
            aria-label={showKeyPassword ? 'Hide key' : 'Show key'}
            aria-pressed={showKeyPassword}
            onClick={() => setShowKeyPassword(!showKeyPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-0.5"
            title={showKeyPassword ? 'Hide key' : 'Show key'}
          >
            {showKeyPassword ? (
              <EyeOff aria-hidden="true" className="w-3.5 h-3.5" />
            ) : (
              <Eye aria-hidden="true" className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={Boolean(formData.rememberApiKey)}
              onChange={(e) => {
                const checked = e.target.checked;
                setFormData((prev) => ({ ...prev, rememberApiKey: checked }));
              }}
              className="rounded border-zinc-300 dark:border-white/20 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="font-medium">Remember key on this device</span>
          </label>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Off by default (cleared when you close the browser). Stored in this browser, where
            anyone with access to this browser profile or any script on the same origin can read it.
          </p>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onTestApiKey}
            disabled={testStatus === 'testing' || !formData.apiKey.trim()}
            className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
              testStatus === 'success'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : testStatus === 'testing'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25 cursor-wait'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-600/20'
            }`}
          >
            {testStatus === 'testing' ? (
              <>
                <RefreshCw aria-hidden="true" className="w-3 h-3 animate-spin text-white" />
                <span className="text-white font-semibold">Testing...</span>
              </>
            ) : testStatus === 'success' ? (
              <>
                <Check aria-hidden="true" className="w-3 h-3" />
                <span>Connected</span>
              </>
            ) : (
              <>
                <Sparkles aria-hidden="true" className="w-3 h-3" />
                <span>Test key</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClearKey}
            disabled={!formData.apiKey || testStatus === 'testing'}
            className="h-8 px-3.5 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200/80 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-500/20 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
            title="Clear or remove saved API key"
          >
            <Trash2 aria-hidden="true" className="w-3 h-3" />
            <span>Delete key</span>
          </button>
        </div>

        {testStatus === 'success' && (
          <div
            role="status"
            className="text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-1.5 pt-1.5 font-medium"
          >
            <Check aria-hidden="true" className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{testMessage}</span>
          </div>
        )}
        {testStatus === 'error' && (
          <div
            role="alert"
            className="text-red-600 dark:text-red-400 text-xs font-medium leading-relaxed bg-red-500/10 p-2.5 rounded-xl border border-red-500/20"
          >
            {testMessage}
          </div>
        )}
      </div>

      <ModelRoutingCard
        formData={formData}
        savedApiKey={savedApiKey}
        probeReturnedUnverified={probeReturnedUnverified}
        isSyncingModels={isSyncingModels}
        syncError={syncError}
        testStatus={testStatus}
        modelList={modelList}
      />
    </div>
  );
};
