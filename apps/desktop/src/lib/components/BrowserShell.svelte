<script lang="ts">
  import { onMount } from 'svelte';
  import { computeWebviewLayout } from '../browser/geometry';
  import { LOCAL_NEW_TAB_URL, LOCAL_OFFLINE_URL, isInternalUrl, type BrowserState, type BrowserTab } from '../browser/types';
  import Runner from '../game/Runner.svelte';
  import { browserStore } from '../stores/browser';
  import AppMenu from './AppMenu.svelte';
  import BookmarksBar from './BookmarksBar.svelte';
  import BrowserPreview from './BrowserPreview.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import DownloadPrompt from './DownloadPrompt.svelte';
  import InternalPage from './InternalPage.svelte';
  import NewTab from './NewTab.svelte';
  import OfflinePage from './OfflinePage.svelte';
  import PermissionPrompt from './PermissionPrompt.svelte';
  import StatusToast from './StatusToast.svelte';
  import TabStrip from './TabStrip.svelte';
  import Toolbar from './Toolbar.svelte';
  import { closeWindow } from './windowClose';

  export let state: BrowserState;
  export let browserVisible: boolean;

  let contentArea: HTMLDivElement;
  let resizeObserver: ResizeObserver | undefined;
  let draggingSplit = false;
  let geometryFrame = 0;
  let playing = false;
  let playingOn = '';
  let lastTabId = '';

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0];
  $: secondaryTab = state.split.enabled
    ? state.tabs.find((tab) => tab.id === state.split.secondaryTabId) ?? null
    : null;
  $: visibleTabs = [activeTab, ...(secondaryTab && secondaryTab.id !== activeTab.id ? [secondaryTab] : [])].filter(Boolean) as BrowserTab[];
  $: pendingDownload = state.downloads.find((item) => item.status === 'awaiting-confirmation');
  $: overlayOpen = Boolean(state.panel || state.paletteOpen || state.permissionRequest || pendingDownload);
  $: pageKey = `${state.activeTabId}:${activeTab?.url}`;
  // Switching tabs, navigating, or replaying the awakening closes free play.
  $: if (playing && (!browserVisible || pageKey !== playingOn)) playing = false;
  $: if (state.activeTabId !== lastTabId) {
    lastTabId = state.activeTabId;
    releaseAddressBar();
  }
  // Native pages draw above this UI, so they must be hidden during the game.
  $: nativeOverlayHidden = !browserVisible || playing || overlayOpen;
  $: geometryDependency = `${state.activeTabId}:${state.split.enabled}:${state.split.secondaryTabId}:${state.split.ratio}:${nativeOverlayHidden}:${activeTab?.url}:${secondaryTab?.url}`;
  $: if (contentArea && state.hydrated) {
    geometryDependency;
    scheduleGeometry();
  }

  function toggleGame(): void {
    playing = !playing;
    playingOn = pageKey;
  }

  /** Leaves the address bar on a tab change, so Space can start the game on a new tab. */
  function releaseAddressBar(): void {
    if (typeof document === 'undefined') return;
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && focused.closest('.omnibox')) focused.blur();
  }

  /** Mouse clicks should not leave browser buttons holding Space. Keyboard clicks have detail 0. */
  function releaseClickedButton(event: MouseEvent): void {
    if (event.detail === 0 || !(event.target instanceof Element)) return;
    const button = event.target.closest('.tab-strip button, .toolbar button, .bookmarks-bar button');
    if (button instanceof HTMLElement) button.blur();
  }

  function canStartGame(event: KeyboardEvent): boolean {
    if (event.code !== 'Space' || event.repeat || event.defaultPrevented) return false;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
    if (!browserVisible || playing || overlayOpen || !activeTab || !['newtab', 'offline'].includes(page(activeTab))) return false;
    return !(event.target instanceof Element && event.target.closest('input, select, textarea, button, [role="button"]'));
  }

  function scheduleGeometry(): void {
    cancelAnimationFrame(geometryFrame);
    geometryFrame = requestAnimationFrame(syncGeometry);
  }

  function syncGeometry(): void {
    if (!contentArea || !activeTab) return;
    const rect = contentArea.getBoundingClientRect();
    const paneChrome = secondaryTab ? 24 : 0;
    const layout = computeWebviewLayout(
      {
        x: Math.round(rect.x),
        y: Math.round(rect.y + paneChrome),
        width: Math.round(rect.width),
        height: Math.max(0, Math.round(rect.height - paneChrome)),
      },
      activeTab.id,
      secondaryTab?.id ?? null,
      state.split.ratio,
      nativeOverlayHidden,
    );
    browserStore.syncGeometry(layout, nativeOverlayHidden);
  }

  function startSplitDrag(event: PointerEvent): void {
    if (!state.split.enabled) return;
    draggingSplit = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function moveSplit(event: PointerEvent): void {
    if (!draggingSplit || !contentArea) return;
    const rect = contentArea.getBoundingClientRect();
    browserStore.setSplitRatio((event.clientX - rect.left) / rect.width);
  }

  function stopSplitDrag(): void {
    draggingSplit = false;
  }

  function page(tab: BrowserTab): 'newtab' | 'offline' | 'internal' | 'remote' {
    if (tab.url === LOCAL_NEW_TAB_URL) return 'newtab';
    if (tab.url === LOCAL_OFFLINE_URL) return 'offline';
    if (isInternalUrl(tab.url)) return 'internal';
    return 'remote';
  }

  function keyboard(event: KeyboardEvent): void {
    if (canStartGame(event)) {
      event.preventDefault();
      toggleGame();
      return;
    }
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      window.dispatchEvent(new Event('dino:focus-omnibox'));
    } else if (modifier && event.key.toLowerCase() === 't') {
      event.preventDefault();
      browserStore.newTab(false);
    } else if (modifier && event.shiftKey && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      browserStore.newTab(true);
    } else if (modifier && event.key.toLowerCase() === 'w') {
      event.preventDefault();
      browserStore.closeTab(state.activeTabId);
    } else if (modifier && (event.key.toLowerCase() === 'k' || (event.shiftKey && event.key.toLowerCase() === 'p'))) {
      event.preventDefault();
      browserStore.setPalette(true);
    } else if (modifier && event.key === '\\') {
      event.preventDefault();
      browserStore.toggleSplit();
    } else if (modifier && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      browserStore.openPage('dino://history');
    } else if (modifier && event.key.toLowerCase() === 'j') {
      event.preventDefault();
      browserStore.openPage('dino://downloads');
    } else if (modifier && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      browserStore.toggleBookmark();
    } else if (modifier && event.key.toLowerCase() === 'q') {
      event.preventDefault();
      void closeWindow();
    } else if (modifier && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      browserStore.navigationAction('reload');
    } else if (event.altKey && event.key === 'ArrowLeft') {
      event.preventDefault();
      browserStore.navigationAction('back');
    } else if (event.altKey && event.key === 'ArrowRight') {
      event.preventDefault();
      browserStore.navigationAction('forward');
    } else if (event.key === 'Escape' && state.panel) {
      browserStore.setPanel(null);
    } else if (event.key === 'Escape' && playing && !overlayOpen && !(event.target instanceof Element && event.target.closest('.palette, .omnibox'))) {
      playing = false;
    }
  }

  onMount(() => {
    resizeObserver = new ResizeObserver(scheduleGeometry);
    resizeObserver.observe(contentArea);
    window.addEventListener('keydown', keyboard);
    window.addEventListener('click', releaseClickedButton);
    const sleepTimer = window.setInterval(() => browserStore.runSleepCycle(), 15_000);
    scheduleGeometry();
    return () => {
      resizeObserver?.disconnect();
      cancelAnimationFrame(geometryFrame);
      clearInterval(sleepTimer);
      window.removeEventListener('keydown', keyboard);
      window.removeEventListener('click', releaseClickedButton);
    };
  });
</script>

<div class="browser-shell">
  <TabStrip {state} {playing} onPlay={toggleGame} />
  <Toolbar {state} />
  {#if state.settings.showFavorites && state.bookmarks.length > 0}<BookmarksBar bookmarks={state.bookmarks} />{/if}
  <main class="browser-stage">
    <div
      class="content-area"
      class:split={visibleTabs.length === 2}
      bind:this={contentArea}
      inert={playing}
      style={visibleTabs.length === 2 ? `grid-template-columns: minmax(0, ${state.split.ratio}fr) 6px minmax(0, ${1 - state.split.ratio}fr)` : ''}
    >
      {#each visibleTabs as tab, index (tab.id)}
        {#if index === 1}<button class="split-divider" class:dragging={draggingSplit} aria-label="Resize split view" onpointerdown={startSplitDrag} onpointermove={moveSplit} onpointerup={stopSplitDrag} onpointercancel={stopSplitDrag}></button>{/if}
        <section class="page-pane" aria-label={index === 0 ? 'Primary browser pane' : 'Secondary browser pane'}>
          {#if visibleTabs.length === 2}
            <div class="pane-label"><span>{index === 0 ? 'Left' : 'Right'}</span><strong>{tab.title}</strong></div>
          {/if}
          <div class="page-content">
            {#if page(tab) === 'newtab'}
              <NewTab {state} {tab} onNavigate={(value, tabId) => browserStore.navigate(value, tabId)} />
            {:else if page(tab) === 'offline'}
              <OfflinePage {tab} dinoId={state.settings.dinoId} onRetry={() => browserStore.navigationAction('reload')} />
            {:else if isInternalUrl(tab.url)}
              <InternalPage {state} {tab} url={tab.url} />
            {:else}
              <BrowserPreview {tab} />
            {/if}
          </div>
        </section>
      {/each}
    </div>
    {#if playing}
      <Runner endless dinoId={state.settings.dinoId} reducedMotion={state.settings.reducedMotion} paused={overlayOpen} onExit={() => { playing = false; }} />
    {/if}
  </main>
  {#if pendingDownload && page(activeTab) !== 'internal'}<DownloadPrompt download={pendingDownload} />{/if}
  {#if state.panel === 'menu'}<AppMenu {state} {playing} onPlay={toggleGame} />{/if}
  <CommandPalette {state} />
  <PermissionPrompt />
  <StatusToast />
</div>

<style>
  .browser-shell { width: 100%; height: 100%; display: flex; flex-direction: column; overflow: hidden; background: var(--void); }
  .browser-stage { position: relative; min-width: 0; min-height: 0; flex: 1; overflow: hidden; border-top: 2px solid var(--void); }
  .content-area { width: 100%; height: 100%; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr); background: var(--void); }
  .page-pane { min-width: 0; min-height: 0; display: grid; grid-template-rows: auto minmax(0,1fr); overflow: hidden; background: var(--void); }
  .pane-label { height: 24px; padding: 0 12px; display: flex; align-items: center; gap: 10px; background: var(--surface); overflow: hidden; font-size: 12px; }
  .pane-label span { color: var(--accent); }
  .pane-label strong { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--muted); font-weight: 400; }
  .page-content { min-width: 0; min-height: 0; grid-row: 2; overflow: hidden; }
  .split-divider { width: 6px; height: 100%; padding: 0; border: 0; background: var(--raised); cursor: col-resize; z-index: 4; }
  .split-divider:hover, .split-divider.dragging { background: var(--accent); }
</style>
