import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SHARED_TRACKER_POLICY, SHARED_TRACKER_VECTORS } from '../generated/shared-contracts';
import { DEFAULT_TRACKER_ENTRIES, classifyTrackerUrl } from './blocking';

describe('shared tracker hostname policy', () => {
  it('uses the canonical bounded 18-domain starter policy', () => {
    expect(DEFAULT_TRACKER_ENTRIES).toHaveLength(18);
    expect(DEFAULT_TRACKER_ENTRIES.map((entry) => entry.domain)).toEqual(
      SHARED_TRACKER_POLICY.entries.map((entry) => entry.domain),
    );
    expect(DEFAULT_TRACKER_ENTRIES.every((entry) => entry.includeSubdomains)).toBe(true);
  });

  for (const vector of SHARED_TRACKER_VECTORS.vectors) {
    it(vector.name, () => {
      expect(classifyTrackerUrl(vector.url)).toEqual(vector.expected);
    });
  }

  it('never throws for arbitrary request strings', () => {
    fc.assert(fc.property(fc.string({ maxLength: 500 }), (input) => {
      expect(() => classifyTrackerUrl(input)).not.toThrow();
    }));
  });
});
