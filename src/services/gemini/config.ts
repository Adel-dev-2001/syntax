import { GeminiModelInfo } from '../../types/chat';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';
export const GEMINI_API_VERSION = 'v1beta';

export const REQUEST_TIMEOUT_MS = 10_000;
export const PROBE_TIMEOUT_MS = 8_000;
export const CHAT_TIMEOUT_MS = 45_000;
export const MAX_MODEL_LIST_PAGES = 5;

export const VERIFICATION_TARGET_COUNT = 6;
export const VERIFICATION_MAX_PROBES = 12;
export const PROBE_CONCURRENCY = 2;

export const COOLDOWN_DURATIONS_MS = [65_000, 5 * 60_000, 20 * 60_000] as const;

// Include 'pro' ranked below 'flash' and 'flash-lite' for the same version.
// Remove 'pro' from this array (single-line change) to exclude Pro models from discovery.
export const TIER_PRIORITY = ['flash', 'flash-lite', 'pro'] as const;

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

// Last-known-good seed data that will become stale; the live catalog takes priority.
export const SEED_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    description: 'Gemini 2.5 Flash (1M context)',
    badge: 'Stable',
    maxTokens: 1_048_576,
    recommendedFor: 'General chat, coding, and reasoning',
    unverified: true,
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash-Lite',
    description: 'Gemini 2.5 Flash-Lite (1M context)',
    badge: 'Lite',
    maxTokens: 1_048_576,
    recommendedFor: 'Fast responses and fallback capacity',
    unverified: true,
  },
];
