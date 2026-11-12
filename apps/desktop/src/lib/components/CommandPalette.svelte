<script lang="ts">
  import { tick } from 'svelte';
  import { rankCommands, type BrowserCommand } from '../browser/commands';
  import { browserStore } from '../stores/browser';
  import type { BrowserState } from '../browser/types';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
  let query = '';
  let selected = 0;
  let input: HTMLInputElement;

  $: commands = [
    { id: 'new-tab', label: 'Open a new haunt', detail: 'Create a regular tab', shortcut: 'Ctrl T', keywords: ['tab', 'new'], action: () => browserStore.newTab() },
    { id: 'private-tab', label: 'Open a private haunt', detail: 'History is not persisted', shortcut: 'Ctrl Shift N', keywords: ['incognito', 'private'], action: () => browserStore.newTab(true) },
    { id: 'split', label: state.split.enabled ? 'Close split view' : 'Open split view', detail: 'Place two page surfaces side by side', shortcut: 'Ctrl \\', keywords: ['layout', 'side'], action: () => browserStore.toggleSplit() },
    { id: 'bookmarks', label: 'Show bookmarked relics', detail: `${state.bookmarks.length} saved pages`, keywords: ['favorites', 'star'], action: () => browserStore.setPanel('bookmarks') },
    { id: 'history', label: 'Open recent haunts', detail: `${state.history.length} local visits`, shortcut: 'Ctrl H', keywords: ['history', 'visits'], action: () => browserStore.setPanel('history') },
    { id: 'downloads', label: 'Open captured files', detail: 'Review download activity', shortcut: 'Ctrl J', keywords: ['downloads', 'files'], action: () => browserStore.setPanel('downloads') },
    { id: 'settings', label: 'Open crypt settings', detail: 'Theme, privacy, and sleeping tabs', keywords: ['preferences', 'theme'], action: () => browserStore.setPanel('settings') },
    { id: 'sleep', label: 'Sleep idle tabs now', detail: 'Release background WebView2 surfaces', keywords: ['memory', 'performance'], action: () => browserStore.runSleepCycle(Number.MAX_SAFE_INTEGER) },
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
      <div class="palette-search"><Icon name="search" /><input bind:this={input} bind:value={query} onkeydown={keydown} placeholder="Type a command…" aria-label="Search commands" /><kbd>ESC</kbd></div>
      <div class="command-list" role="listbox">
        {#each results as command, index (command.id)}
          <button class:selected={index === selected} onmouseenter={() => { selected = index; }} onclick={() => run(command)} role="option" aria-selected={index === selected}>
            <span><strong>{command.label}</strong><small>{command.detail}</small></span>
            {#if command.shortcut}<kbd>{command.shortcut}</kbd>{/if}
          </button>
        {:else}
          <div class="no-results">No command escaped the fog.</div>
        {/each}
      </div>
      <footer><span><kbd>↑↓</kbd> move</span><span><kbd>ENTER</kbd> run</span><i>DINO COMMAND</i></footer>
    </div>
  </div>
{/if}

<style>
  .palette-scrim { position: fixed; z-index: 90; inset: 0; padding-top: 12vh; display: flex; justify-content: center; background: #040309b8; backdrop-filter: blur(5px); }
  .palette { width: min(610px, calc(100vw - 34px)); height: fit-content; max-height: 68vh; display: grid; grid-template-rows: auto minmax(0,1fr) auto; border: 1px solid color-mix(in srgb, var(--accent) 38%, transparent); background: var(--surface); box-shadow: 0 28px 100px #000d, 0 0 50px color-mix(in srgb, var(--accent) 8%, transparent); }
  .palette-search { height: 54px; display: flex; align-items: center; gap: 11px; padding: 0 14px; color: var(--accent); border-bottom: 1px solid color-mix(in srgb, var(--muted) 14%, transparent); }
  input { min-width: 0; flex: 1; background: transparent; border: 0; outline: 0; color: var(--ink); font-size: 14px; }
  kbd { color: var(--muted); font: 700 7px/1 var(--pixel); border: 1px solid color-mix(in srgb, var(--muted) 22%, transparent); padding: 4px 5px; }
  .command-list { min-height: 80px; max-height: 410px; padding: 7px; overflow-y: auto; }
  .command-list button { width: 100%; min-height: 53px; padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; text-align: left; border: 1px solid transparent; background: transparent; color: var(--ink); }
  .command-list button.selected { border-color: color-mix(in srgb, var(--accent) 28%, transparent); background: color-mix(in srgb, var(--accent) 9%, transparent); }
  .command-list span { display: grid; gap: 4px; }
  .command-list strong { font-size: 12px; }
  .command-list small { color: var(--muted); font-size: 10px; }
  .no-results { padding: 30px; text-align: center; color: var(--muted); }
  footer { height: 35px; padding: 0 12px; display: flex; align-items: center; gap: 13px; color: var(--muted); border-top: 1px solid color-mix(in srgb, var(--muted) 12%, transparent); font-size: 9px; }
  footer i { margin-left: auto; color: var(--accent); font: 700 7px/1 var(--pixel); letter-spacing: .13em; font-style: normal; }
</style>
