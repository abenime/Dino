import type { ViewportRect, WebviewGeometry } from './types';

const MIN_PANE_WIDTH = 280;
const SPLIT_GAP = 6;

export function clampSplitRatio(ratio: number, width: number): number {
  if (!Number.isFinite(ratio) || width <= MIN_PANE_WIDTH * 2 + SPLIT_GAP) return 0.5;
  const usableWidth = width - SPLIT_GAP;
  const min = MIN_PANE_WIDTH / usableWidth;
  return Math.min(1 - min, Math.max(min, ratio));
}

export function splitRect(rect: ViewportRect, ratio: number): [ViewportRect, ViewportRect] {
  const safeWidth = Math.max(0, rect.width);
  const safeHeight = Math.max(0, rect.height);
  const gap = safeWidth >= MIN_PANE_WIDTH * 2 + SPLIT_GAP ? SPLIT_GAP : 0;
  const usable = Math.max(0, safeWidth - gap);
  const safeRatio = clampSplitRatio(ratio, safeWidth);
  const leftWidth = Math.round(usable * safeRatio);
  const rightWidth = usable - leftWidth;

  return [
    { x: rect.x, y: rect.y, width: leftWidth, height: safeHeight },
    { x: rect.x + leftWidth + gap, y: rect.y, width: rightWidth, height: safeHeight },
  ];
}

export function computeWebviewLayout(
  contentRect: ViewportRect,
  primaryTabId: string,
  secondaryTabId: string | null,
  splitRatio: number,
  hidden: boolean,
): WebviewGeometry[] {
  if (hidden || contentRect.width <= 0 || contentRect.height <= 0) {
    return [
      { tabId: primaryTabId, rect: contentRect, visible: false },
      ...(secondaryTabId ? [{ tabId: secondaryTabId, rect: contentRect, visible: false }] : []),
    ];
  }

  if (!secondaryTabId || secondaryTabId === primaryTabId) {
    return [{ tabId: primaryTabId, rect: contentRect, visible: true }];
  }

  const [primaryRect, secondaryRect] = splitRect(contentRect, splitRatio);
  return [
    { tabId: primaryTabId, rect: primaryRect, visible: true },
    { tabId: secondaryTabId, rect: secondaryRect, visible: true },
  ];
}
