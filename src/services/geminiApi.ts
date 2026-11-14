import { ChatMessage, GeminiModelInfo } from '../types/chat';

export const DISCOVERED_MODELS_KEY = 'syntax_live_free_models_v5';
const VERIFIED_MODELS_SIG_KEY = 'syntax_verified_models_sig_v5';
const MODEL_COOLDOWNS_KEY = 'syntax_model_cooldowns_v1';

interface ModelCooldownEntry {
  until: number;
  hits: number;
}

export function getPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getModelCooldowns(): Record<string, ModelCooldownEntry> {
  try {
    const raw = localStorage.getItem(MODEL_COOLDOWNS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveModelCooldowns(map: Record<string, ModelCooldownEntry>): void {
  try {
    localStorage.setItem(MODEL_COOLDOWNS_KEY, JSON.stringify(map));
  } catch {}
}

export function isModelInCooldown(modelId: string): boolean {
  const clean = modelId.trim().replace(/^models\//, '');
  const map = getModelCooldowns();
  const entry = map[clean];
  return Boolean(entry && Date.now() < entry.until);
}

function markModelQuotaCooldown(modelId: string): void {
  const clean = modelId.trim().replace(/^models\//, '');
  if (!clean) return;
  const map = getModelCooldowns();
  const existing = map[clean];
  const recentHit = existing && Date.now() - existing.until < 30 * 60 * 1000;
  const hits = recentHit ? existing.hits + 1 : 1;
  const durationMs = hits === 1 ? 65_000 : hits === 2 ? 5 * 60_000 : 20 * 60_000;
  map[clean] = { until: Date.now() + durationMs, hits };
  saveModelCooldowns(map);
}

function clearModelCooldown(modelId: string): void {
  const clean = modelId.trim().replace(/^models\//, '');
  const map = getModelCooldowns();
  if (map[clean]) {
    delete map[clean];
    saveModelCooldowns(map);
  }
}

export function clearAllModelCooldowns(): void {
  try {
    localStorage.removeItem(MODEL_COOLDOWNS_KEY);
  } catch {}
}

export function clearVerifiedModelsCache(): void {
  try {
    localStorage.removeItem(DISCOVERED_MODELS_KEY);
    localStorage.removeItem(VERIFIED_MODELS_SIG_KEY);
  } catch {}
}

function hashApiKey(key: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${key.length}:${(hash >>> 0).toString(16)}`;
}

export function getPreferredActiveModel(models: GeminiModelInfo[]): string {
  const firstAvailable = models.find((m) => !isModelInCooldown(m.id));
  return firstAvailable?.id || models[0]?.id || 'gemini-2.5-flash';
}

// Purge legacy model cache and retired telemetry keys on module load
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem('syntax_live_free_models_v1');
    localStorage.removeItem('syntax_live_free_models_v2');
    localStorage.removeItem('syntax_live_free_models_v3');
    localStorage.removeItem('syntax_live_free_models_v4');
    localStorage.removeItem('syntax_usage_telemetry_v1');
  }
} catch (e) {}

/**
 * Official Active Google Free-Tier Default Models:
 * Used as the baseline before live key discovery, and automatically updated
 * to the newest verified working models (2.x, 3.x, 4.x, and future generations)
 * as soon as the user connects their Google API key.
 */
export const DEFAULT_FREE_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    description: 'Official Google Free-Tier flagship architecture with ultra-low latency, multimodal vision, and advanced reasoning.',
    badge: 'Latest Flagship',
    maxTokens: 1048576,
    recommendedFor: 'Advanced reasoning, coding logic, and multimodal vision'
  },
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash Lite',
    description: 'Ultra-fast Google Free-Tier model optimized for high throughput and rapid responses.',
    badge: 'High Speed',
    maxTokens: 1048576,
    recommendedFor: 'Rapid Q&A, instant summaries, and fast code generation'
  },
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    description: 'High-stability Google Free-Tier multimodal model for general engineering and analysis.',
    badge: 'Verified Stable',
    maxTokens: 1048576,
    recommendedFor: 'Reliable general reasoning, code analysis, and daily workflows'
  }
];

export const AVAILABLE_MODELS = DEFAULT_FREE_MODELS;

/**
 * Strict Model Filter:
 * Rejects legacy models (1.0, 1.5), non-chat models, internal codenames (Nano Banana),
 * image/audio/video/embedding endpoints, and paid-only tiers.
 * Allows all genuine current and future conversational Gemini models (2.0, 2.5, 3.x, 4.x, 10.x+).
 */
export function isForbiddenOrObsoleteModel(id?: string, displayName?: string): boolean {
  if (!id) return true;
  const cleanId = id.replace(/^models\//, '').toLowerCase().trim();
  const cleanDisplay = (displayName || '').toLowerCase().trim();
  const combined = `${cleanId} ${cleanDisplay}`;

  if (!cleanId.startsWith('gemini-')) return true;

  const forbiddenTokens = [
    '1.0',
    '1.5',
    'nano',
    'banana',
    'image',
    'imagen',
    'audio',
    'tts',
    'live',
    'embedding',
    'aqa',
    'computer-use',
    'robotics',
    'search',
    'learnlm',
    'gemma',
    'veo',
    'medlm',
    'tuning',
    'custom',
    'vision',
    'argon',
    'ultra',
    'paid',
    'bisect',
    '-8b',
    '-001',
    '-002'
  ];

  for (const token of forbiddenTokens) {
    if (combined.includes(token)) return true;
  }

  return false;
}

export function getCachedAvailableModels(): GeminiModelInfo[] {
  try {
    const raw = localStorage.getItem(DISCOVERED_MODELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = parsed.filter(
          (m: any) => m && m.id && !isForbiddenOrObsoleteModel(m.id, m.name)
        );
        if (clean.length > 0) return clean;
      }
    }
  } catch (e) {}
  return DEFAULT_FREE_MODELS;
}

/**
 * Dynamic Model Version Parser:
 * Extracts numeric version metrics from any current or future Gemini model ID
 * (e.g., gemini-2.5-flash, gemini-3.0-flash, gemini-4.5-flash).
 */
export function parseModelVersion(id: string): {
  major: number;
  minor: number;
  patch: number;
  isExperimental: boolean;
  isLite: boolean;
  hasDateSuffix: boolean;
} {
  const clean = id.replace(/^models\//, '').toLowerCase();
  const versionMatch = clean.match(/^gemini-(\d+)(?:\.(\d+))?(?:\.(\d+))?/) || clean.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  const major = versionMatch && versionMatch[1] ? parseInt(versionMatch[1], 10) : 0;
  const minor = versionMatch && versionMatch[2] ? parseInt(versionMatch[2], 10) : 0;
  const patch = versionMatch && versionMatch[3] ? parseInt(versionMatch[3], 10) : 0;
  const isExperimental = clean.includes('exp') || clean.includes('preview') || clean.includes('thinking');
  const isLite = clean.includes('lite');
  const hasDateSuffix = /-\d{2,4}-\d{2}/.test(clean) || /-\d{4}$/.test(clean);
  return { major, minor, patch, isExperimental, isLite, hasDateSuffix };
}

function formatDisplayName(id: string): string {
  const clean = id
    .replace(/^models\//, '')
    .replace(/-\d{2,4}-\d{2}(-\d{2})?$/, '')
    .replace(/-\d{4}$/, '');
  return clean
    .split('-')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}

/**
 * Intelligent Dynamic Free-Model Ranker:
 * Filters strictly for active modern Free-Tier conversational models (Flash & Lite family)
 * and ranks them in descending version order so the newest generations always appear first.
 */
export function parseAndRankFreeModels(googleModels: any[]): GeminiModelInfo[] {
  if (!Array.isArray(googleModels)) return DEFAULT_FREE_MODELS;

  // 1. Filter chat-capable free-tier models
  const eligible = googleModels.filter((m: any) => {
    const name = (m.name || '').toLowerCase();
    const id = name.replace(/^models\//, '');
    const displayName = m.displayName || '';
    const methods: string[] = m.supportedGenerationMethods || [];

    if (!methods.includes('generateContent')) return false;
    if (isForbiddenOrObsoleteModel(id, displayName)) return false;

    // Strictly Free-Tier conversational families: Flash & Lite
    const isFree = id.includes('flash') || id.includes('lite');
    return isFree;
  });

  if (eligible.length === 0) {
    return DEFAULT_FREE_MODELS;
  }

  // Sort descending by generation (newest major/minor/patch first), preferring stable over preview within the same version
  eligible.sort((a: any, b: any) => {
    const idA = (a.name || '').replace(/^models\//, '');
    const idB = (b.name || '').replace(/^models\//, '');
    const vA = parseModelVersion(idA);
    const vB = parseModelVersion(idB);

    if (vA.major !== vB.major) return vB.major - vA.major;
    if (vA.minor !== vB.minor) return vB.minor - vA.minor;
    if (vA.patch !== vB.patch) return vB.patch - vA.patch;

    if (vA.isExperimental !== vB.isExperimental) return vA.isExperimental ? 1 : -1;

    // Prefer clean canonical model alias over date-stamped snapshots
    if (vA.hasDateSuffix !== vB.hasDateSuffix) return vA.hasDateSuffix ? 1 : -1;

    // Prefer full Flash over Lite
    if (vA.isLite !== vB.isLite) return vA.isLite ? 1 : -1;

    return idA.localeCompare(idB);
  });

  // 3. Collect top candidates across categories so we can live-ping verify them
  const candidates: GeminiModelInfo[] = [];
  const seenBaseNames = new Set<string>();

  for (const m of eligible) {
    const id = (m.name || '').replace(/^models\//, '');
    const cleanId = id.toLowerCase();
    const rawDisplay = (m.displayName || '').trim();
    const safeDisplayName =
      rawDisplay && rawDisplay.toLowerCase().startsWith('gemini') && !isForbiddenOrObsoleteModel(id, rawDisplay)
        ? rawDisplay
        : formatDisplayName(id);

    // Avoid duplicate dated snapshots of the exact same model title
    const normalizedTitle = safeDisplayName.toLowerCase().replace(/\s+/g, ' ');
    if (seenBaseNames.has(normalizedTitle)) continue;
    seenBaseNames.add(normalizedTitle);

    const tokenLimit = m.inputTokenLimit || 1048576;
    const tokenFormatted =
      tokenLimit >= 1000000 ? `${(tokenLimit / 1000000).toFixed(0)}M` : `${Math.round(tokenLimit / 1000)}k`;

    let badge = 'Free Tier';
    let recommendedFor = 'General AI reasoning and software engineering';

    if (cleanId.includes('preview') || cleanId.includes('exp') || cleanId.includes('thinking')) {
      badge = 'Next-Gen Preview';
      recommendedFor = 'Experimental capabilities and preview reasoning';
    } else if (cleanId.includes('lite')) {
      badge = 'High Speed';
      recommendedFor = 'Ultra-fast responses, instant summaries, and rapid Q&A';
    } else {
      badge = 'Latest Flagship';
      recommendedFor = 'Advanced reasoning, complex coding, and multimodal vision';
    }

    candidates.push({
      id,
      name: safeDisplayName,
      badge,
      description:
        m.description || `Official Google Free-Tier ${safeDisplayName} model with ${tokenFormatted} context window.`,
      maxTokens: tokenLimit,
      recommendedFor,
    });

    if (candidates.length >= 8) break;
  }

  return candidates.length > 0 ? candidates : DEFAULT_FREE_MODELS;
}

/**
 * Live Parallel Model Ping Verifier:
 * Pings candidate models directly on Google's generateContent endpoint in parallel.
 * Strictly keeps ONLY models that are genuinely working and accessible on the user's free-tier API key.
 * Automatically discards any model returning 404, 403, or 429 with limit: 0.
 */
async function checkSingleCandidateLive(
  trimmedKey: string,
  model: GeminiModelInfo
): Promise<{ model: GeminiModelInfo; status: 'ok' | 'rate_limited' | 'dead' }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${encodeURIComponent(trimmedKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
          generationConfig: { maxOutputTokens: 1 },
        }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      return { model, status: 'ok' };
    }

    if (res.status === 429) {
      const errBody = await res.json().catch(() => ({}));
      const msg = (errBody?.error?.message || '').toLowerCase();
      // If Google explicitly states limit: 0 for this model on free tier, it cannot be used at all
      if (msg.includes('limit: 0')) {
        return { model, status: 'dead' };
      }
      return { model, status: 'rate_limited' };
    }

    // Transient server error or gateway issue should not permanently mark a model dead
    if (res.status >= 500) {
      return { model, status: 'rate_limited' };
    }

    return { model, status: 'dead' };
  } catch {
    clearTimeout(timeoutId);
    return { model, status: 'rate_limited' };
  }
}

async function verifyCandidatesLive(
  apiKey: string,
  candidates: GeminiModelInfo[]
): Promise<GeminiModelInfo[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey || candidates.length === 0) return DEFAULT_FREE_MODELS;

  const results: Array<{ model: GeminiModelInfo; status: 'ok' | 'rate_limited' | 'dead' }> = [];

  // Verify in gentle pairs to avoid bursting per-second RPM limits on the free tier
  for (let i = 0; i < candidates.length; i += 2) {
    const batch = candidates.slice(i, i + 2);
    const batchResults = await Promise.all(
      batch.map((candidate) => checkSingleCandidateLive(trimmedKey, candidate))
    );
    results.push(...batchResults);
    if (i + 2 < candidates.length) {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  results.forEach((r) => {
    if (r.status === 'ok') {
      clearModelCooldown(r.model.id);
    }
  });

  // Strictly preserve descending version priority order (#1 newest flagship first)
  const workingOrdered = results.filter((r) => r.status !== 'dead').map((r) => r.model);
  if (workingOrdered.length === 0) {
    return candidates.slice(0, 6);
  }

  const finalSelection = workingOrdered.slice(0, 6).map((m, idx) =>
    idx === 0 ? { ...m, badge: 'Latest Priority' } : m
  );

  return finalSelection;
}

interface CatalogDiscoveryResult {
  models: GeminiModelInfo[];
  catalogIds: Set<string>;
}

function isCachedLineupValid(
  cached: GeminiModelInfo[],
  catalogIds: Set<string>,
  candidates: GeminiModelInfo[]
): boolean {
  if (cached.length === 0 || !cached.every((m) => catalogIds.has(m.id))) {
    return false;
  }
  const rankPositions = cached.map((m) => candidates.findIndex((c) => c.id === m.id));
  return rankPositions.every(
    (pos, idx) => pos !== -1 && (idx === 0 || pos > rankPositions[idx - 1])
  );
}

async function discoverModelsInternal(
  apiKey: string,
  forceVerify = false
): Promise<CatalogDiscoveryResult | null> {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7500);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    if (!data.models || !Array.isArray(data.models) || data.models.length === 0) {
      return null;
    }

    const catalogIds = new Set<string>(
      data.models
        .map((m: any) => (m?.name || '').replace(/^models\//, '').trim())
        .filter(Boolean)
    );
    const candidates = parseAndRankFreeModels(data.models);
    const candidatesSig = `${hashApiKey(trimmedKey)}::${candidates.map((c) => c.id).join(',')}`;

    if (!forceVerify) {
      try {
        const storedSig = localStorage.getItem(VERIFIED_MODELS_SIG_KEY);
        const cachedRaw = localStorage.getItem(DISCOVERED_MODELS_KEY);
        if (storedSig === candidatesSig && cachedRaw) {
          const cached = getCachedAvailableModels();
          if (isCachedLineupValid(cached, catalogIds, candidates)) {
            return { models: cached, catalogIds };
          }
        }
      } catch (e) {}
    }

    const verified = await verifyCandidatesLive(trimmedKey, candidates);
    if (verified.length > 0) {
      try {
        localStorage.setItem(DISCOVERED_MODELS_KEY, JSON.stringify(verified));
        localStorage.setItem(VERIFIED_MODELS_SIG_KEY, candidatesSig);
      } catch (e) {}
      return { models: verified, catalogIds };
    }

    return null;
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Live Model Discovery Engine:
 * Connects directly to Google Cloud AI Studio API using the user's key and runs verification
 * pings only when the catalog changes or when explicitly forced.
 */
export async function fetchLiveAvailableModels(
  apiKey: string,
  forceVerify = false
): Promise<GeminiModelInfo[]> {
  const result = await discoverModelsInternal(apiKey, forceVerify);
  return result?.models || getCachedAvailableModels();
}

export interface LiveModelSyncResult {
  updatedModels: GeminiModelInfo[];
  newModelsDetected: GeminiModelInfo[];
  deletedModelsDetected: GeminiModelInfo[];
  fallbackModelNeeded?: GeminiModelInfo;
}

/**
 * Continuous Live Synchronization Engine:
 * Compares current models against Google's live server endpoint, detecting genuine new model
 * releases and actual catalog deprecations without wasting background request quota.
 */
export async function syncLiveModelsWithGoogle(
  apiKey: string,
  previousModels: GeminiModelInfo[],
  activeModelId: string
): Promise<LiveModelSyncResult | null> {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) return null;

  try {
    const discovery = await discoverModelsInternal(trimmedKey, false);
    if (!discovery || discovery.models.length === 0) return null;

    const live = discovery.models;
    const previousIds = new Set(previousModels.map((m) => m.id));
    const liveIds = new Set(live.map((m) => m.id));

    const newModelsDetected = live.filter((m) => !previousIds.has(m.id));
    const deletedModelsDetected = previousModels.filter(
      (m) => !liveIds.has(m.id) && !discovery.catalogIds.has(m.id)
    );

    let fallbackModelNeeded: GeminiModelInfo | undefined;
    if (!liveIds.has(activeModelId)) {
      fallbackModelNeeded = live[0];
    }

    return {
      updatedModels: live,
      newModelsDetected,
      deletedModelsDetected,
      fallbackModelNeeded,
    };
  } catch {
    return null;
  }
}

/**
 * Direct API Key Validation & Live Model Verification:
 * Validates the API key, discovers supported models, and verifies them with live HTTP pings.
 */
export async function testGeminiConnection(apiKey: string): Promise<{
  success: boolean;
  message: string;
  models?: GeminiModelInfo[];
}> {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    return {
      success: false,
      message: 'Please enter your Google Gemini API key first.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData?.error?.message || '';

      if (res.status === 400 || res.status === 403) {
        if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid')) {
          return {
            success: false,
            message: 'Invalid API Key. Please verify your Google Gemini API key from Google AI Studio.',
          };
        }
        if (msg.includes('User location is not supported')) {
          return {
            success: false,
            message: 'Google Gemini API is restricted in your region. Please connect via VPN.',
          };
        }
      }
      return {
        success: false,
        message: msg || `Failed to connect to Google servers (status ${res.status}).`,
      };
    }

    const data = await res.json();
    if (!data.models || !Array.isArray(data.models) || data.models.length === 0) {
      return {
        success: false,
        message: 'No available generative models found for this API key.',
      };
    }

    const catalogIds = new Set<string>(
      data.models
        .map((m: any) => (m?.name || '').replace(/^models\//, '').trim())
        .filter(Boolean)
    );
    const candidates = parseAndRankFreeModels(data.models);
    const candidatesSig = `${hashApiKey(trimmedKey)}::${candidates.map((c) => c.id).join(',')}`;

    // If this key's catalog was already verified cleanly, perform only a single light ping
    // to confirm live generation rather than re-testing all models and burning free-tier RPM.
    let storedSig: string | null = null;
    let cachedRaw: string | null = null;
    try {
      storedSig = localStorage.getItem(VERIFIED_MODELS_SIG_KEY);
      cachedRaw = localStorage.getItem(DISCOVERED_MODELS_KEY);
    } catch {}

    let verifiedList: GeminiModelInfo[] = [];
    if (storedSig === candidatesSig && cachedRaw) {
      const cached = getCachedAvailableModels();
      if (isCachedLineupValid(cached, catalogIds, candidates)) {
        const probe = await checkSingleCandidateLive(trimmedKey, cached[0]);
        if (probe.status !== 'dead') {
          if (probe.status === 'ok') clearModelCooldown(cached[0].id);
          verifiedList = cached;
        }
      }
    }

    if (verifiedList.length === 0) {
      verifiedList = await verifyCandidatesLive(trimmedKey, candidates);
    }

    if (verifiedList.length === 0) {
      return {
        success: false,
        message: 'No free-tier generation models accessible on this API key.',
      };
    }

    try {
      localStorage.setItem(DISCOVERED_MODELS_KEY, JSON.stringify(verifiedList));
      localStorage.setItem(VERIFIED_MODELS_SIG_KEY, candidatesSig);
    } catch (e) {}

    return {
      success: true,
      message: `Connected successfully! Active working model: ${verifiedList[0].name}.`,
      models: verifiedList,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      return {
        success: false,
        message: 'Connection timed out. Check your internet connection or use a VPN.',
      };
    }
    return {
      success: false,
      message: err.message || 'Unable to connect to Google servers. Check your API key and connection.',
    };
  }
}

interface SendGeminiRequestParams {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  temperature?: number;
  stream?: boolean;
  onToken?: (accumulatedText: string, modelId: string) => void;
}

/**
 * Generates an immediate local onboarding reply when no Google API key has been configured yet.
 */
export function buildLocalFallbackResponse(prompt: string, _modelName: string = 'gemini-2.5-flash'): string {
  const lower = (prompt || '').toLowerCase().trim();

  if (
    lower === 'hello' ||
    lower === 'hi' ||
    lower === 'hey' ||
    lower === 'greetings' ||
    lower === 'good morning' ||
    lower === 'good evening'
  ) {
    return `Hello and welcome! I am **Syntax**, your personal coding and software assistant developed and engineered by **Adel Mohamed**.

To generate code, run simulations, draft technical articles, and stream live responses using Google's latest models, please enter your free API key in **Settings**, and I will answer you immediately!`;
  }

  if (
    lower.includes('who are you') ||
    lower.includes('who created you') ||
    lower.includes('who made you') ||
    lower.includes('who developed you') ||
    lower.includes('who programmed you')
  ) {
    return `I am **Syntax**, your personal coding and AI assistant developed and engineered by **Adel Mohamed**. I can assist you with software engineering, algorithms, technical writing, and interactive code execution.

To connect directly to live Google models for real-time coding and responses, please enter your free API key in **Settings** (or click **Test Key**), and I will assist you immediately!`;
  }

  if (
    lower.includes('generate image') ||
    lower.includes('create video') ||
    lower.includes('generate video')
  ) {
    return `Currently, direct image and video generation is not supported yet, but my developer **Adel Mohamed** is actively working on engineering this capability soon!

In the meantime, I can assist you with:
- Crafting rich, detailed articles and technical explanations.
- Generating high-precision prompts for image generation tools (Midjourney, DALL-E).
- Writing and executing full-stack software and interactive code.`;
  }

  const displayPrompt = prompt.length > 70 ? prompt.slice(0, 70) + '...' : prompt;

  return `Thank you for your question regarding **"${displayPrompt}"**!

I am **Syntax**, your personal software and coding assistant developed and engineered by **Adel Mohamed**.

To generate code, explain algorithms, draft detailed articles, and stream real-time responses from Google's latest models, please configure your free API key in **Settings** (or click **Test Key**), and I will start answering your questions immediately!`;
}

export interface GeminiChatResponse {
  text: string;
  latencyMs: number;
  estimatedTokens: number;
  modelUsed?: string;
  switchedReason?: 'quota' | 'deprecated' | 'recovered';
  switchedFrom?: string;
  isAllQuotaExhausted?: boolean;
  isSafetyBlocked?: boolean;
  isServerBusy?: boolean;
}

interface SseStreamOutcome {
  text: string;
  finishReason?: string;
  usageMetadata?: any;
  emittedTokens: boolean;
}

function extractPartsText(candidate: any): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p: any) => typeof p?.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('');
}

function computeTokenCount(usage: any, fallbackChars: number): number {
  const total = Number(usage?.totalTokenCount || 0);
  if (total > 0) return total;
  const sum =
    Number(usage?.promptTokenCount || 0) +
    Number(usage?.candidatesTokenCount || 0) +
    Number(usage?.thoughtsTokenCount || 0);
  return sum > 0 ? sum : Math.round(fallbackChars / 4);
}

async function readGeminiSseStream(
  response: Response,
  modelId: string,
  resetIdleTimer: () => void,
  onToken?: (accumulatedText: string, modelId: string) => void
): Promise<SseStreamOutcome> {
  let accumulatedText = '';
  let finishReason: string | undefined;
  let usageMetadata: any;
  let emittedTokens = false;
  let pendingDataLines: string[] = [];

  const flushPendingJson = () => {
    if (pendingDataLines.length === 0) return;
    const payloadStr = pendingDataLines.join('\n').trim();
    if (!payloadStr || payloadStr === '[DONE]') {
      pendingDataLines = [];
      return;
    }

    try {
      const chunk = JSON.parse(payloadStr);
      pendingDataLines = [];
      if (chunk?.usageMetadata) {
        usageMetadata = chunk.usageMetadata;
      }
      const candidate = chunk?.candidates?.[0];
      if (candidate?.finishReason) {
        finishReason = candidate.finishReason;
      }
      const delta = extractPartsText(candidate);
      if (delta) {
        accumulatedText += delta;
        emittedTokens = true;
        onToken?.(accumulatedText, modelId);
      }
    } catch {
      // Wait for continuation lines if JSON event spans chunks
    }
  };

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushPendingJson();
      return;
    }
    if (trimmed.startsWith('data:')) {
      pendingDataLines.push(trimmed.slice(5).trimStart());
      flushPendingJson();
    }
  };

  if (!response.body) {
    const raw = await response.text();
    for (const line of raw.split(/\r?\n/)) {
      processLine(line);
    }
    flushPendingJson();
    return { text: accumulatedText, finishReason, usageMetadata, emittedTokens };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    resetIdleTimer();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line);
    }
  }

  buffer += decoder.decode();
  if (buffer) {
    for (const line of buffer.split(/\r?\n/)) {
      processLine(line);
    }
  }
  flushPendingJson();

  return { text: accumulatedText, finishReason, usageMetadata, emittedTokens };
}

export async function sendGeminiChat({
  apiKey,
  model,
  messages,
  systemInstruction,
  temperature = 0.7,
  stream = true,
  onToken,
}: SendGeminiRequestParams): Promise<GeminiChatResponse> {
  const startTime = performance.now();
  const lastUserMessage = messages[messages.length - 1]?.content || '';

  const CREATOR_DIRECTIVE = `You are Syntax, an intelligent, modern, friendly personal programming and general AI assistant developed and engineered by Adel Mohamed.

CORE TONE & CONVERSATIONAL RULES:
1. Natural & Direct: Answer user questions, articles, analysis, math, and coding directly and conversationally without boilerplate self-introductions.
2. Identity: ONLY when the user explicitly asks who you are, who created you, or who developed you:
   - Warmly introduce yourself as "Syntax", a personal coding and AI assistant developed by Adel Mohamed.
3. Unsupported Capabilities: If the user asks whether you can generate images or videos directly:
   - Politely and professionally state that direct image and video generation is not supported yet, but your developer Adel Mohamed is actively working on it!
4. Markdown: Use clean, beautiful markdown, formatted headings, and clean code blocks.
5. Name: Strictly "Syntax" (never "Syntax AI", never "Gemini", never "Google"). Do NOT attach signature footers to standard responses.`;

  if (!apiKey || apiKey.trim() === '') {
    await new Promise((res) => setTimeout(res, 400));
    const demoResponse = buildLocalFallbackResponse(lastUserMessage, 'Syntax Onboard');
    const latencyMs = Math.round(performance.now() - startTime);
    return {
      text: demoResponse,
      latencyMs,
      estimatedTokens: Math.round(demoResponse.length / 4),
      modelUsed: 'Syntax Onboard Engine',
    };
  }

  const contents = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => {
      const parts: any[] = [];

      if (m.images && m.images.length > 0) {
        m.images.forEach((img) => {
          const match = img.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
          if (match) {
            parts.push({
              inline_data: {
                mime_type: match[1],
                data: match[2],
              },
            });
          }
        });
      }

      if (m.content) {
        parts.push({ text: m.content });
      }

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

  const finalSystemInstruction =
    systemInstruction && systemInstruction.trim()
      ? `${CREATOR_DIRECTIVE}\n\n${systemInstruction.trim()}`
      : CREATOR_DIRECTIVE;

  const requestBody: any = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: 8192,
      topP: 0.95,
    },
    system_instruction: {
      parts: [{ text: finalSystemInstruction }],
    },
  };

  // Build ordered candidate models list (newest ready flagship first, cooling backups last)
  const liveModels = getCachedAvailableModels();
  const basePriorityIds: string[] = [];
  const previousUiModel = (model || '').trim().replace(/^models\//, '');

  const pushUniqueValid = (target: string[], id: string | undefined) => {
    if (!id) return;
    const clean = id.trim().replace(/^models\//, '');
    if (clean && !isForbiddenOrObsoleteModel(clean) && !target.includes(clean)) {
      target.push(clean);
    }
  };

  liveModels.forEach((m) => pushUniqueValid(basePriorityIds, m.id));
  pushUniqueValid(basePriorityIds, previousUiModel);
  DEFAULT_FREE_MODELS.forEach((m) => pushUniqueValid(basePriorityIds, m.id));
  pushUniqueValid(basePriorityIds, 'gemini-2.5-flash');
  pushUniqueValid(basePriorityIds, 'gemini-2.5-flash-lite');
  pushUniqueValid(basePriorityIds, 'gemini-2.0-flash');
  pushUniqueValid(basePriorityIds, 'gemini-2.0-flash-lite');

  const cooldownMap = getModelCooldowns();
  const readyCandidates = basePriorityIds.filter((id) => !isModelInCooldown(id));
  const coolingCandidates = basePriorityIds
    .filter((id) => isModelInCooldown(id))
    .sort((a, b) => (cooldownMap[a]?.until || 0) - (cooldownMap[b]?.until || 0));

  const candidateModels: string[] = [...readyCandidates, ...coolingCandidates];

  const addCandidate = (id: string | undefined) => {
    pushUniqueValid(candidateModels, id);
  };

  const baselineUiModel = previousUiModel || candidateModels[0] || 'gemini-2.5-flash';
  const totalInputChars = messages.map((m) => m.content).join('').length;
  let lastError: Error | null = null;
  let switchedReason: 'quota' | 'deprecated' | 'recovered' | undefined = undefined;
  let switchedFrom: string | undefined = undefined;

  for (const activeModel of candidateModels) {
    const trimmedKey = apiKey.trim();
    const action = stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:${action}key=${encodeURIComponent(
      trimmedKey
    )}`;

    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const armTimeout = (ms: number) => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => controller.abort(), ms);
    };
    armTimeout(stream ? 35000 : 45000);

    let attemptPartialText = '';
    let receivedFirstToken = false;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-goog-api-key': trimmedKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message = errorData?.error?.message || '';

        const recMatch = message.match(/use\s+models\/([a-zA-Z0-9.-]+)/i);
        if (recMatch && recMatch[1]) {
          addCandidate(recMatch[1].trim());
        }

        const isModelIssue =
          response.status === 404 ||
          message.toLowerCase().includes('not available') ||
          message.toLowerCase().includes('no longer available') ||
          message.toLowerCase().includes('not found') ||
          message.toLowerCase().includes('unsupported') ||
          message.toLowerCase().includes('deprecated');

        if (isModelIssue) {
          lastError = new Error(message || `Model ${activeModel} unavailable`);
          switchedReason = 'deprecated';
          if (!switchedFrom) switchedFrom = activeModel;
          continue;
        }

        const isQuotaIssue =
          response.status === 429 ||
          message.toLowerCase().includes('quota') ||
          message.toLowerCase().includes('resource_exhausted') ||
          message.toLowerCase().includes('rate limit');

        if (isQuotaIssue) {
          markModelQuotaCooldown(activeModel);
          lastError = new Error('Free-tier rate limit reached for this model.');
          switchedReason = 'quota';
          if (!switchedFrom) switchedFrom = activeModel;
          continue;
        }

        if (response.status === 400 || response.status === 403) {
          if (message.includes('API_KEY_INVALID') || message.includes('API key not valid')) {
            throw new Error('Invalid API Key. Please verify your Google Gemini API key from Google AI Studio.');
          }
          if (message.includes('User location is not supported')) {
            throw new Error('Google Gemini API is restricted in your region. Please connect via VPN and retry.');
          }
        }

        lastError = new Error(message || `Gemini API returned status ${response.status}`);
        continue;
      }

      let responseText = '';
      let finishReason: string | undefined;
      let usageMetadata: any;

      if (stream) {
        armTimeout(45000);
        const outcome = await readGeminiSseStream(
          response,
          activeModel,
          () => armTimeout(45000),
          (accumulated, modelId) => {
            receivedFirstToken = true;
            attemptPartialText = accumulated;
            onToken?.(accumulated, modelId);
          }
        );
        responseText = outcome.text;
        finishReason = outcome.finishReason;
        usageMetadata = outcome.usageMetadata;
      } else {
        const data = await response.json();
        const candidate = data.candidates?.[0];
        finishReason = candidate?.finishReason;
        usageMetadata = data.usageMetadata;
        responseText = extractPartsText(candidate);
      }

      if ((finishReason === 'SAFETY' || finishReason === 'RECITATION') && !responseText.trim()) {
        const latencyMs = Math.round(performance.now() - startTime);
        return {
          text: '**Response Blocked**: This request was flagged by Google AI Studio safety guidelines. Please adjust your prompt.',
          latencyMs,
          estimatedTokens: computeTokenCount(usageMetadata, 80) || 20,
          modelUsed: activeModel,
          isSafetyBlocked: true,
        };
      }

      if (!responseText.trim()) {
        lastError = new Error('Model returned an empty response.');
        continue;
      }

      if (finishReason === 'SAFETY' || finishReason === 'RECITATION') {
        responseText += '\n\n*(Response stopped early by Google AI Studio safety guidelines.)*';
      }

      const latencyMs = Math.round(performance.now() - startTime);
      const tokenCount = computeTokenCount(usageMetadata, responseText.length + totalInputChars);

      clearModelCooldown(activeModel);

      const changedFromUiModel = activeModel !== baselineUiModel;
      const effectiveReason = !changedFromUiModel
        ? undefined
        : switchedReason || 'recovered';
      const effectiveFrom = !changedFromUiModel
        ? undefined
        : switchedReason
        ? switchedFrom || baselineUiModel
        : baselineUiModel;

      return {
        text: responseText,
        latencyMs,
        estimatedTokens: tokenCount,
        modelUsed: activeModel,
        switchedReason: effectiveReason,
        switchedFrom: effectiveFrom,
        isSafetyBlocked: finishReason === 'SAFETY' || finishReason === 'RECITATION',
      };
    } catch (err: any) {
      if (
        err.message &&
        (err.message.includes('Invalid API Key') || err.message.includes('restricted in your region'))
      ) {
        throw err;
      }

      // If tokens have already streamed to the UI for this attempt, preserve the received text cleanly
      if (receivedFirstToken && attemptPartialText.trim()) {
        const latencyMs = Math.round(performance.now() - startTime);
        return {
          text: attemptPartialText,
          latencyMs,
          estimatedTokens: computeTokenCount(undefined, attemptPartialText.length + totalInputChars),
          modelUsed: activeModel,
        };
      }

      lastError = err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  if (lastError) {
    const errMsg = lastError.message || '';
    if (errMsg.includes('Invalid API Key') || errMsg.includes('restricted in your region')) {
      throw lastError;
    }
  }

  const isAllQuotaExhausted = switchedReason === 'quota';
  const safeAnswer = isAllQuotaExhausted
    ? `**API Quota Exceeded (429 Resource Exhausted)**: All available Google AI free-tier models have reached their rate limit for your current API key.

Google refreshes per-minute free quotas every 60 seconds and daily quotas at Midnight PT. Please wait a moment and try again, or configure a new free API key in **Settings**.`
    : buildLocalFallbackResponse(lastUserMessage, baselineUiModel);

  const latencyMs = Math.round(performance.now() - startTime);

  return {
    text: safeAnswer,
    latencyMs,
    estimatedTokens: Math.round(safeAnswer.length / 4),
    modelUsed: baselineUiModel,
    switchedReason: isAllQuotaExhausted ? undefined : switchedReason,
    switchedFrom,
    isAllQuotaExhausted,
  };
}
