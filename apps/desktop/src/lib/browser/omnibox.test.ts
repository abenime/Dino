import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SHARED_OMNIBOX_VECTORS } from '../generated/shared-contracts';
import { resolveOmniboxInput, routeOmnibox } from './omnibox';

describe('omnibox shared contract', () => {
  for (const vector of SHARED_OMNIBOX_VECTORS.vectors) {
    it(vector.name, () => {
      expect(routeOmnibox(vector.input, SHARED_OMNIBOX_VECTORS.fixtureSearchTemplate)).toEqual(vector.expected);
    });
  }

  it('uses the selected provider without changing classification', () => {
    expect(resolveOmniboxInput('feathered dinosaurs', 'google')).toMatchObject({
      kind: 'search',
      url: 'https://www.google.com/search?q=feathered%20dinosaurs',
    });
    expect(resolveOmniboxInput('feathered dinosaurs', 'brave')).toEqual({
      kind: 'search',
      query: 'feathered dinosaurs',
      url: 'https://search.brave.com/search?q=feathered%20dinosaurs',
    });
  });

  it('bounds input and handles malformed Unicode without throwing', () => {
    const malformed = String.fromCharCode(0xd800) + ' search';
    expect(() => resolveOmniboxInput(malformed, 'duckduckgo')).not.toThrow();
    expect(resolveOmniboxInput('x'.repeat(2049), 'duckduckgo')).toEqual({ kind: 'rejected', reason: 'too-long' });
  });

  it('always percent-encodes arbitrary plain-language searches', () => {
    fc.assert(fc.property(
      fc.string({ minLength: 1, maxLength: 120 }).filter((value) => {
        const trimmed = value.trim();
        return trimmed.length > 0
          && /\s/.test(trimmed)
          && !trimmed.includes(':')
          && !/[\u0000-\u001F\u007F]/.test(value);
      }),
      (query) => {
        const result = resolveOmniboxInput(query, 'bing');
        expect(result.kind).toBe('search');
        if (result.kind === 'search') expect(new URL(result.url).searchParams.get('q')).toBe(query.trim());
      },
    ));
  });
});
