import { COOLDOWN_DURATIONS_MS } from './config';
import { getPacificDateKey } from './time';
import { safeStorage } from '../safeStorage';
import { STORAGE_KEYS } from '../storageKeys';

interface CooldownEntry {
  until: number;
  hits: number;
  ptDay: string;
  isDaily?: boolean;
  isOverload?: boolean;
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
  options?: { isDaily?: boolean; isOverload?: boolean }
): number {
  const map = readCooldownMap();
  const ptDay = getPacificDateKey(now);
  const existing = map[modelId];

  // Escalate within the same PT quota day unless previous cooldown expired long ago (>30m).
  const shouldEscalate = existing && existing.ptDay === ptDay && now - existing.until < 30 * 60_000;

  const hits = shouldEscalate ? existing.hits + 1 : 1;
  const durationIndex = Math.min(hits - 1, COOLDOWN_DURATIONS_MS.length - 1);
  const isDaily = Boolean(
    options?.isDaily || (existing && existing.ptDay === ptDay && existing.isDaily)
  );
  const isOverload = !isDaily && Boolean(options?.isOverload);
  // Daily RPD exhaustion sleeps until ptDay rolls over at midnight PT (up to 24h guard).
  const durationMs = isDaily ? 24 * 60 * 60_000 : COOLDOWN_DURATIONS_MS[durationIndex];
  const until = now + durationMs;

  map[modelId] = { until, hits, ptDay, isDaily, isOverload };
  writeCooldownMap(map);
  return until;
}

export function isModelInCooldown(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  if (entry.ptDay !== getPacificDateKey(now)) return false;
  return now < entry.until;
}

export function hasQuotaHitToday(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  return entry.ptDay === getPacificDateKey(now) && entry.hits > 0 && !entry.isOverload;
}

export function hasDailyQuotaHitToday(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  return entry.ptDay === getPacificDateKey(now) && Boolean(entry.isDaily);
}

export function isModelOverloaded(modelId: string, now: number = Date.now()): boolean {
  const map = readCooldownMap();
  const entry = map[modelId];
  if (!entry) return false;
  if (entry.ptDay !== getPacificDateKey(now)) return false;
  return Boolean(entry.isOverload) && now < entry.until;
}

export function clearModelCooldown(modelId: string): void {
  const clean = modelId.replace(/^models\//, '').trim();
  if (!clean) return;
  const map = readCooldownMap();
  if (clean in map) {
    delete map[clean];
    writeCooldownMap(map);
  }
}

export function clearTemporaryModelCooldowns(now: number = Date.now()): void {
  const map = readCooldownMap();
  const ptDay = getPacificDateKey(now);
  let changed = false;
  for (const [id, entry] of Object.entries(map)) {
    if (!entry.isDaily || entry.ptDay !== ptDay) {
      delete map[id];
      changed = true;
    }
  }
  if (changed) {
    writeCooldownMap(map);
  }
}

export function clearAllModelCooldowns(): void {
  safeStorage.remove(STORAGE_KEYS.MODEL_COOLDOWNS, 'local');
}
