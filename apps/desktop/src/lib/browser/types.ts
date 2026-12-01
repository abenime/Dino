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
/** Shown to the user as "Allow {kind}?". Linux also sends phrases such as "camera and microphone". */
export type PermissionKind = string;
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
  /** Why the page could not be shown. Never saved. */
  error?: string;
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

export interface ScreenRequest {
  id: string;
  origin: string;
  sources: { id: string; name: string; thumbnail: string }[];
}

export interface LoginRequest {
  id: string;
  host: string;
  isProxy: boolean;
  secure: boolean;
}

export interface PageMenu {
  id: string;
  items: { id: string; label: string; divider?: boolean }[];
  x: number;
  y: number;
}

export interface FindState {
  tabId: string;
  current: number;
  total: number;
}

export type PageAction = 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'print' | 'save-page' | 'devtools';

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
  screenRequest: ScreenRequest | null;
  loginRequest: LoginRequest | null;
  pageMenu: PageMenu | null;
  find: FindState | null;
  /** Recently closed addresses, newest last. Private tabs are never added. */
  closedUrls: string[];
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
  | { type: 'navigation-failed'; tabId: string; url: string; reason: string; showPage?: boolean }
  | { type: 'tab-focused'; tabId: string }
  | { type: 'title-changed'; tabId: string; title: string }
  | { type: 'permission-requested'; request: PermissionRequest }
  | { type: 'download-created'; download: DownloadRecord }
  | { type: 'download-progress'; downloadId: string; receivedBytes: number; totalBytes?: number }
  | { type: 'download-updated'; downloadId: string; status: 'downloading' | 'complete' | 'cancelled' | 'failed'; error?: string }
  | { type: 'blocked'; tabId: string; count: number }
  | { type: 'renderer-failed'; tabId: string; reason: string }
  // The rest are sent only by the Linux app.
  | { type: 'navigation-state'; tabId: string; canGoBack: boolean; canGoForward: boolean }
  | { type: 'url-changed'; tabId: string; url: string }
  | { type: 'loading-stopped'; tabId: string }
  | { type: 'open-tab'; url: string; isPrivate: boolean; background: boolean }
  | { type: 'popup-blocked'; tabId: string }
  | { type: 'permission-closed'; requestId: string }
  | { type: 'screen-requested'; request: ScreenRequest }
  | { type: 'screen-closed'; requestId: string }
  | { type: 'login-requested'; request: LoginRequest }
  | { type: 'login-closed'; requestId: string }
  | { type: 'page-menu'; tabId: string; menuId: string; items: PageMenu['items']; x: number; y: number }
  | { type: 'find-result'; tabId: string; current: number; total: number }
  | { type: 'zoom-changed'; tabId: string; percent: number }
  | { type: 'shortcut'; tabId: string; key: string; code: string; ctrl: boolean; shift: boolean; alt: boolean }
  | { type: 'close-requested' };
