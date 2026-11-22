import { GeminiModelInfo } from '../../types/chat';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';
export const GEMINI_API_VERSION = 'v1beta';

export const REQUEST_TIMEOUT_MS = 12_000;
export const PROBE_TIMEOUT_MS = 22_000;
export const PROBE_OVERLOAD_RETRY_DELAY_MS = 350;
export const CHAT_TIMEOUT_MS = 35_000;
export const STREAM_FIRST_TOKEN_TIMEOUT_MS = 90_000;
export const STREAM_IDLE_TIMEOUT_MS = 45_000;
export const MAX_MODEL_LIST_PAGES = 5;

export const VERIFICATION_TARGET_COUNT = 8;
export const VERIFICATION_LIVE_TARGET = 4;
export const VERIFICATION_MAX_PROBES = 36;
export const PROBE_CONCURRENCY = 3;
export const VERIFIED_CACHE_TTL_MS = 4 * 60 * 60_000;

// RPM rate-limit backoff escalation (65s -> 5m -> 20m).
export const COOLDOWN_DURATIONS_MS = [65_000, 5 * 60_000, 20 * 60_000] as const;
// Short, non-permanent backoff for transient 503 overload and temporary timeouts.
export const OVERLOAD_COOLDOWN_DURATIONS_MS = [45_000, 90_000] as const;
export const TIMEOUT_COOLDOWN_MS = 30_000;

// Explicit capability order within the same major.minor version.
export const TIER_PRIORITY = ['frontier', 'pro', 'hydrogen', 'flash', 'flash-lite'] as const;

export const ALLOWED_FAMILY_PREFIXES = ['gemini-'] as const;

export const BLOCKED_MODEL_SEGMENTS = [
  'image',
  'imagen',
  'audio',
  'tts',
  'live',
  'transcribe',
  'transcription',
  'translate',
  'translation',
  'dialog',
  'realtime',
  'music',
  'lyria',
  'embedding',
  'aqa',
  'robotics',
  'veo',
  'learnlm',
  'medlm',
  'tuning',
  'custom',
  'bisect',
  'vision',
  'nano',
  'banana',
] as const;

export const BLOCKED_MODEL_PHRASES = ['computer-use', 'native-audio', 'text-embedding'] as const;

// Last-known-good seed data shown only when live verification fails; flagged unverified.
export const SEED_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    description: 'Gemini 4 Hydrogen (1M context)',
    badge: 'Hydrogen',
    tier: 'hydrogen',
    maxTokens: 1_048_576,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    recommendedFor: 'Fast reasoning, coding, and agentic workflows',
    unverified: true,
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    description: 'Gemini 3.8 Flash (1M context)',
    badge: 'Stable',
    tier: 'flash',
    maxTokens: 1_048_576,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    recommendedFor: 'General chat, coding, and reasoning',
    unverified: true,
  },
  {
    id: 'gemini-3.7-flash',
    name: 'Gemini 3.7 Flash',
    description: 'Gemini 3.7 Flash (1M context)',
    badge: 'Routed',
    tier: 'flash',
    maxTokens: 1_048_576,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    routedToModelId: 'gemini-3.8-flash',
    routingNotice:
      'Google routes gemini-3.7-flash API requests to Gemini 3.8 Flash on the backend.',
    recommendedFor: 'General chat, coding, and reasoning',
    unverified: true,
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    description: 'Gemini 2.5 Flash (1M context)',
    badge: 'Stable',
    tier: 'flash',
    maxTokens: 1_048_576,
    maxOutputTokens: 8_192,
    supportsStreaming: true,
    recommendedFor: 'General chat, coding, and reasoning',
    unverified: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash-Lite',
    description: 'Gemini 2.5 Flash-Lite (1M context)',
    badge: 'Lite',
    tier: 'flash-lite',
    maxTokens: 1_048_576,
    maxOutputTokens: 8_192,
    supportsStreaming: true,
    recommendedFor: 'Fast responses and fallback capacity',
    unverified: true,
  },
];
