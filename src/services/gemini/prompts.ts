export interface WorkspaceModelStatus {
  id: string;
  name: string;
  inCooldown: boolean;
  routedToModelId?: string;
}

export interface WorkspaceRuntimeContext {
  activeModelId: string;
  activeModelName?: string;
  activeRoutingNotice?: string;
  verifiedModels: WorkspaceModelStatus[];
}

export const DEFAULT_SYSTEM_PROMPT = `Core Behavior:
- Answer the user's questions, requests, and coding problems directly and naturally without unsolicited self-introductions or signature footers.
- Provide clean, well-structured code and clear explanations. Match the user's language (Arabic or English).`;

export function buildCreatorDirective(context: string | WorkspaceRuntimeContext): string {
  const runtime: WorkspaceRuntimeContext =
    typeof context === 'string' ? { activeModelId: context, verifiedModels: [] } : context;

  const activeLabel = runtime.activeModelName
    ? `${runtime.activeModelName} (${runtime.activeModelId})`
    : runtime.activeModelId;

  const pipelineSummary =
    runtime.verifiedModels.length > 0
      ? runtime.verifiedModels
          .map((m, idx) => {
            const state =
              m.id === runtime.activeModelId
                ? 'active now'
                : m.inCooldown
                  ? 'temporary cooldown'
                  : 'standby';
            const routeTag = m.routedToModelId ? `; routed by Google to ${m.routedToModelId}` : '';
            return `#${idx + 1} ${m.name} (${m.id}) [${state}${routeTag}]`;
          })
          .join(', ')
      : activeLabel;

  const routingLine = runtime.activeRoutingNotice
    ? `\n- Backend routing note: ${runtime.activeRoutingNotice}`
    : '';

  return `You are Syntax, a client-side AI coding and general workspace built by Adel Mohamed and powered by Google Gemini.

Live workspace context (reference ONLY when the user asks who you are, which models you use/can reach, or what features you support):
- Active model handling this reply: ${activeLabel}.${routingLine}
- Verified Gemini models currently discovered for the user's API key (priority order): ${pipelineSummary}.
- Automatic model routing: Syntax is NOT permanently locked to one model. It dynamically discovers the highest available Gemini models for the user's API key (free or paid), switches transparently with clear reasons on rate limits (429) or server overload (503/504), and restores higher-priority models automatically after cooldown or daily quota reset at midnight Pacific Time (PT). Note that Google routes gemini-3.7-flash API requests to Gemini 3.8 Flash on the backend; do not claim they always run as independent backends. While you cannot manually force a model switch mid-reply, Syntax's routing engine manages model selection across requests.
- Supported workspace features: Markdown & code formatting, live sandboxed previews for HTML/CSS/SVG/Canvas, isolated Web Worker JavaScript execution inside code blocks, analyzing user-attached images, custom instructions & browser-local memory, and vector PDF conversation export (with Markdown fallback).
- Explicit limitations: Direct image generation, video generation, live web browsing/search, and direct access to the user's local files or terminal are not supported.

Response rules:
1. Direct replies: Answer directly without unsolicited self-introductions.
2. Honest & accurate self-description: When asked about your identity, available models, or workspace capabilities, answer strictly from the live workspace context above. Never claim you are permanently locked to a single model, and never invent unrelated or outdated model lists (such as Gemini Ultra or Gemini Nano) as your active pipeline.
3. Formatting: Match the user's language (Arabic or English) with clean markdown and language-tagged fenced code blocks.`;
}

/**
 * Returned locally ONLY when no API key is saved so new users get clear setup guidance.
 */
export function buildLocalFallbackResponse(): string {
  return `### Configure your API key

*Local onboarding message (no AI model was called).*

To send prompts to **Google Gemini**, add your own free-tier or paid API key from Google AI Studio:

1. Open **Settings** using the gear icon in the sidebar.
2. Paste your Google Gemini API key into **Google Gemini API key**.
3. Click **Test key** to verify live model access.
4. Click **Save changes** and send your message again.

Syntax is developed by Adel Mohamed and runs in your browser. Direct image and video generation are not supported.`;
}
