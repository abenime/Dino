import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computeWebviewLayout, splitRect } from './geometry';


describe('split geometry', () => {
  it('preserves available width and never overlaps panes', () => {
    fc.assert(fc.property(
      fc.integer({ min: 600, max: 5000 }),
      fc.integer({ min: 200, max: 3000 }),
      fc.double({ min: -5, max: 5, noNaN: true }),
      (width, height, ratio) => {
        const [left, right] = splitRect({ x: 11, y: 17, width, height }, ratio);
        expect(left.width).toBeGreaterThanOrEqual(280);
        expect(right.width).toBeGreaterThanOrEqual(280);
        expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
        expect(left.width + right.width + (right.x - left.x - left.width)).toBe(width);
        expect(left.height).toBe(height);
        expect(right.height).toBe(height);
      },
    ));
  });

  it('hides every requested native surface while a shell overlay is open', () => {
    const layout = computeWebviewLayout({ x: 0, y: 100, width: 1200, height: 700 }, 'one', 'two', 0.5, true);
    expect(layout).toHaveLength(2);
    expect(layout.every((item) => !item.visible)).toBe(true);
  });
});
