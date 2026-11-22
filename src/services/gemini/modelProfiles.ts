import { GeminiModelTier } from '../../types/chat';
import { ParsedModelVersion } from './types';

export interface ModelTimeoutProfile {
  headerTimeoutMs: number;
  firstTokenTimeoutMs: number;
  idleTimeoutMs: number;
  maxThinkingDurationMs: number;
  probeTimeoutMs: number;
}

export interface ModelCapabilityProfile {
  tier: GeminiModelTier;
  capabilityScore: number;
  defaultMaxOutputTokens: number;
  probeMaxOutputTokens: number;
  supportsTemperature: boolean;
  supportsThinkingLevel: boolean;
  chatThinkingLevel?: 'low' | 'medium' | 'high';
  probeThinkingLevel?: 'low';
  timeouts: ModelTimeoutProfile;
  routedToModelId?: string;
  routingNotice?: string;
}

const FRONTIER_TIMEOUTS: ModelTimeoutProfile = {
  headerTimeoutMs: 45_000,
  firstTokenTimeoutMs: 120_000,
  idleTimeoutMs: 60_000,
  maxThinkingDurationMs: 240_000,
  probeTimeoutMs: 25_000,
};

const REASONING_FAST_TIMEOUTS: ModelTimeoutProfile = {
  headerTimeoutMs: 35_000,
  firstTokenTimeoutMs: 90_000,
  idleTimeoutMs: 45_000,
  maxThinkingDurationMs: 180_000,
  probeTimeoutMs: 22_000,
};

const LITE_TIMEOUTS: ModelTimeoutProfile = {
  headerTimeoutMs: 25_000,
  firstTokenTimeoutMs: 45_000,
  idleTimeoutMs: 35_000,
  maxThinkingDurationMs: 90_000,
  probeTimeoutMs: 15_000,
};

function normalizeId(raw: string): string {
  return raw
    .replace(/^models\//, '')
    .trim()
    .toLowerCase();
}

/**
 * Classifies Gemini models into explicit capability tiers, covering Gemini 4 elemental
 * models (Carbon, Argon, Neon, Hydrogen) alongside Pro, Flash, and Flash-Lite families.
 */
export function classifyModelTier(id: string): GeminiModelTier {
  const normalized = normalizeId(id);
  const segments = normalized.split('-');

  if (
    segments.includes('carbon') ||
    segments.includes('argon') ||
    segments.includes('neon') ||
    segments.includes('ultra')
  ) {
    return 'frontier';
  }
  if (segments.includes('hydrogen')) {
    return 'hydrogen';
  }
  const hasFlash = segments.includes('flash');
  const hasLite = segments.includes('lite');
  if (hasFlash && hasLite) return 'flash-lite';
  if (hasFlash) return 'flash';
  if (segments.includes('pro')) return 'pro';
  return 'unknown';
}

/**
 * Assigns an explicit capability rank within the same major.minor version so model
 * ordering reflects real capability rather than alphabetical ID sorting.
 */
export function getCapabilityScore(id: string, tier: GeminiModelTier): number {
  const segments = normalizeId(id).split('-');
  if (tier === 'frontier') {
    if (segments.includes('carbon')) return 100;
    if (segments.includes('argon')) return 95;
    if (segments.includes('neon')) return 90;
    return 88;
  }
  if (tier === 'pro') return 80;
  if (tier === 'hydrogen') return 75;
  if (tier === 'flash') return 60;
  if (tier === 'flash-lite') return 40;
  return 10;
}

/**
 * Returns documented token budgets, thinking compatibility, timeout profiles, and
 * backend routing notices for a given Gemini model ID.
 */
export function resolveModelProfile(
  id: string,
  parsedVersion: ParsedModelVersion | null,
  apiOutputTokenLimit?: number
): ModelCapabilityProfile {
  const normalized = normalizeId(id);
  const tier = classifyModelTier(normalized);
  const capabilityScore = getCapabilityScore(normalized, tier);
  const major = parsedVersion?.major ?? 0;

  const isGen4OrNewer = major >= 4;
  const isGen3OrNewer = major >= 3;
  const isReasoningFlash = isGen3OrNewer && tier === 'flash';
  const isGemini37Flash =
    normalized === 'gemini-3.7-flash' || normalized.startsWith('gemini-3.7-flash-');

  const supportsThinkingLevel =
    isGen4OrNewer || isReasoningFlash || (isGen3OrNewer && tier === 'pro');
  const supportsTemperature = !isGen4OrNewer;

  const documentedDefaultOutput = isGen4OrNewer || isGen3OrNewer ? 65_536 : 8_192;
  const defaultMaxOutputTokens =
    typeof apiOutputTokenLimit === 'number' && apiOutputTokenLimit > 0
      ? apiOutputTokenLimit
      : documentedDefaultOutput;

  const timeouts: ModelTimeoutProfile =
    tier === 'frontier' || tier === 'pro'
      ? FRONTIER_TIMEOUTS
      : tier === 'hydrogen' || isReasoningFlash
        ? REASONING_FAST_TIMEOUTS
        : LITE_TIMEOUTS;

  return {
    tier,
    capabilityScore,
    defaultMaxOutputTokens,
    probeMaxOutputTokens: supportsThinkingLevel ? 128 : 32,
    supportsTemperature,
    supportsThinkingLevel,
    chatThinkingLevel: supportsThinkingLevel ? 'medium' : undefined,
    probeThinkingLevel: supportsThinkingLevel ? 'low' : undefined,
    timeouts,
    ...(isGemini37Flash
      ? {
          routedToModelId: 'gemini-3.8-flash',
          routingNotice:
            'Google routes gemini-3.7-flash API requests to Gemini 3.8 Flash on the backend.',
        }
      : {}),
  };
}
