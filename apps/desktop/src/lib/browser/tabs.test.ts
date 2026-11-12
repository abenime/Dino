import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { closeTab, createTab, selectTabsToSleep } from './tabs';


describe('tab lifecycle', () => {
  it('always leaves one usable tab after closing', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 25 }), fc.integer({ min: 0, max: 24 }), (count, rawIndex) => {
      const tabs = Array.from({ length: count }, (_, index) => createTab({ id: `tab-${index}`, now: index, active: index === 0 }));
      const index = rawIndex % count;
      const result = closeTab({ tabs, activeTabId: tabs[0].id }, tabs[index].id, 100);
      expect(result.tabs.length).toBeGreaterThan(0);
      expect(result.tabs.some((tab) => tab.id === result.activeTabId)).toBe(true);
      expect(result.tabs.filter((tab) => tab.lifecycle === 'active')).toHaveLength(1);
    }));
  });

  it('never sleeps visible or pinned tabs', () => {
    const now = 1_000_000;
    const tabs = [
      { ...createTab({ id: 'tab-visible', now: 0 }), lifecycle: 'background' as const },
      { ...createTab({ id: 'tab-pinned', now: 0 }), lifecycle: 'background' as const, isPinned: true },
      { ...createTab({ id: 'tab-stale', now: 0 }), lifecycle: 'background' as const },
    ];
    const selected = selectTabsToSleep(tabs, new Set(['tab-visible']), now, 100, 5);
    expect(selected).toEqual(['tab-stale']);
  });

  it('enforces the live-tab budget from oldest to newest', () => {
    const tabs = Array.from({ length: 8 }, (_, index) => ({
      ...createTab({ id: `tab-${index}`, now: index, active: false }),
      lifecycle: 'background' as const,
      lastActiveAt: index,
    }));
    expect(selectTabsToSleep(tabs, new Set(['tab-7']), 100, 10_000, 5)).toEqual(['tab-0', 'tab-1', 'tab-2']);
  });
});
