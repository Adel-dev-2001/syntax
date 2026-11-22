import { describe, it, expect } from 'vitest';
import { detectModelTier, isEligibleModel, parseModelVersion, rankModels } from './modelCatalog';
import { resolveModelProfile } from './modelProfiles';
import { isForbiddenOrObsoleteModel, parseAndRankFreeModels } from '../geminiApi';

describe('modelCatalog eligibility, parsing, and ranking', () => {
  it('accepts multi-digit future Gemini versions without substring false positives', () => {
    expect(isEligibleModel('gemini-2.5-flash')).toBe(true);
    expect(isEligibleModel('gemini-2.5-flash-lite')).toBe(true);
    expect(isEligibleModel('gemini-3-flash')).toBe(true);
    expect(isEligibleModel('gemini-3.1-flash-lite')).toBe(true);
    expect(isEligibleModel('gemini-10.0-flash')).toBe(true);
    expect(isEligibleModel('gemini-11.0-flash')).toBe(true);
    expect(isEligibleModel('gemini-21.5-flash')).toBe(true);
    expect(isEligibleModel('gemini-100-flash')).toBe(true);
    expect(isEligibleModel('gemini-4-pro')).toBe(true);
    expect(isEligibleModel('gemini-4-spark')).toBe(true);
    expect(isEligibleModel('gemini-flash-latest')).toBe(true);
    expect(isEligibleModel('gemini-4-flash-001')).toBe(true);

    // Thin compatibility wrapper must agree
    expect(isForbiddenOrObsoleteModel('gemini-11.0-flash')).toBe(false);
    expect(isForbiddenOrObsoleteModel('gemini-21.5-flash')).toBe(false);
  });

  it('rejects old generation <2, non-gemini families, non-chat segments, and non-generateContent methods', () => {
    expect(isEligibleModel('gemini-1.5-flash')).toBe(false);
    expect(isEligibleModel('gemini-1.0-pro')).toBe(false);
    expect(isEligibleModel('gemini-2.5-flash-image')).toBe(false);
    expect(isEligibleModel('gemini-2.5-flash-preview-tts')).toBe(false);
    expect(isEligibleModel('gemini-2.5-flash-live')).toBe(false);
    expect(isEligibleModel('gemini-embedding-001')).toBe(false);
    expect(isEligibleModel('gemini-robotics-er-1.5-preview')).toBe(false);
    expect(isEligibleModel('gemini-2.5-computer-use-preview')).toBe(false);
    expect(isEligibleModel('gemini-3.5-transcribe')).toBe(false);
    expect(isEligibleModel('gemini-2.5-flash-native-audio-dialog')).toBe(false);
    expect(isEligibleModel('gemma-3-27b-it')).toBe(false);
    expect(
      isEligibleModel({
        name: 'models/gemini-3-flash',
        supportedGenerationMethods: ['embedContent'],
      })
    ).toBe(false);
  });

  it('parses only leading ^gemini-<version>- numbers and returns null when missing', () => {
    expect(parseModelVersion('gemini-11.2-flash')).toEqual({
      major: 11,
      minor: 2,
      patch: 0,
    });
    expect(parseModelVersion('gemini-2.10.3-pro')).toEqual({
      major: 2,
      minor: 10,
      patch: 3,
    });
    expect(parseModelVersion('gemini-flash-lite-latest-0925')).toBeNull();
    expect(parseModelVersion('gemini-flash-exp-0827')).toBeNull();
    expect(parseModelVersion('gemini-flash-latest')).toBeNull();
  });

  it('ranks numeric versions desc, keeps Pro/unknown tiers, deduplicates snapshots only when alias exists, and puts -latest last', () => {
    const rawCatalog = [
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-2.9-flash',
      'gemini-2.10-flash',
      'gemini-3-flash',
      'gemini-4-flash',
      'gemini-4-flash-lite',
      'gemini-4-pro',
      'gemini-4-spark',
      'gemini-11.0-flash',
      'gemini-2.0-flash',
      'gemini-2.0-flash-001',
      'gemini-4-flash-001',
      'gemini-5-flash-001',
      'gemini-flash-latest',
      'gemini-flash-lite-latest-0925',
      'gemini-flash-exp-0827',
    ].map((id) => ({
      name: `models/${id}`,
      displayName: id,
      supportedGenerationMethods: ['generateContent'],
      inputTokenLimit: 1_048_576,
    }));

    const rankedIds = rankModels(rawCatalog).map((m) => m.id);
    expect(rankedIds).toEqual(parseAndRankFreeModels(rawCatalog).map((m) => m.id));

    expect(rankedIds[0]).toBe('gemini-11.0-flash');
    expect(rankedIds).toContain('gemini-4-pro');
    expect(rankedIds).toContain('gemini-4-spark');

    // Deduplicated when alias exists; retained when no alias exists
    expect(rankedIds).toContain('gemini-2.0-flash');
    expect(rankedIds).not.toContain('gemini-2.0-flash-001');
    expect(rankedIds).not.toContain('gemini-4-flash-001');
    expect(rankedIds).toContain('gemini-5-flash-001');

    // Numeric component ordering (2.10 > 2.9)
    expect(rankedIds.indexOf('gemini-2.10-flash')).toBeLessThan(
      rankedIds.indexOf('gemini-2.9-flash')
    );

    // Tier priority within same version: pro < flash < flash-lite < unknown
    expect(rankedIds.indexOf('gemini-4-pro')).toBeLessThan(rankedIds.indexOf('gemini-4-flash'));
    expect(rankedIds.indexOf('gemini-4-flash')).toBeLessThan(
      rankedIds.indexOf('gemini-4-flash-lite')
    );
    expect(rankedIds.indexOf('gemini-4-flash-lite')).toBeLessThan(
      rankedIds.indexOf('gemini-4-spark')
    );

    // -latest and unversioned date snapshots never precede versioned models
    expect(rankedIds.indexOf('gemini-2.5-flash')).toBeLessThan(
      rankedIds.indexOf('gemini-flash-latest')
    );
    expect(rankedIds.indexOf('gemini-2.5-flash')).toBeLessThan(
      rankedIds.indexOf('gemini-flash-lite-latest-0925')
    );
    expect(rankedIds.indexOf('gemini-2.5-flash')).toBeLessThan(
      rankedIds.indexOf('gemini-flash-exp-0827')
    );
  });

  it('classifies Gemini 4 Hydrogen, Gemini 3.8 Flash, and Gemini 3.7 Flash explicitly (never unknown), ranks by capability, and discloses 3.7 routing', () => {
    expect(detectModelTier('gemini-4-hydrogen')).toBe('hydrogen');
    expect(detectModelTier('gemini-4-carbon')).toBe('frontier');
    expect(detectModelTier('gemini-4-argon')).toBe('frontier');
    expect(detectModelTier('gemini-4-neon')).toBe('frontier');
    expect(detectModelTier('gemini-3.8-flash')).toBe('flash');
    expect(detectModelTier('gemini-3.7-flash')).toBe('flash');
    expect(detectModelTier('gemini-3.5-flash-lite')).toBe('flash-lite');

    // Intentional alphabetical scramble to prove ranking uses capability scores, not alphabetical order
    const raw = [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-4-argon',
      'gemini-4-carbon',
    ].map((id) => ({
      name: `models/${id}`,
      displayName: id,
      supportedGenerationMethods: ['generateContent', 'streamGenerateContent'],
      inputTokenLimit: 1_048_576,
      outputTokenLimit: 65_536,
    }));

    const ranked = rankModels(raw);
    expect(ranked.map((m) => m.id)).toEqual([
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.5-flash-lite',
    ]);

    // Gemini 3.7 Flash is preserved with its exact ID and explicit Google backend routing notice
    const flash37 = ranked.find((m) => m.id === 'gemini-3.7-flash');
    expect(flash37).toBeDefined();
    expect(flash37?.tier).toBe('flash');
    expect(flash37?.routedToModelId).toBe('gemini-3.8-flash');
    expect(flash37?.routingNotice).toMatch(/Gemini 3\.8 Flash/i);
    expect(flash37?.maxOutputTokens).toBe(65_536);

    // Per-model timeout & capability profiles reflect reasoning headroom
    const hydrogenProfile = resolveModelProfile('gemini-4-hydrogen', {
      major: 4,
      minor: 0,
      patch: 0,
    });
    const liteProfile = resolveModelProfile('gemini-3.5-flash-lite', {
      major: 3,
      minor: 5,
      patch: 0,
    });
    expect(hydrogenProfile.timeouts.firstTokenTimeoutMs).toBeGreaterThanOrEqual(90_000);
    expect(hydrogenProfile.supportsTemperature).toBe(false);
    expect(hydrogenProfile.defaultMaxOutputTokens).toBe(65_536);
    expect(liteProfile.supportsTemperature).toBe(true);
    expect(liteProfile.timeouts.firstTokenTimeoutMs).toBeLessThan(
      hydrogenProfile.timeouts.firstTokenTimeoutMs
    );
  });
});
