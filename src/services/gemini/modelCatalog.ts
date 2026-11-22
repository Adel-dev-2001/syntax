import { GeminiModelInfo, GeminiModelTier } from '../../types/chat';
import {
  ALLOWED_FAMILY_PREFIXES,
  BLOCKED_MODEL_PHRASES,
  BLOCKED_MODEL_SEGMENTS,
  TIER_PRIORITY,
} from './config';
import { classifyModelTier, getCapabilityScore, resolveModelProfile } from './modelProfiles';
import { GoogleModel, ParsedModelVersion } from './types';

export type ModelTier = GeminiModelTier;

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
  return classifyModelTier(id);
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

  // Respect TIER_PRIORITY removal if a tier is explicitly removed from config.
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

function deriveNeutralBadge(id: string, tier: ModelTier, routedToModelId?: string): string {
  if (routedToModelId) return 'Routed';
  if (PREVIEW_SEGMENT_REGEX.test(id)) return 'Preview';
  if (tier === 'frontier') return 'Frontier';
  if (tier === 'hydrogen') return 'Hydrogen';
  if (tier === 'flash-lite') return 'Lite';
  if (tier === 'pro') return 'Pro';
  return 'Stable';
}

function deriveRecommendedFor(tier: ModelTier): string {
  if (tier === 'frontier') return 'Deep reasoning, architecture, and complex engineering';
  if (tier === 'hydrogen') return 'Fast reasoning, coding, and agentic workflows';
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

  // Preserve gemini-3.7-flash compatibility entry if Google removed it from the list
  // while still serving gemini-3.8-flash (backend routing target).
  const flash38Raw = eligibleRaw.get('gemini-3.8-flash');
  if (flash38Raw && !eligibleRaw.has('gemini-3.7-flash')) {
    eligibleRaw.set('gemini-3.7-flash', {
      name: 'models/gemini-3.7-flash',
      displayName: 'Gemini 3.7 Flash',
      description: 'Gemini 3.7 Flash (routed by Google to Gemini 3.8 Flash)',
      supportedGenerationMethods: flash38Raw.supportedGenerationMethods,
      inputTokenLimit: flash38Raw.inputTokenLimit,
      outputTokenLimit: flash38Raw.outputTokenLimit,
    });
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

    // Capability-first ordering within the same version (never alphabetical by default).
    const capA = getCapabilityScore(a.id, detectModelTier(a.id));
    const capB = getCapabilityScore(b.id, detectModelTier(b.id));
    if (capA !== capB) return capB - capA;

    const outA = a.raw.outputTokenLimit ?? 0;
    const outB = b.raw.outputTokenLimit ?? 0;
    if (outA !== outB) return outB - outA;

    return a.id.localeCompare(b.id);
  });

  return deduplicated.map(({ id, raw }) => {
    const parsedVersion = parseModelVersion(id);
    const profile = resolveModelProfile(id, parsedVersion, raw.outputTokenLimit);
    const name = formatDisplayName(id, raw.displayName);
    const maxTokens =
      typeof raw.inputTokenLimit === 'number' && raw.inputTokenLimit > 0
        ? raw.inputTokenLimit
        : 1_048_576;
    const apiDescription = typeof raw.description === 'string' ? raw.description.trim() : '';
    const methods = Array.isArray(raw.supportedGenerationMethods)
      ? raw.supportedGenerationMethods
      : undefined;
    const supportsStreaming = methods
      ? methods.includes('streamGenerateContent') || methods.includes('generateContent')
      : true;

    return {
      id,
      name,
      description: apiDescription || `${name} (${formatTokenWindow(maxTokens)} context)`,
      badge: deriveNeutralBadge(id, profile.tier, profile.routedToModelId),
      tier: profile.tier,
      maxTokens,
      maxOutputTokens: profile.defaultMaxOutputTokens,
      supportsStreaming,
      ...(profile.routedToModelId ? { routedToModelId: profile.routedToModelId } : {}),
      ...(profile.routingNotice ? { routingNotice: profile.routingNotice } : {}),
      recommendedFor: deriveRecommendedFor(profile.tier),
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
    const tier = model.tier || detectModelTier(model.id);
    const neutralBadge = deriveNeutralBadge(model.id, tier, model.routedToModelId);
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

  // Keep -latest aliases at the very end of the failover chain as a last-resort bridge.
  if (selectedModelId && versioned.includes(selectedModelId)) {
    return [selectedModelId, ...versioned.filter((id) => id !== selectedModelId), ...latestAliases];
  }
  return [...versioned, ...latestAliases];
}
