<script lang="ts">
  import { splitCandidates } from '../browser/splits';
  import type { BrowserState } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import Icon from './Icon.svelte';
  import TabIcon from './TabIcon.svelte';

  export let state: BrowserState;
  export let tabId: string;

  $: candidates = splitCandidates(state.tabs, state.splits, tabId);
</script>

<div class="picker">
  <div class="column">
    <header>
      <h2>Choose a tab for this side</h2>
      <button class="close" aria-label="Cancel split view" title="Cancel (Esc)" onclick={() => browserStore.cancelSplitPicker()}><Icon name="close" size={11} /></button>
    </header>
    <button class="choice new" onclick={() => browserStore.splitWithNewTab(tabId)}><Icon name="plus" size={11} /><span>New tab</span></button>
    {#if candidates.length}
      <h3>Open tabs</h3>
      {#each candidates as tab (tab.id)}
        <button class="choice" title={tab.displayUrl || tab.title} onclick={() => browserStore.createSplit(tabId, tab.id)}>
          <TabIcon {tab} /><span>{tab.title}</span><small>{tab.displayUrl}</small>
        </button>
      {/each}
    {/if}
  </div>
</div>

<style>
  .picker { height: 100%; padding: clamp(20px, 9vh, 90px) 24px 24px; overflow-y: auto; background: var(--surface); }
  .column { max-width: 440px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
  h2 { margin: 0; font-size: 21px; font-weight: 500; }
  h3 { margin: 20px 0 8px; color: var(--muted); font-size: 14px; font-weight: 500; }
  .close { width: 34px; height: 34px; flex: 0 0 auto; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); }
  .close:hover { background: var(--hover); }
  .choice { width: 100%; min-height: 46px; display: flex; align-items: center; gap: 14px; margin-bottom: 6px; padding: 8px 16px; border: 0; background: var(--raised); color: var(--ink); font-size: 15px; text-align: left; clip-path: var(--notch); }
  .choice:hover { background: color-mix(in srgb, var(--ink) 12%, var(--raised)); }
  .choice.new { background: var(--accent); color: var(--void); font-weight: 500; }
  .choice.new:hover { background: var(--focus); }
  .choice.new:focus-visible { outline-color: var(--void); outline-offset: -4px; }
  span, small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { margin-left: auto; color: var(--muted); font-size: 13px; }
</style>
