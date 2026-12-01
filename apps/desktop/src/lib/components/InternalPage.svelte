<script lang="ts">
  import { formatBytes, formatRelativeTime } from '../browser/format';
  import { INTERNAL_PAGES, type BrowserState, type BrowserTab, type DownloadRecord, type InternalUrl } from '../browser/types';
  import { isLinuxRuntime } from '../bridge/desktop';
  import { browserStore } from '../stores/browser';
  import Icon from './Icon.svelte';
  import SettingsContent from './SettingsContent.svelte';
  import SiteTile from './SiteTile.svelte';
  import type { IconName } from './pixelIcons';

  export let state: BrowserState;
  export let tab: BrowserTab;
  export let url: InternalUrl;

  const ICONS: Record<InternalUrl, IconName> = {
    'dino://settings': 'settings',
    'dino://history': 'history',
    'dino://bookmarks': 'bookmark',
    'dino://downloads': 'download',
  };
  const PAGES = Object.entries(INTERNAL_PAGES) as [InternalUrl, string][];
  const STATUS: Record<DownloadRecord['status'], string> = {
    pending: 'Waiting',
    'awaiting-confirmation': 'Waiting for your OK',
    downloading: 'Downloading',
    complete: 'Done',
    cancelled: 'Cancelled',
    failed: 'Failed',
  };

  let query = '';
  let shownUrl = '';
  $: if (url !== shownUrl) {
    shownUrl = url;
    query = '';
  }
  $: title = INTERNAL_PAGES[url];
  $: needle = query.trim().toLowerCase();
  $: history = state.history.filter((entry) => matches(needle, entry.title, entry.url));
  $: bookmarks = state.bookmarks.filter((entry) => matches(needle, entry.title, entry.url));
  $: downloads = state.downloads.filter((entry) => matches(needle, entry.fileName, entry.url));
  $: historyDays = byDay(history, (entry) => entry.visitedAt);
  $: downloadDays = byDay(downloads, (entry) => entry.createdAt);

  function matches(text: string, ...values: string[]): boolean {
    return !text || values.some((value) => value.toLowerCase().includes(text));
  }

  function host(value: string): string {
    try {
      return new URL(value).hostname;
    } catch {
      return value;
    }
  }

  function dayLabel(time: number): string {
    const date = new Date(time).toDateString();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (date === new Date().toDateString()) return 'Today';
    if (date === yesterday.toDateString()) return 'Yesterday';
    return new Date(time).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function byDay<T>(entries: T[], time: (entry: T) => number): [string, T[]][] {
    const days = new Map<string, T[]>();
    for (const entry of entries) {
      const label = dayLabel(time(entry));
      days.set(label, [...(days.get(label) ?? []), entry]);
    }
    return [...days];
  }

  function progress(item: DownloadRecord): number {
    return item.totalBytes ? Math.min(100, (item.receivedBytes / item.totalBytes) * 100) : 0;
  }

  function open(target: string): void {
    browserStore.navigate(target, tab.id);
  }
</script>

{#snippet empty(icon: IconName, heading: string, hint: string)}
  <div class="empty">
    <Icon name={icon} size={44} />
    <strong>{needle ? 'No results' : heading}</strong>
    <span>{needle ? `Nothing matches "${query.trim()}".` : hint}</span>
  </div>
{/snippet}

<section class="internal">
  <nav aria-label="Browser pages">
    {#each PAGES as [page, label]}
      <button class:active={page === url} aria-current={page === url ? 'page' : undefined} onclick={() => open(page)}>
        <Icon name={ICONS[page]} /><span>{label}</span>
      </button>
    {/each}
  </nav>

  <div class="scroll">
    <div class="column">
      <header>
        <h1>{title}</h1>
        {#if url !== 'dino://settings'}
          <label class="search"><Icon name="search" size={11} /><input bind:value={query} aria-label={`Search ${title.toLowerCase()}`} placeholder={`Search ${title.toLowerCase()}`} spellcheck="false" /></label>
        {/if}
        {#if url === 'dino://downloads' && state.downloads.length}
          <button class="secondary clear" onclick={() => browserStore.clearDownloads()}>Clear list</button>
        {:else if url === 'dino://history' && state.history.length}
          <button class="secondary clear" onclick={() => { if (window.confirm('Clear all browsing history?')) browserStore.clearHistory(); }}>Clear history</button>
        {/if}
      </header>

      {#if url === 'dino://settings'}
        <SettingsContent {state} />
      {:else if url === 'dino://downloads'}
        {#each downloadDays as [day, items]}
          <h2>{day}</h2>
          {#each items as item (item.id)}
            <article class="download">
              <span class="file-icon"><Icon name="download" /></span>
              <div class="copy">
                <strong>{item.fileName}</strong>
                <small>{host(item.url)}</small>
                {#if item.status === 'downloading' && item.totalBytes}
                  <div class="bar" role="progressbar" aria-label={item.fileName} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress(item))}><i style={`width:${progress(item)}%`}></i></div>
                {/if}
                <small class:failed={item.status === 'failed'}>
                  {STATUS[item.status]}{#if item.receivedBytes || item.totalBytes}&nbsp;· {formatBytes(item.receivedBytes)}{item.status === 'downloading' && item.totalBytes ? ` of ${formatBytes(item.totalBytes)}` : ''}{/if}{#if item.error}&nbsp;· {item.error}{/if}
                </small>
              </div>
              {#if item.status === 'awaiting-confirmation'}
                <button class="secondary action" onclick={() => browserStore.decideDownload(item.id, false)}>Cancel</button>
                <button class="primary action" onclick={() => browserStore.decideDownload(item.id, true)}>Save</button>
              {:else if isLinuxRuntime() && item.status === 'downloading'}
                <button class="secondary action" onclick={() => browserStore.cancelDownload(item.id)}>Cancel</button>
              {:else if isLinuxRuntime() && item.status === 'complete'}
                <button class="secondary action" onclick={() => browserStore.openDownload(item.id, true)}>Show in folder</button>
                <button class="primary action" onclick={() => browserStore.openDownload(item.id)}>Open</button>
              {/if}
            </article>
          {/each}
        {:else}
          {@render empty('download', 'No downloads yet', 'Files you download will appear here.')}
        {/each}
      {:else if url === 'dino://history'}
        {#each historyDays as [day, items]}
          <h2>{day}</h2>
          <div class="card">
            {#each items as entry (entry.id)}
              <button class="row" title={entry.url} onclick={() => open(entry.url)}>
                <SiteTile title={entry.title} /><strong>{entry.title}</strong><small>{host(entry.url)}</small><time>{formatRelativeTime(entry.visitedAt)}</time>
              </button>
            {/each}
          </div>
        {:else}
          {@render empty('history', 'No history yet', 'Pages you visit will appear here. Private tabs never do.')}
        {/each}
      {:else}
        {#if bookmarks.length}
          <div class="card">
            {#each bookmarks as bookmark (bookmark.id)}
              <div class="bookmark">
                <button class="row" title={bookmark.url} onclick={() => open(bookmark.url)}>
                  <SiteTile title={bookmark.title} /><strong>{bookmark.title}</strong><small>{host(bookmark.url)}</small>
                </button>
                <button class="remove" aria-label={`Remove ${bookmark.title}`} title="Remove" onclick={() => browserStore.removeBookmark(bookmark.id)}><Icon name="close" size={11} /></button>
              </div>
            {/each}
          </div>
        {:else}
          {@render empty('bookmark', 'No bookmarks yet', 'Click the star in the address bar to save a page.')}
        {/if}
      {/if}
    </div>
  </div>
</section>

<style>
  .internal { height: 100%; display: grid; grid-template-columns: 220px minmax(0, 1fr); background: var(--void); }
  nav { display: flex; flex-direction: column; gap: 4px; padding: 24px 12px; }
  nav button { height: 42px; display: flex; align-items: center; gap: 14px; padding: 0 14px; border: 0; background: transparent; color: var(--ink); font-size: 16px; clip-path: var(--notch); }
  nav button:hover { background: var(--hover); }
  nav button.active { background: color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent); }
  .scroll { min-width: 0; overflow-y: auto; padding: 24px 28px 48px; }
  .column { max-width: 760px; margin: 0 auto; }
  header { min-height: 40px; display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
  h1 { margin: 0 auto 0 0; font-size: 26px; font-weight: 500; }
  h2 { margin: 24px 0 10px; color: var(--muted); font-size: 15px; font-weight: 500; }
  .search { width: 270px; min-width: 120px; height: 38px; display: flex; align-items: center; gap: 10px; padding: 0 14px; background: var(--raised); color: var(--muted); clip-path: var(--pill); }
  .search:focus-within { background: color-mix(in srgb, var(--accent) 24%, var(--raised)); }
  .search input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 15px; }
  .search input::placeholder { color: var(--muted); opacity: 1; }
  .clear, .action { flex: 0 0 auto; padding: 10px 14px; }
  .card { padding: 8px; background: var(--surface); clip-path: var(--pill); }
  .download { display: flex; align-items: center; gap: 16px; margin-bottom: 10px; padding: 16px 18px; background: var(--surface); clip-path: var(--pill); }
  .file-icon { width: 44px; height: 44px; flex: 0 0 auto; display: grid; place-items: center; background: var(--raised); color: var(--accent); clip-path: var(--notch); }
  .copy { min-width: 0; flex: 1; display: grid; gap: 5px; }
  .copy strong { font-size: 16px; font-weight: 500; overflow-wrap: anywhere; }
  small, time { color: var(--muted); font-size: 13px; }
  small.failed { color: var(--danger); }
  .bar { height: 8px; background: var(--raised); }
  .bar i { display: block; height: 100%; background: var(--accent); }
  .row { width: 100%; min-width: 0; min-height: 42px; display: flex; align-items: center; gap: 14px; padding: 6px 12px; border: 0; background: transparent; color: var(--ink); text-align: left; clip-path: var(--notch); }
  .row:hover, .remove:hover { background: var(--hover); }
  .row strong, .row small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row strong { font-size: 15px; font-weight: 400; }
  .row small { flex: 1; }
  time { flex: 0 0 auto; }
  .bookmark { display: flex; align-items: center; gap: 4px; }
  .remove { width: 34px; height: 34px; flex: 0 0 auto; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--muted); clip-path: var(--notch); }
  .empty { padding: 90px 20px; display: grid; justify-items: center; gap: 10px; color: var(--muted); text-align: center; }
  .empty strong { margin-top: 12px; color: var(--ink); font-size: 19px; font-weight: 500; }
  @media (max-width: 900px) {
    .internal { grid-template-columns: 62px minmax(0, 1fr); }
    nav { padding: 24px 6px; }
    nav span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .scroll { padding: 24px 20px 48px; }
  }
</style>
