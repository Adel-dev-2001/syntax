import { GeminiModelInfo } from '../../types/chat';
import {
  ALLOWED_FAMILY_PREFIXES,
  BLOCKED_MODEL_PHRASES,
  BLOCKED_MODEL_SEGMENTS,
  TIER_PRIORITY,
} from './config';
import { GoogleModel, ParsedModelVersion } from './types';

export type ModelTier = 'flash' | 'flash-lite' | 'pro' | 'unknown';

const LEADING_VERSION_REGEX = /^gemini-(\d+(?:\.\d+){0,2})(?:-|$)/i;
const SNAPSHOT_SUFFIX_REGEX = /(?:-\d{3}|-\d{4}|-\d{2}-\d{4}|-\d{2}-\d{2})$/;
const PREVIEW_SEGMENT_REGEX = /(?:^|-)(?:preview|exp)(?:-|$)/i;
const LATEST_ALIAS_REGEX = /^gemini-.*-latest(?:-(?:\d{3,4}|\d{2}-\d{4}|\d{2}-\d{2}))?$/i;

export function normalizeModelId(rawName: string = ''): string {
  return rawName.replace(/^models\//, '').trim();
}

export function parseModelVersion(id: string): ParsedModelVersion | null {
  const normalized = normalizeModelId(id).toLowerCase();
  const match = LEADING_VERSION_REGEX.exec(normalized);
  if (!match) return null;

  const parts = match[1].split('.').map((n) => Number.parseInt(n, 10));
  if (parts.some(Number.isNaN)) return null;

  return {
    major: parts[0] ?? 0,
    minor: parts[1] ?? 0,
    patch: parts[2] ?? 0,
  };
}

export function isSnapshotModelId(id: string): boolean {
  return SNAPSHOT_SUFFIX_REGEX.test(normalizeModelId(id));
}

export function isLatestAliasId(id: string): boolean {
  return LATEST_ALIAS_REGEX.test(normalizeModelId(id));
}

export function detectModelTier(id: string): ModelTier {
  const segments = normalizeModelId(id).toLowerCase().split('-');
  const hasFlash = segments.includes('flash');
  const hasLite = segments.includes('lite');
  if (hasFlash && hasLite) return 'flash-lite';
  if (hasFlash) return 'flash';
  if (segments.includes('pro')) return 'pro';
  return 'unknown';
}

function getElementalSubRank(id: string): number {
  const segments = normalizeModelId(id).toLowerCase().split('-');
  if (segments.includes('carbon')) return 0;
  if (segments.includes('argon')) return 1;
  if (segments.includes('neon')) return 2;
  if (segments.includes('hydrogen')) return 3;
  return 4;
}

function getTierRank(tier: ModelTier): number {
  const list: readonly string[] = TIER_PRIORITY;
  const idx = list.indexOf(tier);
  return idx >= 0 ? idx : list.length;
}

export function isEligibleModel(
  modelOrId: GoogleModel | string | undefined,
  _displayName?: string
): boolean {
  if (!modelOrId) return false;

  const rawId = typeof modelOrId === 'string' ? modelOrId : modelOrId.name || '';
  const id = normalizeModelId(rawId).toLowerCase();
  if (!id) return false;

  const matchesFamily = ALLOWED_FAMILY_PREFIXES.some((prefix) => id.startsWith(prefix));
  if (!matchesFamily) return false;

  if (typeof modelOrId !== 'string' && Array.isArray(modelOrId.supportedGenerationMethods)) {
    if (!modelOrId.supportedGenerationMethods.includes('generateContent')) {
      return false;
    }
  }

  const segments = id.split('-');
  for (const blocked of BLOCKED_MODEL_SEGMENTS) {
    if (segments.includes(blocked)) return false;
  }

  for (const phrase of BLOCKED_MODEL_PHRASES) {
    if (new RegExp(`(?:^|-)${phrase}(?:-|$)`).test(id)) {
      return false;
    }
  }

  const parsedVersion = parseModelVersion(id);
  if (parsedVersion !== null && parsedVersion.major < 2) {
    return false;
  }

  // Respect TIER_PRIORITY removal: excluding 'pro' from TIER_PRIORITY drops Pro models in 1 line.
  const tier = detectModelTier(id);
  if (tier === 'pro' && !(TIER_PRIORITY as readonly string[]).includes('pro')) {
    return false;
  }

  return true;
}

export function isForbiddenOrObsoleteModel(id?: string, displayName?: string): boolean {
  return !isEligibleModel(id, displayName);
}

function getBaseAliasId(id: string): string {
  return id.replace(SNAPSHOT_SUFFIX_REGEX, '');
}

function formatDisplayName(id: string, apiDisplayName?: string): string {
  if (
    apiDisplayName &&
    apiDisplayName.trim() &&
    apiDisplayName.trim().toLowerCase() !== id.toLowerCase()
  ) {
    return apiDisplayName.trim();
  }
  return id
    .split('-')
    .map((seg) => (seg === 'tts' ? 'TTS' : seg.charAt(0).toUpperCase() + seg.slice(1)))
    .join(' ');
}

function formatTokenWindow(limit: number): string {
  if (limit >= 1_000_000) {
    const m = Math.round((limit / 1_048_576) * 10) / 10;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (limit >= 1_000) {
    return `${Math.round(limit / 1_000)}K`;
  }
  return String(limit);
}

function deriveNeutralBadge(id: string, tier: ModelTier): string {
  if (PREVIEW_SEGMENT_REGEX.test(id)) return 'Preview';
  if (tier === 'flash-lite') return 'Lite';
  if (tier === 'pro') return 'Pro';
  return 'Stable';
}

function deriveRecommendedFor(tier: ModelTier): string {
  if (tier === 'flash') return 'General chat, coding, and reasoning';
  if (tier === 'flash-lite') return 'Fast responses and lightweight tasks';
  if (tier === 'pro') return 'Complex analysis and multi-step reasoning';
  return 'General Gemini text generation';
}

function compareVersionsDesc(a: ParsedModelVersion | null, b: ParsedModelVersion | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  return b.patch - a.patch;
}

export function rankModels(googleModels: GoogleModel[]): GeminiModelInfo[] {
  if (!Array.isArray(googleModels)) return [];

  const eligibleRaw = new Map<string, GoogleModel>();
  for (const model of googleModels) {
    const id = normalizeModelId(model?.name || '');
    if (!id || !isEligibleModel(model)) continue;
    if (!eligibleRaw.has(id)) {
      eligibleRaw.set(id, model);
    }
  }

  // Deduplicate pinned snapshots (e.g. gemini-2.0-flash-001) only when their unpinned alias exists.
  const deduplicated: Array<{ id: string; raw: GoogleModel }> = [];
  for (const [id, raw] of eligibleRaw.entries()) {
    if (isSnapshotModelId(id) && !isLatestAliasId(id)) {
      const aliasId = getBaseAliasId(id);
      if (aliasId !== id && eligibleRaw.has(aliasId)) {
        continue;
      }
    }
    deduplicated.push({ id, raw });
  }

  deduplicated.sort((a, b) => {
    const latestA = isLatestAliasId(a.id);
    const latestB = isLatestAliasId(b.id);
    if (latestA !== latestB) return latestA ? 1 : -1;

    const verA = parseModelVersion(a.id);
    const verB = parseModelVersion(b.id);
    const verDiff = compareVersionsDesc(verA, verB);
    if (verDiff !== 0) return verDiff;

    const previewA = PREVIEW_SEGMENT_REGEX.test(a.id);
    const previewB = PREVIEW_SEGMENT_REGEX.test(b.id);
    if (previewA !== previewB) return previewA ? 1 : -1;

    const snapA = isSnapshotModelId(a.id);
    const snapB = isSnapshotModelId(b.id);
    if (snapA !== snapB) return snapA ? 1 : -1;

    const tierDiff = getTierRank(detectModelTier(a.id)) - getTierRank(detectModelTier(b.id));
    if (tierDiff !== 0) return tierDiff;

    const elemDiff = getElementalSubRank(a.id) - getElementalSubRank(b.id);
    if (elemDiff !== 0) return elemDiff;

    return a.id.localeCompare(b.id);
  });

  return deduplicated.map(({ id, raw }) => {
    const tier = detectModelTier(id);
    const name = formatDisplayName(id, raw.displayName);
    const maxTokens =
      typeof raw.inputTokenLimit === 'number' && raw.inputTokenLimit > 0
        ? raw.inputTokenLimit
        : 1_048_576;
    const apiDescription = typeof raw.description === 'string' ? raw.description.trim() : '';

    return {
      id,
      name,
      description: apiDescription || `${name} (${formatTokenWindow(maxTokens)} context)`,
      badge: deriveNeutralBadge(id, tier),
      maxTokens,
      recommendedFor: deriveRecommendedFor(tier),
    };
  });
}

export function parseAndRankFreeModels(googleModels: GoogleModel[]): GeminiModelInfo[] {
  return rankModels(googleModels);
}

export function applyVerifiedFirstBadge(
  models: GeminiModelInfo[],
  verifiedIds: Set<string>
): GeminiModelInfo[] {
  let assignedNewest = false;
  return models.map((model) => {
    const tier = detectModelTier(model.id);
    const neutralBadge = deriveNeutralBadge(model.id, tier);
    if (!assignedNewest && !model.unverified && verifiedIds.has(model.id)) {
      assignedNewest = true;
      return { ...model, badge: 'Newest' };
    }
    return { ...model, badge: neutralBadge };
  });
}

export function orderFailoverModels(models: GeminiModelInfo[], selectedModelId?: string): string[] {
  const allIds = models.map((m) => m.id).filter(Boolean);
  const versioned = allIds.filter((id) => !isLatestAliasId(id));
  const latestAliases = allIds.filter((id) => isLatestAliasId(id));

  // Keep non-selected -latest aliases at the very end while honoring an explicit pinned choice.
  if (selectedModelId && allIds.includes(selectedModelId)) {
    return [
      selectedModelId,
      ...versioned.filter((id) => id !== selectedModelId),
      ...latestAliases.filter((id) => id !== selectedModelId),
    ];
  }
  return [...versioned, ...latestAliases];
}
