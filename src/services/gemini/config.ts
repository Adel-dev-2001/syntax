import { GeminiModelInfo } from '../../types/chat';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';
export const GEMINI_API_VERSION = 'v1beta';

export const REQUEST_TIMEOUT_MS = 10_000;
export const PROBE_TIMEOUT_MS = 5_500;
export const PROBE_BATCH_DELAY_MS = 120;
export const CHAT_TIMEOUT_MS = 45_000;
export const STREAM_FIRST_TOKEN_TIMEOUT_MS = 45_000;
export const STREAM_IDLE_TIMEOUT_MS = 45_000;
export const MAX_MODEL_LIST_PAGES = 5;

export const VERIFICATION_TARGET_COUNT = 10;
export const VERIFICATION_LIVE_TARGET = 1;
export const VERIFICATION_MAX_PROBES = 24;
export const PROBE_CONCURRENCY = 1;
export const PROBE_PARALLEL_BATCH_SIZE = 12;
export const SAME_DAY_FAST_RETEST_MS = 10 * 60_000;
export const VERIFIED_CACHE_TTL_MS = 4 * 60 * 60_000;
export const SYNC_FRESH_SHORT_CIRCUIT_MS = 60_000;

export const COOLDOWN_DURATIONS_MS = [65_000, 5 * 60_000, 20 * 60_000] as const;

// Rank highest-capability tiers first within the same version so paid keys get Pro models
// automatically while free keys skip zero-quota (limit: 0) tiers and land on the highest free model.
export const TIER_PRIORITY = ['pro', 'flash', 'flash-lite'] as const;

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
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    description: 'Gemini 3.5 Flash Lite (1M context)',
    badge: 'Lite',
    maxTokens: 1_048_576,
    recommendedFor: 'Fast responses and high-availability chat',
    unverified: true,
  },
  {
    id: 'gemini-3-flash-preview',
    name: 'Gemini 3 Flash Preview',
    description: 'Gemini 3 Flash Preview (1M context)',
    badge: 'Preview',
    maxTokens: 1_048_576,
    recommendedFor: 'General chat, coding, and reasoning',
    unverified: true,
  },
];
