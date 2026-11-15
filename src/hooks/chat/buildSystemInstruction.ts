import { DEFAULT_SYSTEM_PROMPT } from '../../services/geminiApi';
import { AppSettings } from '../../types/chat';

/**
 * Combines default system instructions, optional custom rules, user profile,
 * and saved memory facts into the final system prompt sent to Gemini.
 */
export function buildSystemInstructionFromSettings(settings: AppSettings): string {
  let instruction = settings.customSystemPrompt?.trim()
    ? `${DEFAULT_SYSTEM_PROMPT}\n\n[CUSTOM SYSTEM GUIDELINES]:\n${settings.customSystemPrompt.trim()}`
    : DEFAULT_SYSTEM_PROMPT;

  if (settings.userCustomInstructions && settings.userCustomInstructions.trim()) {
    instruction += `\n\n[USER PROFILE]:\n${settings.userCustomInstructions.trim()}`;
  }

  if (settings.memoryEnabled && settings.memoryItems && settings.memoryItems.length > 0) {
    instruction +=
      `\n\n[USER MEMORY & SAVED FACTS]:\n` +
      settings.memoryItems.map((m, i) => `${i + 1}. ${m.text}`).join('\n');
  }

  return instruction;
}
