import type { SharedDinosaurId, SharedThemeId } from '../generated/shared-contracts';

export const LOCAL_NEW_TAB_URL = 'dino://newtab';
export const LOCAL_OFFLINE_URL = 'dino://offline';

/** Built-in pages that open in a normal tab. Keep in step with LOCAL_PAGES in browser_manager.rs. */
export const INTERNAL_PAGES = {
  'dino://settings': 'Settings',
  'dino://history': 'History',
  'dino://bookmarks': 'Bookmarks',
  'dino://downloads': 'Downloads',
} as const;
export type InternalUrl = keyof typeof INTERNAL_PAGES;

export function isInternalUrl(url: string): url is InternalUrl {
  return Object.hasOwn(INTERNAL_PAGES, url);
}

/** Title for a page Dino draws itself, or null for a website. */
export function localPageTitle(url: string): string | null {
  if (url === LOCAL_NEW_TAB_URL) return 'New tab';
  return isInternalUrl(url) ? INTERNAL_PAGES[url] : null;
}

export type ThemeId = SharedThemeId;
export type DinoId = SharedDinosaurId;
export type SearchEngineId = 'google' | 'duckduckgo' | 'brave' | 'bing';
export type TabLifecycle = 'active' | 'background' | 'sleeping' | 'discarded';
export type PanelId = 'menu' | null;
export type DownloadStatus = 'pending' | 'awaiting-confirmation' | 'downloading' | 'complete' | 'cancelled' | 'failed';
export type PermissionKind = 'camera' | 'microphone' | 'location' | 'notifications' | 'clipboard' | 'midi';
export type PermissionDecision = 'allow-once' | 'deny';

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  favicon?: string;
  isPrivate: boolean;
  isPinned: boolean;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  lifecycle: TabLifecycle;
  createdAt: number;
  lastActiveAt: number;
  lastBackgroundedAt?: number;
  zoom: number;
  blockedCount: number;
}

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface DownloadRecord {
  id: string;
  tabId: string;
  url: string;
  fileName: string;
  isPrivate: boolean;
  destination?: string;
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes?: number;
  createdAt: number;
  error?: string;
}

export interface PermissionRequest {
  id: string;
  tabId: string;
  origin: string;
  kind: PermissionKind;
  requestedAt: number;
}

export interface BrowserSettings {
  themeId: ThemeId;
  dinoId: DinoId;
  searchEngine: SearchEngineId;
  homepage: string;
  reducedMotion: boolean;
  muted: boolean;
  blockingEnabled: boolean;
  sleepAfterMinutes: number;
  restoreSession: boolean;
  showFavorites: boolean;
}

/** Two tabs shown side by side whenever either one is active. */
export interface SplitPair {
  leftId: string;
  rightId: string;
  /** Share of the width given to the left tab. */
  ratio: number;
}

export interface BrowserSnapshot {
  schemaVersion: 2;
  onboardingComplete: boolean;
  settings: BrowserSettings;
  tabs: BrowserTab[];
  activeTabId: string;
  bookmarks: Bookmark[];
  history: HistoryEntry[];
  downloads: DownloadRecord[];
  splits: SplitPair[];
}

export interface BrowserState extends BrowserSnapshot {
  hydrated: boolean;
  panel: PanelId;
  paletteOpen: boolean;
  /** Tab that is waiting for the user to choose its split partner. */
  splitPickerTabId: string | null;
  permissionRequest: PermissionRequest | null;
  statusMessage: string;
  replayNonce: number;
}

export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor?: number;
}

export interface WebviewGeometry {
  tabId: string;
  rect: ViewportRect;
  visible: boolean;
}

export type BrowserEvent =
  | { type: 'navigation-started'; tabId: string; url: string }
  | { type: 'navigation-completed'; tabId: string; url: string; title?: string }
  | { type: 'navigation-failed'; tabId: string; url: string; reason: string }
  | { type: 'tab-focused'; tabId: string }
  | { type: 'title-changed'; tabId: string; title: string }
  | { type: 'permission-requested'; request: PermissionRequest }
  | { type: 'download-created'; download: DownloadRecord }
  | { type: 'download-progress'; downloadId: string; receivedBytes: number; totalBytes?: number }
  | { type: 'download-updated'; downloadId: string; status: 'downloading' | 'complete' | 'failed'; error?: string }
  | { type: 'blocked'; tabId: string; count: number }
  | { type: 'renderer-failed'; tabId: string; reason: string };
