import { describe, expect, it } from 'vitest';
import { arrangeSplitTabs, cleanSplits, splitCandidates, splitPartnerId, visibleTabIds } from './splits';
import { createTab } from './tabs';

const tabs = ['a', 'b', 'c', 'd'].map((id) => createTab({ id, now: 1 }));

describe('split pairs', () => {
  it('shows a tab with its partner from either side', () => {
    const splits = [{ leftId: 'a', rightId: 'c', ratio: 0.5 }];
    expect(splitPartnerId(splits, 'c')).toBe('a');
    expect(visibleTabIds(splits, 'a')).toEqual(['a', 'c']);
    expect(visibleTabIds(splits, 'b')).toEqual(['b']);
  });

  it('keeps pairs next to each other whichever way round they started', () => {
    expect(arrangeSplitTabs(tabs, [{ leftId: 'd', rightId: 'a', ratio: 0.5 }]).map((tab) => tab.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('offers only free tabs with matching privacy', () => {
    const mixed = [...tabs, createTab({ id: 'private', now: 1, isPrivate: true })];
    const splits = [{ leftId: 'c', rightId: 'd', ratio: 0.5 }];
    expect(splitCandidates(mixed, splits, 'a').map((tab) => tab.id)).toEqual(['b']);
    expect(splitCandidates(mixed, splits, 'c')).toEqual([]);
  });

  it('drops broken, duplicate, and self-paired saved splits', () => {
    expect(cleanSplits([
      null,
      { leftId: 'a', rightId: 'a' },
      { leftId: 'a', rightId: 'gone' },
      { leftId: 'a', rightId: 'b', ratio: 9 },
      { leftId: 'b', rightId: 'c', ratio: 0.5 },
    ], tabs)).toEqual([{ leftId: 'a', rightId: 'b', ratio: 0.75 }]);
  });
});
