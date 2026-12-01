<script lang="ts">
  import { onMount } from 'svelte';
  import { SEARCH_ENGINES } from '../browser/omnibox';
  import { findSplit } from '../browser/splits';
  import { browserStore } from '../stores/browser';
  import type { BrowserState, BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
  export let onSplit: (event: MouseEvent) => void;
  let omnibox: HTMLInputElement;
  let value = '';
  let trackedId = '';
  let trackedUrl = '';

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0];
  $: connection = activeTab?.url.startsWith('https:') ? 'secure' : activeTab?.url.startsWith('dino:') ? 'local' : 'insecure';
  $: inSplit = findSplit(state.splits, state.activeTabId) !== null;
  $: searchHint = `Search with ${SEARCH_ENGINES[state.settings.searchEngine]} or enter address`;
  $: bookmarked = Boolean(activeTab && state.bookmarks.some((bookmark) => bookmark.url === activeTab.url));
  $: if (activeTab && (activeTab.id !== trackedId || activeTab.url !== trackedUrl)) {
    trackedId = activeTab.id;
    trackedUrl = activeTab.url;
    value = activeTab.displayUrl;
  }

  function submit(): void {
    browserStore.navigate(value, activeTab.id);
    omnibox.blur();
  }

  function action(name: 'back' | 'forward' | 'reload' | 'stop'): void {
    browserStore.navigationAction(name);
  }

  onMount(() => {
    const focus = (): void => { omnibox.focus(); omnibox.select(); };
    window.addEventListener('dino:focus-omnibox', focus);
    return () => window.removeEventListener('dino:focus-omnibox', focus);
  });
</script>

<div class="toolbar">
  <div class="nav-actions">
    <button disabled={!activeTab?.canGoBack} aria-label="Go back" title="Back (Alt+Left)" onclick={() => action('back')}><Icon name="back" /></button>
    <button disabled={!activeTab?.canGoForward} aria-label="Go forward" title="Forward (Alt+Right)" onclick={() => action('forward')}><Icon name="forward" /></button>
    <button aria-label={activeTab?.loading ? 'Stop loading' : 'Reload'} title={activeTab?.loading ? 'Stop' : 'Reload'} onclick={() => action(activeTab?.loading ? 'stop' : 'reload')}>
      <Icon name={activeTab?.loading ? 'stop' : 'reload'} />
    </button>
    <button aria-label="Home" title="Home" onclick={() => browserStore.navigate(state.settings.homepage)}><Icon name="home" /></button>
  </div>

  <form class="omnibox" onsubmit={(event) => { event.preventDefault(); submit(); }}>
    <div class="omnibox-inner">
    <span class="security" class:insecure={connection === 'insecure'} title={connection === 'secure' ? 'Secure HTTPS connection' : connection === 'local' ? 'Trusted local Dino page' : 'Connection is not encrypted'}>
      {#if connection === 'insecure'}<Icon name="warning" size={11} />Not secure
      {:else if connection === 'local'}<Icon name="dino" size={11} />Dino
      {:else}<Icon name="lock" size={11} />{/if}
    </span>
    <input bind:this={omnibox} bind:value aria-label="Address and search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder={searchHint} />
    {#if activeTab?.blockedCount > 0}<span class="blocked" title="Requests blocked"><Icon name="shield" size={11} />{activeTab.blockedCount} blocked</span>{/if}
    <button type="button" class:bookmarked={inSplit} aria-label={inSplit ? 'Split view options' : 'Split view'} title={inSplit ? 'Split view options' : 'Split view (Ctrl+\\)'} aria-haspopup={inSplit ? 'menu' : undefined} onclick={onSplit}><Icon name="split" /></button>
    <button type="button" class:bookmarked aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'} title={bookmarked ? 'Remove bookmark' : 'Bookmark'} onclick={() => browserStore.toggleBookmark()}><Icon name={bookmarked ? 'starFilled' : 'star'} /></button>
    </div>
  </form>

  <div class="shell-actions">
    <button class:active={activeTab?.url === 'dino://downloads'} aria-label="Downloads" title="Downloads (Ctrl+J)" onclick={() => browserStore.openPage('dino://downloads')}><Icon name="download" /></button>
    <button class:active={state.panel === 'menu'} aria-label="Browser menu" title="Menu" aria-haspopup="menu" aria-expanded={state.panel === 'menu'} onclick={() => browserStore.setPanel('menu')}><Icon name="menu" /></button>
  </div>
</div>

<style>
  .toolbar { height: 46px; flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 5px 8px; background: var(--raised); }
  .nav-actions, .shell-actions { display: flex; align-items: center; gap: 2px; }
  button { width: 34px; height: 34px; flex: 0 0 auto; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); clip-path: var(--pill); }
  button:hover:not(:disabled) { background: var(--hover); }
  button.active { background: color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent); }
  button:disabled { color: var(--secondary); cursor: default; }
  .omnibox { height: 36px; min-width: 160px; flex: 1; display: flex; align-items: center; padding: 2px; background: var(--void); clip-path: var(--pill); }
  .omnibox:hover { background: color-mix(in srgb, var(--ink) 5%, var(--void)); }
  /* Two nested stepped shapes make a focus border that follows the corners. */
  .omnibox:focus-within { background: var(--accent); }
  .omnibox-inner { width: 100%; height: 100%; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0 3px 0 4px; clip-path: var(--pill); }
  .omnibox:focus-within .omnibox-inner { background: var(--void); }
  .security { height: 26px; flex: 0 0 auto; display: flex; align-items: center; gap: 7px; padding: 0 9px; background: var(--raised); color: var(--ink); clip-path: var(--notch); font-size: 13px; }
  .security.insecure { color: var(--danger); }
  input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 15px; }
  input::placeholder { color: var(--muted); opacity: 1; }
  .blocked { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
  .omnibox button { width: 28px; height: 28px; clip-path: var(--notch); }
  .omnibox button.bookmarked { color: var(--accent); }
  @media (max-width: 780px) { .blocked { display: none; } .toolbar { gap: 4px; } }
</style>
