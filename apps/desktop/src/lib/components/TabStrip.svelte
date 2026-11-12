<script lang="ts">
  import { browserStore } from '../stores/browser';
  import type { BrowserState } from '../browser/types';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
</script>

<nav class="tab-strip" aria-label="Open tabs">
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
        <span class="favicon" class:loading={tab.loading}>
          {#if tab.lifecycle === 'sleeping'}<Icon name="sleep" size={12} />
          {:else if tab.isPrivate}<Icon name="private" size={12} />
          {:else}<span>{tab.title.slice(0, 1).toUpperCase()}</span>{/if}
        </span>
        <span class="tab-title">{tab.title}</span>
        {#if tab.isPrivate}<span class="private-dot" aria-label="Private tab"></span>{/if}
        <span
          class="tab-close"
          role="button"
          tabindex="0"
          aria-label={`Close ${tab.title}`}
          onclick={(event) => { event.stopPropagation(); browserStore.closeTab(tab.id); }}
          onkeydown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); browserStore.closeTab(tab.id); } }}
        ><Icon name="close" size={12} /></span>
      </button>
    {/each}
  </div>
  <button class="new-tab" aria-label="New tab" title="New tab (Ctrl+T); Shift-click for private" onclick={(event) => browserStore.newTab(event.shiftKey)}>
    <Icon name="plus" size={16} />
  </button>
</nav>

<style>
  .tab-strip { height: 38px; min-width: 0; display: flex; align-items: end; background: color-mix(in srgb, var(--surface) 89%, var(--void)); border-bottom: 1px solid var(--void); padding: 4px 8px 0; }
  .tabs { min-width: 0; flex: 1; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .tab { position: relative; min-width: 116px; max-width: 220px; height: 33px; flex: 1 1 180px; display: flex; align-items: center; gap: 8px; padding: 0 8px 0 10px; border: 1px solid transparent; border-bottom: 0; border-radius: 5px 5px 0 0; color: var(--muted); background: transparent; overflow: hidden; }
  .tab:hover { background: color-mix(in srgb, var(--raised) 70%, transparent); color: var(--ink); }
  .tab.active { background: var(--raised); color: var(--ink); border-color: color-mix(in srgb, var(--accent) 14%, transparent); }
  .tab.active::before { content: ''; position: absolute; left: 7px; right: 7px; top: -1px; height: 2px; background: var(--accent); box-shadow: 0 0 9px color-mix(in srgb, var(--accent) 60%, transparent); }
  .tab.secondary { box-shadow: inset 0 -2px var(--accent2); }
  .tab.private { background-image: linear-gradient(110deg, color-mix(in srgb, var(--accent2) 7%, transparent), transparent); }
  .favicon { width: 17px; height: 17px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 3px; background: color-mix(in srgb, var(--accent) 16%, var(--surface)); color: var(--accent); font: 700 8px/1 var(--pixel); }
  .favicon.loading { border-radius: 50%; border: 2px solid var(--surface); border-top-color: var(--accent); background: transparent; animation: spin .7s steps(8) infinite; }
  .tab-title { min-width: 0; flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: left; font-size: 11px; }
  .tab-close { width: 18px; height: 18px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 3px; opacity: 0; }
  .tab:hover .tab-close, .tab.active .tab-close { opacity: .75; }
  .tab-close:hover { background: color-mix(in srgb, var(--ink) 12%, transparent); opacity: 1; }
  .private-dot { width: 4px; height: 4px; background: var(--accent2); }
  .new-tab { width: 32px; height: 31px; margin-left: 4px; display: grid; place-items: center; background: transparent; border: 0; color: var(--muted); }
  .new-tab:hover { color: var(--accent); background: var(--raised); }
  @keyframes spin { to { transform: rotate(1turn); } }
</style>
