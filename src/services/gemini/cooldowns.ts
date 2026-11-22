import {
  COOLDOWN_DURATIONS_MS,
  OVERLOAD_COOLDOWN_DURATIONS_MS,
  TIMEOUT_COOLDOWN_MS,
} from './config';
import { getPacificDateKey } from './time';
import { safeStorage } from '../safeStorage';
import { STORAGE_KEYS } from '../storageKeys';

export type CooldownReason = 'rpm' | 'rpd' | 'overloaded' | 'timeout';

export interface CooldownEntry {
  until: number;
  hits: number;
  ptDay: string;
  isDaily?: boolean;
  reason?: CooldownReason;
  detail?: string;
  httpStatus?: number;
}

export interface RecordCooldownOptions {
  isDaily?: boolean;
  reason?: CooldownReason;
  detail?: string;
  httpStatus?: number;
}

type CooldownMap = Record<string, CooldownEntry>;

function readCooldownMap(): CooldownMap {
  const raw = safeStorage.get(STORAGE_KEYS.MODEL_COOLDOWNS, 'local');
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as CooldownMap;
  } catch {
    // Discard malformed JSON instead of breaking chat failover.
    return {};
  }
}

function writeCooldownMap(map: CooldownMap): void {
  safeStorage.set(STORAGE_KEYS.MODEL_COOLDOWNS, JSON.stringify(map), 'local');
}

export function recordModelCooldown(
  modelId: string,
  now: number = Date.now(),
  options?: RecordCooldownOptions
): number {
  const map = readCooldownMap();
  const ptDay = getPacificDateKey(now);
  const existing = map[modelId];

  const requestedReason: CooldownReason = options?.isDaily ? 'rpd' : options?.reason || 'rpm';

  // Temporary timeouts never escalate into long or permanent cooldowns.
  if (requestedReason === 'timeout') {
    const until = now + TIMEOUT_COOLDOWN_MS;
    map[modelId] = {
      until,
      hits: 1,
      ptDay,
      isDaily: false,
      reason: 'timeout',
      detail: options?.detail || 'Temporary response timeout',
      httpStatus: options?.httpStatus,
    };
    writeCooldownMap(map);
    return until;
  }

  // Escalate within the same PT quota day unless previous cooldown expired long ago (>30m).
  const shouldEscalate =
    existing &&
    existing.ptDay === ptDay &&
    existing.reason !== 'timeout' &&
    now - existing.until < 30 * 60_000;

  const hits = shouldEscalate ? existing.hits + 1 : 1;
  const isDaily = Boolean(
    options?.isDaily || (existing && existing.ptDay === ptDay && existing.isDaily)
  );

  let durationMs: number;
  if (isDaily) {
    // Daily RPD exhaustion sleeps until ptDay rolls over at midnight PT (up to 24h guard).
    durationMs = 24 * 60 * 60_000;
  } else if (requestedReason === 'overloaded') {
    const idx = Math.min(hits - 1, OVERLOAD_COOLDOWN_DURATIONS_MS.length - 1);
    durationMs = OVERLOAD_COOLDOWN_DURATIONS_MS[idx];
  } else {
    const idx = Math.min(hits - 1, COOLDOWN_DURATIONS_MS.length - 1);
    durationMs = COOLDOWN_DURATIONS_MS[idx];
  }

  const until = now + durationMs;
  map[modelId] = {
    until,
    hits,
    ptDay,
    isDaily,
    reason: isDaily ? 'rpd' : requestedReason,
    detail: options?.detail,
    httpStatus: options?.httpStatus,
  };
  writeCooldownMap(map);
  return until;
}

export function getModelCooldownInfo(
  modelId: string,
  now: number = Date.now()
): CooldownEntry | null {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return null;
  if (entry.ptDay !== getPacificDateKey(now)) return null;
  if (now >= entry.until && !entry.isDaily) return null;
  return entry;
}

export function isModelInCooldown(modelId: string, now: number = Date.now()): boolean {
  const entry = getModelCooldownInfo(modelId, now);
  if (!entry) return false;
  return now < entry.until;
}

export function hasQuotaHitToday(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  return entry.ptDay === getPacificDateKey(now) && entry.hits > 0;
}

export function hasDailyQuotaHitToday(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  return entry.ptDay === getPacificDateKey(now) && Boolean(entry.isDaily);
}

export function clearAllModelCooldowns(): void {
  safeStorage.remove(STORAGE_KEYS.MODEL_COOLDOWNS, 'local');
}
