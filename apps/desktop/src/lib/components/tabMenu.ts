import { findSplit } from '../browser/splits';
import type { BrowserState } from '../browser/types';
import { browserStore } from '../stores/browser';

export interface PopupEntry {
  label: string;
  divider?: boolean;
  action: () => void;
}

export interface Popup {
  label: string;
  entries: PopupEntry[];
  x: number;
  y: number;
}

/** Actions for a split, used by its tabs, its panes, and the address bar button. */
export function splitMenuEntries(tabId: string, state: BrowserState): PopupEntry[] {
  const split = findSplit(state.splits, tabId);
  if (!split) return [];
  return [
    { label: 'Separate tabs', action: () => browserStore.separateSplit(tabId) },
    { label: 'Swap sides', action: () => browserStore.swapSplit(tabId) },
    { label: 'Close left tab', divider: true, action: () => browserStore.closeTab(split.leftId) },
    { label: 'Close right tab', action: () => browserStore.closeTab(split.rightId) },
    { label: 'Close both tabs', action: () => browserStore.closeSplit(tabId) },
  ];
}

export function tabMenuEntries(tabId: string, state: BrowserState): PopupEntry[] {
  const split = splitMenuEntries(tabId, state);
  if (split.length) return split;
  return [
    { label: 'New tab', action: () => { browserStore.newTab(); } },
    { label: 'Split view', action: () => browserStore.openSplitPicker(tabId) },
    { label: 'Close tab', divider: true, action: () => browserStore.closeTab(tabId) },
  ];
}
