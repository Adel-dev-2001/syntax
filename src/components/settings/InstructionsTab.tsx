import React from 'react';
import { AppSettings } from '../../types/chat';

interface InstructionsTabProps {
  formData: AppSettings;
  setFormData: React.Dispatch<React.SetStateAction<AppSettings>>;
}

export const InstructionsTab: React.FC<InstructionsTabProps> = ({ formData, setFormData }) => {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-2.5 shadow-sm">
        <div>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            System guidelines &amp; formatting
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Optional custom rules and formatting style appended to Syntax&apos;s default
            instructions
          </span>
        </div>
        <textarea
          value={formData.customSystemPrompt}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, customSystemPrompt: val }));
          }}
          placeholder="e.g. Write clean modern C++20, include Big-O time and space complexity derivations, and stay concise..."
          rows={4}
          className="w-full bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/10 rounded-xl p-3 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none leading-relaxed shadow-sm"
        />
      </div>

      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-2.5 shadow-sm">
        <div>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            User background profile
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            What context should Syntax keep in mind about you?
          </span>
        </div>
        <textarea
          value={formData.userCustomInstructions ?? ''}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, userCustomInstructions: val }));
          }}
          placeholder="e.g. Prefer concise TypeScript explanations with edge cases and runnable examples..."
          rows={3}
          className="w-full bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/10 rounded-xl p-3 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none leading-relaxed shadow-sm"
        />
      </div>
    </div>
  );
};
