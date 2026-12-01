import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { clampSplitRatio, paneLayout } from './geometry';

describe('split geometry', () => {
  it('keeps both panes at a usable width', () => {
    fc.assert(fc.property(
      fc.integer({ min: 600, max: 5000 }),
      fc.double({ min: -5, max: 5, noNaN: true }),
      (width, requested) => {
        const ratio = clampSplitRatio(requested, width);
        expect(ratio * width).toBeGreaterThanOrEqual(280 - 1e-6);
        expect((1 - ratio) * width).toBeGreaterThanOrEqual(280 - 1e-6);
      },
    ));
  });

  it('never overlaps panes that share an edge', () => {
    fc.assert(fc.property(fc.double({ min: 10, max: 900, noNaN: true }), (edge) => {
      const [left, right] = paneLayout([
        { tabId: 'left', left: 0, top: 10.4, right: edge, bottom: 500 },
        { tabId: 'right', left: edge, top: 10.4, right: 1000, bottom: 500 },
      ], false);
      expect(left.rect.x + left.rect.width).toBe(right.rect.x);
      expect(left.visible && right.visible).toBe(true);
    }));
  });

  it('hides every native surface behind an overlay and keeps empty sizes valid', () => {
    const pane = { tabId: 'one', left: 0, top: 100, right: 1200, bottom: 800 };
    expect(paneLayout([pane], true)[0].visible).toBe(false);
    expect(paneLayout([{ ...pane, right: 0 }], false)[0]).toMatchObject({ visible: false, rect: { width: 1 } });
  });
});
