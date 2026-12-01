<script lang="ts">
  import { onMount } from 'svelte';
  import { clampSplitRatio, paneLayout } from '../browser/geometry';
  import { findSplit } from '../browser/splits';
  import { LOCAL_NEW_TAB_URL, LOCAL_OFFLINE_URL, isInternalUrl, type BrowserState, type BrowserTab } from '../browser/types';
  import Runner from '../game/Runner.svelte';
  import { browserStore } from '../stores/browser';
  import AppMenu from './AppMenu.svelte';
  import BookmarksBar from './BookmarksBar.svelte';
  import BrowserPreview from './BrowserPreview.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import DownloadPrompt from './DownloadPrompt.svelte';
  import Icon from './Icon.svelte';
  import InternalPage from './InternalPage.svelte';
  import NewTab from './NewTab.svelte';
  import OfflinePage from './OfflinePage.svelte';
  import PermissionPrompt from './PermissionPrompt.svelte';
  import PopupMenu from './PopupMenu.svelte';
  import SplitPicker from './SplitPicker.svelte';
  import StatusToast from './StatusToast.svelte';
  import TabStrip from './TabStrip.svelte';
  import Toolbar from './Toolbar.svelte';
  import { splitMenuEntries, tabMenuEntries, type Popup } from './tabMenu';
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
  let popup: Popup | null = null;

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0];
  $: split = findSplit(state.splits, state.activeTabId);
  $: picking = !split && state.splitPickerTabId === state.activeTabId;
  $: paned = Boolean(split) || picking;
  $: ratio = split?.ratio ?? 0.5;
  // Left and right stay put; only the highlighted side changes with the active tab.
  $: visibleTabs = (split ? [split.leftId, split.rightId] : [state.activeTabId])
    .map((id) => state.tabs.find((tab) => tab.id === id))
    .filter((tab) => tab !== undefined);
  $: pendingDownload = state.downloads.find((item) => item.status === 'awaiting-confirmation');
  $: overlayOpen = Boolean(state.panel || state.paletteOpen || state.permissionRequest || pendingDownload || popup);
  $: pageKey = `${state.activeTabId}:${activeTab?.url}:${split?.leftId}:${split?.rightId}:${picking}`;
  // Switching tabs, navigating, or replaying the awakening closes free play.
  $: if (playing && (!browserVisible || pageKey !== playingOn)) playing = false;
  $: if (state.activeTabId !== lastTabId) {
    lastTabId = state.activeTabId;
    releaseAddressBar();
  }
  // Native pages draw above this UI, so they must be hidden during the game.
  $: nativeOverlayHidden = !browserVisible || playing || overlayOpen;
  $: geometryDependency = `${visibleTabs.map((tab) => `${tab.id}=${tab.url}`)}:${ratio}:${paned}:${nativeOverlayHidden}`;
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
    if (!browserVisible || playing || overlayOpen || picking || !activeTab || !['newtab', 'offline'].includes(page(activeTab))) return false;
    return !(event.target instanceof Element && event.target.closest('input, select, textarea, button, [role="button"]'));
  }

  function scheduleGeometry(): void {
    cancelAnimationFrame(geometryFrame);
    geometryFrame = requestAnimationFrame(syncGeometry);
  }

  function syncGeometry(): void {
    if (!contentArea || !activeTab) return;
    // Measure the drawn panes so native pages always match them.
    const panes = [...contentArea.querySelectorAll<HTMLElement>('[data-tab-id]')].map((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return { tabId: element.dataset.tabId ?? '', left, top, right, bottom };
    });
    browserStore.syncGeometry(paneLayout(panes, nativeOverlayHidden), nativeOverlayHidden);
  }

  function startSplitDrag(event: PointerEvent): void {
    if (!split) return;
    draggingSplit = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function moveSplit(event: PointerEvent): void {
    if (!draggingSplit || !contentArea) return;
    const rect = contentArea.getBoundingClientRect();
    browserStore.setSplitRatio(clampSplitRatio((event.clientX - rect.left) / rect.width, rect.width));
  }

  function nudgeSplit(event: KeyboardEvent): void {
    if (!split || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    event.stopPropagation();
    const next = split.ratio + (event.key === 'ArrowRight' ? 0.05 : -0.05);
    browserStore.setSplitRatio(clampSplitRatio(next, contentArea.clientWidth));
  }

  function openTabMenu(tabId: string, x: number, y: number): void {
    popup = { label: 'Tab options', entries: tabMenuEntries(tabId, state), x, y };
  }

  function openSplitMenu(event: MouseEvent, tabId: string): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    popup = { label: 'Split view options', entries: splitMenuEntries(tabId, state), x: rect.right - 220, y: rect.bottom + 6 };
  }

  function splitButton(event: MouseEvent): void {
    if (split) openSplitMenu(event, state.activeTabId);
    else browserStore.toggleSplit();
  }

  /** Short address for the button under a pane. */
  function paneAddress(tab: BrowserTab): string {
    try {
      const url = new URL(tab.url);
      return url.protocol.startsWith('http') ? url.host : tab.url;
    } catch {
      return tab.url;
    }
  }

  function focusPane(tab: BrowserTab): void {
    if (paned && tab.id !== state.activeTabId) browserStore.activateTab(tab.id);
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
    } else if (event.key === 'Escape' && picking && !overlayOpen && !playing) {
      browserStore.cancelSplitPicker();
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
  <TabStrip {state} {playing} onPlay={toggleGame} onTabMenu={openTabMenu} />
  <Toolbar {state} onSplit={splitButton} />
  {#if state.settings.showFavorites && state.bookmarks.length > 0}<BookmarksBar bookmarks={state.bookmarks} />{/if}
  <main class="browser-stage">
    <div
      class="content-area"
      class:paned
      bind:this={contentArea}
      inert={playing}
      style={paned ? `grid-template-columns: minmax(0, ${ratio}fr) 8px minmax(0, ${1 - ratio}fr)` : ''}
    >
      {#each visibleTabs as tab, index (tab.id)}
        {#if index === 1}<button class="split-divider" class:dragging={draggingSplit} aria-label="Resize split view. Use the left and right arrow keys." title="Drag to resize" onpointerdown={startSplitDrag} onpointermove={moveSplit} onpointerup={stopSplitDrag} onpointercancel={stopSplitDrag} onkeydown={nudgeSplit}></button>{/if}
        <section
          class="page-pane"
          class:focused={paned && tab.id === state.activeTabId}
          aria-label={!paned ? 'Page' : index === 0 ? 'Left page' : 'Right page'}
          onpointerdowncapture={() => focusPane(tab)}
          onfocusin={() => focusPane(tab)}
        >
          <div class="page-content" data-tab-id={tab.id}>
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
          {#if split}
            <footer>
              <button class="pane-menu" aria-haspopup="menu" aria-label={`Split view options for ${tab.title}`} onclick={(event) => openSplitMenu(event, tab.id)}>
                <span>{paneAddress(tab)}</span><Icon name="more" size={11} />
              </button>
            </footer>
          {/if}
        </section>
      {/each}
      {#if picking}
        <div class="split-gap"></div>
        <section class="page-pane" aria-label="Choose a tab"><div class="page-content"><SplitPicker {state} tabId={state.activeTabId} /></div></section>
      {/if}
    </div>
    {#if playing}
      <Runner endless dinoId={state.settings.dinoId} reducedMotion={state.settings.reducedMotion} paused={overlayOpen} onExit={() => { playing = false; }} />
    {/if}
  </main>
  {#if pendingDownload && page(activeTab) !== 'internal'}<DownloadPrompt download={pendingDownload} />{/if}
  {#if state.panel === 'menu'}<AppMenu {state} {playing} onPlay={toggleGame} />{/if}
  {#if popup}<PopupMenu {popup} onClose={() => { popup = null; }} />{/if}
  <CommandPalette {state} />
  <PermissionPrompt />
  <StatusToast />
</div>

<style>
  .browser-shell { width: 100%; height: 100%; display: flex; flex-direction: column; overflow: hidden; background: var(--void); }
  .browser-stage { position: relative; min-width: 0; min-height: 0; flex: 1; overflow: hidden; border-top: 2px solid var(--void); }
  .content-area { width: 100%; height: 100%; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr); background: var(--void); }
  .content-area.paned { padding: 6px; }
  .page-pane { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(0,1fr) auto; overflow: hidden; background: var(--void); }
  /* The frame is thick enough that square native pages stay inside its stepped corners. */
  .paned .page-pane { padding: 4px; background: var(--raised); clip-path: var(--notch); }
  .paned .page-pane.focused { background: var(--accent); }
  .page-content { min-width: 0; min-height: 0; overflow: hidden; }
  footer { height: 28px; display: flex; justify-content: flex-end; background: var(--void); }
  .pane-menu { max-width: 100%; display: flex; align-items: center; gap: 12px; padding: 0 12px; border: 0; background: var(--raised); color: var(--ink); font-size: 13px; clip-path: polygon(0 100%, 0 8px, 2px 8px, 2px 4px, 4px 4px, 4px 2px, 8px 2px, 8px 0, 100% 0, 100% 100%); }
  .pane-menu:hover { background: color-mix(in srgb, var(--ink) 14%, var(--raised)); }
  .pane-menu span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .split-divider { width: 8px; height: 100%; padding: 0; border: 0; background: linear-gradient(var(--secondary) 0 0) center / 4px 36px no-repeat; cursor: col-resize; z-index: 4; }
  .split-divider:hover, .split-divider.dragging { background-color: var(--raised); }
</style>
