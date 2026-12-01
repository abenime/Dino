<script lang="ts">
  import { tick } from 'svelte';
  import { rankCommands, type BrowserCommand } from '../browser/commands';
  import { browserStore } from '../stores/browser';
  import { findSplit } from '../browser/splits';
  import type { BrowserState } from '../browser/types';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
  let query = '';
  let selected = 0;
  let input: HTMLInputElement;

  $: commands = [
    { id: 'new-tab', label: 'New tab', detail: 'Open a new tab', shortcut: 'Ctrl T', keywords: ['tab', 'new'], action: () => browserStore.newTab() },
    { id: 'private-tab', label: 'New private tab', detail: 'History is not saved', shortcut: 'Ctrl Shift N', keywords: ['incognito', 'private'], action: () => browserStore.newTab(true) },
    { id: 'split', label: findSplit(state.splits, state.activeTabId) ? 'Separate split view' : 'Split view', detail: 'Show two tabs side by side', shortcut: 'Ctrl \\', keywords: ['layout', 'side'], action: () => browserStore.toggleSplit() },
    { id: 'bookmarks', label: 'Bookmarks', detail: `${state.bookmarks.length} saved pages`, keywords: ['favorites', 'star'], action: () => browserStore.openPage('dino://bookmarks') },
    { id: 'history', label: 'History', detail: `${state.history.length} local visits`, shortcut: 'Ctrl H', keywords: ['history', 'visits'], action: () => browserStore.openPage('dino://history') },
    { id: 'downloads', label: 'Downloads', detail: 'Review download activity', shortcut: 'Ctrl J', keywords: ['downloads', 'files'], action: () => browserStore.openPage('dino://downloads') },
    { id: 'settings', label: 'Settings', detail: 'Theme, privacy, and sleeping tabs', keywords: ['preferences', 'theme'], action: () => browserStore.openPage('dino://settings') },
    { id: 'sleep', label: 'Sleep idle tabs now', detail: 'Free up memory used by background tabs', keywords: ['memory', 'performance'], action: () => browserStore.runSleepCycle(Number.MAX_SAFE_INTEGER) },
    { id: 'awakening', label: 'Replay the awakening', detail: 'Run the first-launch trial again', keywords: ['game', 'dino'], action: () => browserStore.replayAwakening() },
  ] satisfies BrowserCommand[];
  $: results = rankCommands(commands, query);
  $: if (selected >= results.length) selected = Math.max(0, results.length - 1);

  async function focusInput(): Promise<void> {
    await tick();
    input?.focus();
  }

  function run(command: BrowserCommand | undefined): void {
    if (!command) return;
    browserStore.setPalette(false);
    void command.action();
  }

  function keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') { browserStore.setPalette(false); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); selected = Math.min(results.length - 1, selected + 1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); selected = Math.max(0, selected - 1); }
    if (event.key === 'Enter') { event.preventDefault(); run(results[selected]); }
  }

  $: if (state.paletteOpen) void focusInput();
</script>

{#if state.paletteOpen}
  <div class="palette-scrim" role="presentation" onmousedown={(event) => { if (event.target === event.currentTarget) browserStore.setPalette(false); }}>
    <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <div class="palette-search"><Icon name="search" /><input bind:this={input} bind:value={query} onkeydown={keydown} placeholder="Type a command…" aria-label="Search commands" /><kbd>Esc</kbd></div>
      <div class="command-list" role="listbox">
        {#each results as command, index (command.id)}
          <button class:selected={index === selected} onmouseenter={() => { selected = index; }} onclick={() => run(command)} role="option" aria-selected={index === selected}>
            <span><strong>{command.label}</strong><small>{command.detail}</small></span>
            {#if command.shortcut}<kbd>{command.shortcut}</kbd>{/if}
          </button>
        {:else}
          <div class="no-results">No matching commands</div>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .palette-scrim { position: fixed; z-index: 90; inset: 0; padding-top: 12vh; display: flex; justify-content: center; background: #00000099; }
  .palette { width: min(610px, calc(100vw - 34px)); height: fit-content; max-height: 68vh; display: grid; grid-template-rows: auto minmax(0,1fr); background: var(--surface); clip-path: var(--pill); }
  .palette-search { height: 56px; display: flex; align-items: center; gap: 14px; padding: 0 18px; color: var(--muted); border-bottom: 2px solid var(--raised); }
  input { min-width: 0; flex: 1; background: transparent; border: 0; outline: 0; color: var(--ink); font-size: 17px; }
  input::placeholder { color: var(--muted); opacity: 1; }
  kbd { flex: 0 0 auto; padding: 4px 8px; background: var(--raised); color: var(--muted); font: inherit; font-size: 12px; clip-path: var(--notch); }
  .command-list { min-height: 80px; padding: 8px; overflow-y: auto; }
  .command-list button { width: 100%; min-height: 54px; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: left; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); }
  .command-list button.selected { background: var(--raised); }
  .command-list button.selected kbd { background: var(--surface); }
  .command-list span { display: grid; gap: 2px; }
  .command-list strong { font-size: 15px; font-weight: 500; }
  .command-list small { color: var(--muted); font-size: 13px; }
  .no-results { padding: 30px; text-align: center; color: var(--muted); }
</style>
