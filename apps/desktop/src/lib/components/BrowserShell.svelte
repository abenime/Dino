<script lang="ts">
  import { onMount } from 'svelte';
  import { computeWebviewLayout } from '../browser/geometry';
  import { LOCAL_NEW_TAB_URL, LOCAL_OFFLINE_URL, type BrowserState, type BrowserTab } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import BrowserPreview from './BrowserPreview.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import NewTab from './NewTab.svelte';
  import OfflinePage from './OfflinePage.svelte';
  import PermissionPrompt from './PermissionPrompt.svelte';
  import SidePanel from './SidePanel.svelte';
  import StatusToast from './StatusToast.svelte';
  import TabStrip from './TabStrip.svelte';
  import TitleBar from './TitleBar.svelte';
  import Toolbar from './Toolbar.svelte';

  export let state: BrowserState;
  export let browserVisible: boolean;

  let contentArea: HTMLDivElement;
  let resizeObserver: ResizeObserver | undefined;
  let draggingSplit = false;
  let geometryFrame = 0;

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0];
  $: secondaryTab = state.split.enabled
    ? state.tabs.find((tab) => tab.id === state.split.secondaryTabId) ?? null
    : null;
  $: visibleTabs = [activeTab, ...(secondaryTab && secondaryTab.id !== activeTab.id ? [secondaryTab] : [])].filter(Boolean) as BrowserTab[];
  $: nativeOverlayHidden = !browserVisible || Boolean(state.panel || state.paletteOpen || state.permissionRequest);
  $: geometryDependency = `${state.activeTabId}:${state.split.enabled}:${state.split.secondaryTabId}:${state.split.ratio}:${nativeOverlayHidden}:${activeTab?.url}:${secondaryTab?.url}`;
  $: if (contentArea && state.hydrated) {
    geometryDependency;
    scheduleGeometry();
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

  function page(tab: BrowserTab): 'newtab' | 'offline' | 'remote' {
    if (tab.url === LOCAL_NEW_TAB_URL) return 'newtab';
    if (tab.url === LOCAL_OFFLINE_URL) return 'offline';
    return 'remote';
  }

  function keyboard(event: KeyboardEvent): void {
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
      browserStore.setPanel('history');
    } else if (modifier && event.key.toLowerCase() === 'j') {
      event.preventDefault();
      browserStore.setPanel('downloads');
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
    }
  }

  onMount(() => {
    resizeObserver = new ResizeObserver(scheduleGeometry);
    resizeObserver.observe(contentArea);
    window.addEventListener('keydown', keyboard);
    const sleepTimer = window.setInterval(() => browserStore.runSleepCycle(), 15_000);
    scheduleGeometry();
    return () => {
      resizeObserver?.disconnect();
      cancelAnimationFrame(geometryFrame);
      clearInterval(sleepTimer);
      window.removeEventListener('keydown', keyboard);
    };
  });
</script>

<div class="browser-shell">
  <TitleBar />
  <TabStrip {state} />
  <Toolbar {state} />
  <main class="browser-stage">
    <div
      class="content-area"
      class:split={visibleTabs.length === 2}
      bind:this={contentArea}
      style={visibleTabs.length === 2 ? `grid-template-columns: minmax(0, ${state.split.ratio}fr) 6px minmax(0, ${1 - state.split.ratio}fr)` : ''}
    >
      {#each visibleTabs as tab, index (tab.id)}
        {#if index === 1}<button class="split-divider" class:dragging={draggingSplit} aria-label="Resize split view" onpointerdown={startSplitDrag} onpointermove={moveSplit} onpointerup={stopSplitDrag} onpointercancel={stopSplitDrag}></button>{/if}
        <section class="page-pane" aria-label={index === 0 ? 'Primary browser pane' : 'Secondary browser pane'}>
          {#if visibleTabs.length === 2}
            <div class="pane-label"><span>{index === 0 ? 'PRIMARY' : 'SECONDARY'}</span><strong>{tab.title}</strong></div>
          {/if}
          <div class="page-content">
            {#if page(tab) === 'newtab'}
              <NewTab {state} {tab} onNavigate={(value, tabId) => browserStore.navigate(value, tabId)} />
            {:else if page(tab) === 'offline'}
              <OfflinePage {tab} dinoId={state.settings.dinoId} onRetry={() => browserStore.navigationAction('reload')} />
            {:else}
              <BrowserPreview {tab} />
            {/if}
          </div>
        </section>
      {/each}
    </div>
    <SidePanel {state} />
  </main>
  <CommandPalette {state} />
  <PermissionPrompt />
  <StatusToast />
</div>

<style>
  .browser-shell { width: 100%; height: 100%; display: grid; grid-template-rows: 31px 38px 49px minmax(0,1fr); overflow: hidden; background: var(--void); }
  .browser-stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
  .content-area { width: 100%; height: 100%; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr); background: var(--void); }
  .page-pane { min-width: 0; min-height: 0; display: grid; grid-template-rows: auto minmax(0,1fr); overflow: hidden; background: var(--void); }
  .pane-label { height: 24px; padding: 0 9px; display: flex; align-items: center; gap: 9px; border-bottom: 1px solid color-mix(in srgb, var(--muted) 11%, transparent); background: var(--surface); overflow: hidden; }
  .pane-label span { color: var(--accent); font: 700 6px/1 var(--pixel); letter-spacing: .12em; }
  .pane-label strong { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--muted); font-size: 9px; }
  .page-content { min-width: 0; min-height: 0; overflow: hidden; }
  .split-divider { width: 6px; height: 100%; padding: 0; border: 0; border-left: 1px solid color-mix(in srgb, var(--accent) 25%, transparent); border-right: 1px solid color-mix(in srgb, var(--accent2) 22%, transparent); border-radius: 0; background: var(--surface); cursor: col-resize; z-index: 4; }
  .split-divider:hover, .split-divider.dragging { background: var(--accent); }
</style>
