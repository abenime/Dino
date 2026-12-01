<script lang="ts">
  import { browserStore } from '../stores/browser';
  import type { BrowserState } from '../browser/types';
  import { LOCAL_NEW_TAB_URL, LOCAL_OFFLINE_URL, isInternalUrl } from '../browser/types';
  import { getDino } from '../browser/themes';
  import Icon from './Icon.svelte';
  import SiteTile from './SiteTile.svelte';
  import WindowControls from './WindowControls.svelte';

  export let state: BrowserState;
  export let playing = false;
  export let onPlay: () => void;

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
</script>

<nav class="tab-strip" aria-label="Open tabs" data-tauri-drag-region>
  <button class="brand" class:playing aria-label={playing ? 'Close the dino game' : 'Play the dino game'} title={playing ? 'Close game' : 'Play dino game'} aria-pressed={playing} onclick={onPlay}><img src={getDino(state.settings.dinoId).assetUrl} alt="" draggable="false" /></button>
  <div class="tabs">
    {#each state.tabs as tab (tab.id)}
      <button
        class="tab"
        class:active={tab.id === state.activeTabId}
        class:secondary={state.split.enabled && tab.id === state.split.secondaryTabId}
        class:private={tab.isPrivate}
        onclick={() => browserStore.activateTab(tab.id)}
        title={`${tab.title}${tab.lifecycle === 'sleeping' ? ' (sleeping)' : ''}`}
        role="tab"
        aria-selected={tab.id === state.activeTabId}
      >
        <span class="favicon">
          {#if tab.loading}<span class="spinner"></span>
          {:else if tab.lifecycle === 'sleeping'}<Icon name="sleep" size={11} />
          {:else if tab.isPrivate}<Icon name="private" size={11} />
          {:else if tab.url === LOCAL_NEW_TAB_URL || tab.url === LOCAL_OFFLINE_URL || isInternalUrl(tab.url)}<Icon name="dino" size={11} />
          {:else}<SiteTile title={tab.title} />{/if}
        </span>
        <span class="tab-title">{tab.title}</span>
        <span
          class="tab-close"
          role="button"
          tabindex="0"
          aria-label={`Close ${tab.title}`}
          onclick={(event) => { event.stopPropagation(); browserStore.closeTab(tab.id); }}
          onkeydown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); browserStore.closeTab(tab.id); } }}
        ><Icon name="close" size={11} /></span>
      </button>
    {/each}
  </div>
  <button class="new-tab" aria-label="New tab" title="New tab (Ctrl+T); Shift-click for private" onclick={(event) => browserStore.newTab(event.shiftKey)}>
    <Icon name="plus" size={11} />
  </button>
  <div class="drag-space" data-tauri-drag-region></div>
  {#if activeTab?.isPrivate}<span class="private-badge"><Icon name="private" size={11} />Private</span>{/if}
  <WindowControls />
</nav>

<style>
  .tab-strip { height: 42px; min-width: 0; flex: 0 0 auto; display: flex; align-items: stretch; background: var(--void); user-select: none; }
  .brand { width: 42px; height: 32px; flex: 0 0 auto; align-self: center; margin-left: 6px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; clip-path: var(--notch); }
  .brand:hover, .brand.playing { background: var(--hover); }
  .brand img { width: 32px; height: 20px; image-rendering: pixelated; pointer-events: none; }
  .tabs { min-width: 0; flex: 0 1 auto; display: flex; padding: 8px 8px 0; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { position: relative; z-index: 0; width: 232px; min-width: 84px; height: 34px; flex: 0 1 232px; display: flex; align-items: center; gap: 9px; padding: 0 8px 2px 14px; border: 0; color: var(--muted); background: transparent; font-size: 13px; }
  /* Tab shape: stepped shoulders on top, stepped feet flowing into the toolbar. */
  .tab::before { content: ''; position: absolute; z-index: -1; inset: 0 -8px; clip-path: polygon(
    0 100%, 0 calc(100% - 2px), 4px calc(100% - 2px), 4px calc(100% - 4px), 6px calc(100% - 4px), 6px calc(100% - 8px), 8px calc(100% - 8px),
    8px 8px, 10px 8px, 10px 4px, 12px 4px, 12px 2px, 16px 2px, 16px 0,
    calc(100% - 16px) 0, calc(100% - 16px) 2px, calc(100% - 12px) 2px, calc(100% - 12px) 4px, calc(100% - 10px) 4px, calc(100% - 10px) 8px, calc(100% - 8px) 8px,
    calc(100% - 8px) calc(100% - 8px), calc(100% - 6px) calc(100% - 8px), calc(100% - 6px) calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) calc(100% - 2px), 100% calc(100% - 2px), 100% 100%); }
  .tab:hover { color: var(--ink); }
  .tab:hover:not(.active)::before { inset: 0 0 4px; background: var(--hover); clip-path: var(--notch); }
  .tab.active { z-index: 1; color: var(--ink); }
  .tab.active::before { background: var(--raised); }
  .tab:not(.active) + .tab:not(.active)::after { content: ''; position: absolute; left: -1px; top: 8px; width: 2px; height: 14px; background: var(--secondary); }
  .tab:hover::after, .tab:hover + .tab::after { opacity: 0; }
  .tab.secondary .tab-title { text-decoration: underline 2px var(--accent); text-underline-offset: 4px; }
  .favicon { width: 16px; height: 16px; flex: 0 0 auto; display: grid; place-items: center; }
  .spinner { width: 12px; height: 12px; background:
    linear-gradient(var(--accent) 0 0) 4px 0 / 4px 4px no-repeat,
    linear-gradient(var(--accent) 0 0) 8px 4px / 4px 4px no-repeat,
    linear-gradient(var(--secondary) 0 0) 4px 8px / 4px 4px no-repeat,
    linear-gradient(var(--secondary) 0 0) 0 4px / 4px 4px no-repeat; animation: spin .8s steps(4) infinite; }
  .tab-title { min-width: 0; flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; }
  .tab-close { width: 20px; height: 20px; flex: 0 0 auto; display: grid; place-items: center; clip-path: var(--notch); opacity: 0; }
  .tab:hover .tab-close, .tab.active .tab-close, .tab-close:focus-visible { opacity: 1; }
  .tab-close:hover { background: var(--hover); }
  .new-tab { width: 30px; height: 30px; flex: 0 0 auto; margin-top: 7px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); }
  .new-tab:hover { background: var(--hover); }
  .drag-space { min-width: 40px; flex: 1; }
  .private-badge { align-self: center; display: flex; align-items: center; gap: 8px; margin-right: 10px; padding: 6px 12px; background: var(--raised); color: var(--ink); clip-path: var(--notch); font-size: 13px; }
  @keyframes spin { to { transform: rotate(1turn); } }
</style>
