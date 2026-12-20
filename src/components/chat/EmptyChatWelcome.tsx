import React from 'react';
import { Code2, Cpu, GraduationCap, Sparkles } from 'lucide-react';

interface EmptyChatWelcomeProps {
  onSelectPrompt: (prompt: string) => void;
}

const SAMPLE_CHIPS = [
  {
    label: 'QuickSort algorithm in C++',
    category: 'Time and space complexity proof',
    icon: Code2,
    prompt:
      'Write an optimized in-place QuickSort in modern C++ with step-by-step Big-O time and space complexity derivation.',
  },
  {
    label: 'Interactive HTML5 canvas demo',
    category: 'Live sandboxed preview',
    icon: Sparkles,
    prompt:
      'Build a minimal interactive bouncing-ball canvas animation in a single HTML file with play and pause controls.',
  },
  {
    label: 'React component architecture',
    category: 'Modern web engineering',
    icon: Cpu,
    prompt:
      'Design a responsive React component with custom hooks, caching, and isolated state in TypeScript.',
  },
  {
    label: 'Algorithm study guide',
    category: 'Arrays, trees, and Big-O basics',
    icon: GraduationCap,
    prompt:
      'Summarize essential data structures and algorithms (arrays, hash maps, trees, BFS/DFS) with Big-O complexity tables.',
  },
];

/**
 * Welcome hero and starter prompt chips shown when a chat session has no messages.
 */
export const EmptyChatWelcome: React.FC<EmptyChatWelcomeProps> = ({ onSelectPrompt }) => (
  <div className="h-full flex flex-col items-center justify-center p-6 text-center max-w-2xl mx-auto animate-fade-in relative z-10">
    <div className="relative mb-3 group cursor-default">
      <div className="absolute -inset-2 bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 rounded-3xl blur-xl opacity-30 group-hover:opacity-60 transition duration-500 animate-pulse" />
      <div className="relative w-20 h-20 rounded-3xl bg-white/90 dark:bg-[#15161f]/90 backdrop-blur-xl border border-zinc-200/90 dark:border-white/10 shadow-2xl flex items-center justify-center p-4">
        <img
          src="./favicon.svg"
          alt="Syntax"
          className="w-11 h-11 drop-shadow-md transition-transform duration-300 group-hover:scale-110"
        />
      </div>
    </div>

    <div className="mb-2">
      <span className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-500 dark:from-indigo-400 dark:via-purple-300 dark:to-cyan-400 bg-clip-text text-transparent">
        Syntax
      </span>
    </div>

    <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-zinc-900 dark:text-white tracking-tight leading-tight">
      Where should we begin?
    </h1>
    <p className="mt-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-md leading-relaxed">
      Analyze algorithms, test code snippets in a sandboxed preview, or draft technical docs.
    </p>

    <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
      {SAMPLE_CHIPS.map((chip, idx) => {
        const Icon = chip.icon;
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectPrompt(chip.prompt)}
            className="group p-3.5 rounded-2xl bg-white/80 dark:bg-[#14151e]/80 hover:bg-white dark:hover:bg-[#1b1c26] border border-zinc-200/80 dark:border-white/[0.08] hover:border-indigo-500/40 dark:hover:border-indigo-500/40 text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-all duration-200 flex items-center gap-3 shadow-sm hover:shadow-md hover:-translate-y-0.5"
          >
            <span className="w-9 h-9 rounded-xl bg-indigo-500/10 dark:bg-indigo-500/15 group-hover:bg-indigo-600 group-hover:text-white text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0 transition-colors shadow-sm">
              <Icon aria-hidden="true" className="w-4 h-4" />
            </span>
            <span className="block min-w-0 flex-1">
              <span className="block font-semibold text-zinc-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {chip.label}
              </span>
              <span className="block text-[10.5px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                {chip.category}
              </span>
            </span>
          </button>
        );
      })}
    </div>

    <div className="mt-7 inline-flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500 font-medium select-none">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
      <span>
        Built by <strong>Adel Mohamed</strong>
      </span>
    </div>
  </div>
);
