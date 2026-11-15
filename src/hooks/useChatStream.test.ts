import { describe, it, expect } from 'vitest';
import { computeTypewriterStep } from './useChatStream';

describe('computeTypewriterStep smooth typewriter buffer cadence', () => {
  it('returns 0 when no characters remain', () => {
    expect(computeTypewriterStep(0, false)).toBe(0);
    expect(computeTypewriterStep(0, true)).toBe(0);
  });

  it('caps active-stream burst advancement smoothly instead of dumping whole SSE chunks at once', () => {
    expect(computeTypewriterStep(10, false)).toBe(1);
    expect(computeTypewriterStep(60, false)).toBe(3);
    expect(computeTypewriterStep(400, false)).toBe(6);
  });

  it('accelerates smoothly to finish draining trailing characters after SSE stream completes', () => {
    expect(computeTypewriterStep(12, true)).toBe(2);
    expect(computeTypewriterStep(200, true)).toBe(15);
    expect(computeTypewriterStep(2000, true)).toBe(18);
  });
});
