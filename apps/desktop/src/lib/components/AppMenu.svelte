<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { isTauriRuntime } from '../bridge/desktop';
  import type { BrowserState } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import Icon from './Icon.svelte';
  import { closeWindow } from './windowClose';

  export let state: BrowserState;
  export let playing: boolean;
  export let onPlay: () => void;

  interface MenuEntry {
    label: string;
    shortcut?: string;
    disabled?: boolean;
    /** Draws a divider above this entry. */
    divider?: boolean;
    action?: () => void;
    children?: MenuEntry[];
  }

  let menu: HTMLDivElement;
  let flyout: HTMLDivElement | undefined;
  let openIndex = -1;
  let flyoutTop = 0;

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
  $: isWebsite = activeTab?.url.startsWith('http') ?? false;
  $: bookmarked = state.bookmarks.some((bookmark) => bookmark.url === activeTab?.url);
  $: entries = [
    { label: 'New tab', shortcut: 'Ctrl+T', action: () => { browserStore.newTab(); } },
    { label: 'New private tab', shortcut: 'Ctrl+Shift+N', action: () => { browserStore.newTab(true); } },
    {
      label: 'History', divider: true, children: [
        { label: 'Show all history', shortcut: 'Ctrl+H', action: () => browserStore.openPage('dino://history') },
        ...state.history.slice(0, 6).map((entry, index) => ({ label: entry.title, divider: index === 0, action: () => browserStore.navigate(entry.url) })),
      ],
    },
    {
      label: 'Bookmarks', children: [
        { label: bookmarked ? 'Remove bookmark' : 'Bookmark this page', shortcut: 'Ctrl+D', disabled: !isWebsite, action: () => browserStore.toggleBookmark() },
        { label: 'Show all bookmarks', action: () => browserStore.openPage('dino://bookmarks') },
        { label: state.settings.showFavorites ? 'Hide bookmarks bar' : 'Show bookmarks bar', action: () => browserStore.updateSettings({ showFavorites: !state.settings.showFavorites }) },
        ...state.bookmarks.slice(0, 6).map((bookmark, index) => ({ label: bookmark.title, divider: index === 0, action: () => browserStore.navigate(bookmark.url) })),
      ],
    },
    { label: 'Downloads', shortcut: 'Ctrl+J', action: () => browserStore.openPage('dino://downloads') },
    { label: state.split.enabled ? 'Close split view' : 'Split view', shortcut: 'Ctrl+\\', divider: true, action: () => browserStore.toggleSplit() },
    { label: playing ? 'Close dino game' : 'Play dino game', action: onPlay },
    { label: 'Settings', divider: true, action: () => browserStore.openPage('dino://settings') },
    {
      label: 'More tools', children: [
        { label: 'Command palette', shortcut: 'Ctrl+K', action: () => browserStore.setPalette(true) },
        { label: 'Sleep background tabs', action: () => browserStore.runSleepCycle(Number.MAX_SAFE_INTEGER) },
        { label: 'Replay awakening', action: () => browserStore.replayAwakening() },
      ],
    },
    ...(isTauriRuntime() ? [{ label: 'Quit', shortcut: 'Ctrl+Q', divider: true, action: () => { void closeWindow(); } }] : []),
  ] as MenuEntry[];
  $: children = entries[openIndex]?.children ?? [];

  function close(): void {
    browserStore.setPanel(null);
  }

  function choose(entry: MenuEntry): void {
    close();
    entry.action?.();
  }

  async function openChildren(index: number, row: HTMLElement, focusFirst: boolean): Promise<void> {
    openIndex = index;
    await tick();
    if (!flyout) return;
    // Line the submenu up with its row, but keep it inside the window.
    const top = row.getBoundingClientRect().top - menu.offsetTop - 8;
    flyoutTop = Math.max(0, Math.min(top, window.innerHeight - menu.offsetTop - flyout.offsetHeight - 8));
    if (focusFirst) items(flyout)[0]?.focus();
  }

  function activate(entry: MenuEntry, index: number, event: MouseEvent): void {
    if (entry.children) void openChildren(index, event.currentTarget as HTMLElement, event.detail === 0);
    else choose(entry);
  }

  function items(root: HTMLElement): HTMLButtonElement[] {
    return [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  }

  function closeChildren(): void {
    const parent = menu.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
    openIndex = -1;
    parent?.focus();
  }

  function keydown(event: KeyboardEvent): void {
    const inFlyout = Boolean(flyout?.contains(document.activeElement));
    const list = items(inFlyout && flyout ? flyout : menu.querySelector<HTMLElement>('.main')!);
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    const focused = list[current];
    if (event.key === 'ArrowDown') list[(current + 1) % list.length]?.focus();
    else if (event.key === 'ArrowUp') list[(current <= 0 ? list.length : current) - 1]?.focus();
    else if (event.key === 'Home') list[0]?.focus();
    else if (event.key === 'End') list[list.length - 1]?.focus();
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // Submenus open to the left; either arrow opens one, and the opposite side returns.
      if (inFlyout) closeChildren();
      else if (focused?.hasAttribute('aria-haspopup')) focused.click();
    } else if (event.key === 'Escape') {
      if (inFlyout) closeChildren();
      else close();
    } else if (event.key === 'Tab') close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  onMount(() => {
    const opener = document.activeElement;
    items(menu)[0]?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  });
</script>

<button class="backdrop" tabindex="-1" aria-label="Close menu" onclick={close}></button>
<div class="app-menu" bind:this={menu} role="menu" tabindex="-1" aria-label="Browser menu" onkeydown={keydown}>
  {#if children.length}
    <div class="frame flyout" bind:this={flyout} style={`top:${flyoutTop}px`} role="menu" aria-label={entries[openIndex].label}>
      <div class="list">
        {#each children as entry}
          {#if entry.divider}<hr />{/if}
          <button role="menuitem" disabled={entry.disabled} onclick={() => choose(entry)}>
            <span>{entry.label}</span>{#if entry.shortcut}<kbd>{entry.shortcut}</kbd>{/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}
  <div class="frame main">
    <div class="list">
      {#each entries as entry, index}
        {#if entry.divider}<hr />{/if}
        <button
          role="menuitem"
          class:open={index === openIndex}
          aria-haspopup={entry.children ? 'menu' : undefined}
          aria-expanded={entry.children ? index === openIndex : undefined}
          onmouseenter={(event) => { if (entry.children) void openChildren(index, event.currentTarget, false); else openIndex = -1; }}
          onclick={(event) => activate(entry, index, event)}
        >
          <span>{entry.label}</span>
          {#if entry.children}<Icon name="chevron" size={11} />{:else if entry.shortcut}<kbd>{entry.shortcut}</kbd>{/if}
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  .backdrop { position: fixed; z-index: 60; inset: 0; width: 100%; padding: 0; border: 0; background: transparent; cursor: default; }
  .app-menu { position: fixed; z-index: 61; right: 8px; top: 86px; width: 330px; }
  /* The frame shows through as a stepped outline around the list. */
  .frame { padding: 2px; background: var(--secondary); clip-path: var(--pill); }
  .list { max-height: calc(100vh - 100px); padding: 10px 8px; overflow-y: auto; background: var(--void); clip-path: var(--pill); }
  .flyout { position: absolute; right: calc(100% + 2px); width: 310px; }
  .list button { width: 100%; min-height: 33px; display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 5px 10px; border: 0; background: transparent; color: var(--ink); font-size: 15px; text-align: left; clip-path: var(--notch); }
  .list button:hover:not(:disabled), .list button:focus, .list button.open { outline: 0; background: var(--raised); }
  .list button:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .list button:disabled { color: var(--secondary); cursor: default; }
  span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { flex: 0 0 auto; color: var(--muted); font: inherit; font-size: 14px; }
  button:disabled kbd { color: inherit; }
  hr { height: 2px; margin: 6px 0; border: 0; background: var(--raised); }
</style>
