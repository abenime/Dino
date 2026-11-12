<script lang="ts">
  import { onMount } from 'svelte';
  import { browserStore } from '../stores/browser';
  import type { BrowserState, BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
  let omnibox: HTMLInputElement;
  let value = '';
  let trackedId = '';
  let trackedUrl = '';

  $: activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0];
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
      <Icon name={activeTab?.loading ? 'stop' : 'reload'} size={16} />
    </button>
    <button aria-label="Home" title="Home" onclick={() => browserStore.navigate(state.settings.homepage)}><Icon name="home" size={16} /></button>
  </div>

  <form class="omnibox" class:private={activeTab?.isPrivate} onsubmit={(event) => { event.preventDefault(); submit(); }}>
    <span class="security" title={activeTab?.url.startsWith('https:') ? 'Secure HTTPS connection' : activeTab?.url.startsWith('dino:') ? 'Trusted local Dino page' : 'Connection is not encrypted'}>
      {#if activeTab?.isPrivate}<Icon name="private" size={14} />{:else}<Icon name="shield" size={14} />{/if}
    </span>
    <input bind:this={omnibox} bind:value aria-label="Address and search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search or enter address" />
    {#if activeTab?.blockedCount > 0}<span class="blocked" title="Requests blocked">{activeTab.blockedCount} blocked</span>{/if}
    <button type="button" class:bookmarked aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'} title={bookmarked ? 'Remove bookmark' : 'Bookmark'} onclick={() => browserStore.toggleBookmark()}><Icon name="star" size={16} /></button>
  </form>

  <div class="shell-actions">
    <button class:active={state.split.enabled} aria-label="Toggle split view" title="Split view" onclick={() => browserStore.toggleSplit()}><Icon name="split" size={17} /></button>
    <button class:active={state.panel === 'downloads'} aria-label="Downloads" title="Downloads" onclick={() => browserStore.setPanel('downloads')}><Icon name="download" size={17} /></button>
    <button class:active={state.panel !== null} aria-label="Browser menu" title="Bookmarks, history, and settings" onclick={() => browserStore.setPanel(state.panel ? null : 'bookmarks')}><Icon name="menu" size={18} /></button>
  </div>
</div>

<style>
  .toolbar { height: 49px; display: flex; align-items: center; gap: 8px; padding: 6px 9px; background: var(--raised); border-bottom: 1px solid color-mix(in srgb, var(--void) 80%, var(--accent)); }
  .nav-actions, .shell-actions { display: flex; align-items: center; gap: 2px; }
  button { width: 32px; height: 32px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--muted); border-radius: 4px; }
  button:hover:not(:disabled), button.active { background: color-mix(in srgb, var(--accent) 11%, transparent); color: var(--accent); }
  button:disabled { opacity: .28; }
  .omnibox { height: 35px; min-width: 160px; flex: 1; display: flex; align-items: center; gap: 8px; padding: 0 5px 0 10px; border: 1px solid color-mix(in srgb, var(--muted) 17%, transparent); border-radius: 5px; background: color-mix(in srgb, var(--void) 84%, var(--surface)); }
  .omnibox:focus-within { border-color: color-mix(in srgb, var(--accent) 68%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 10%, transparent); }
  .omnibox.private { border-color: color-mix(in srgb, var(--accent2) 48%, transparent); background-image: linear-gradient(90deg, color-mix(in srgb, var(--accent2) 8%, transparent), transparent 30%); }
  .security { width: 18px; display: grid; place-items: center; color: color-mix(in srgb, var(--accent) 70%, var(--muted)); }
  input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 12px; }
  .blocked { flex: 0 0 auto; color: var(--accent); font: 700 7px/1 var(--pixel); }
  .omnibox button.bookmarked { color: var(--accent); }
  @media (max-width: 720px) { .nav-actions button:nth-child(4) { display: none; } .blocked { display: none; } .toolbar { gap: 4px; } }
</style>
