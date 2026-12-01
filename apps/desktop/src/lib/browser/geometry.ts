import { clampRatio } from './splits';
import type { WebviewGeometry } from './types';

const MIN_PANE_WIDTH = 280;

/** Keeps both panes usable while the divider is dragged. */
export function clampSplitRatio(ratio: number, width: number): number {
  if (!Number.isFinite(ratio) || width <= MIN_PANE_WIDTH * 2) return 0.5;
  const min = MIN_PANE_WIDTH / width;
  return clampRatio(Math.min(1 - min, Math.max(min, ratio)));
}

export interface MeasuredPane {
  tabId: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Rounds shared edges the same way, so native pages line up with the panes drawn around them. */
export function paneLayout(panes: readonly MeasuredPane[], hidden: boolean): WebviewGeometry[] {
  return panes.map(({ tabId, left, top, right, bottom }) => {
    const x = Math.round(left);
    const y = Math.round(top);
    const width = Math.round(right) - x;
    const height = Math.round(bottom) - y;
    return {
      tabId,
      rect: { x, y, width: Math.max(1, width), height: Math.max(1, height) },
      visible: !hidden && width > 0 && height > 0,
    };
  });
}
