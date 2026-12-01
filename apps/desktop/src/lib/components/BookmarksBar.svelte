<script lang="ts">
  import { browserStore } from '../stores/browser';
  import type { Bookmark } from '../browser/types';
  import Icon from './Icon.svelte';
  import SiteTile from './SiteTile.svelte';

  export let bookmarks: readonly Bookmark[];
</script>

<nav class="bookmarks-bar" aria-label="Bookmarks bar">
  {#each bookmarks.slice(0, 12) as bookmark (bookmark.id)}
    <button title={bookmark.url} onclick={() => browserStore.navigate(bookmark.url)}>
      <SiteTile title={bookmark.title} /><span>{bookmark.title}</span>
    </button>
  {/each}
  <button class="all" onclick={() => browserStore.openPage('dino://bookmarks')}><Icon name="bookmark" size={11} /><span>All bookmarks</span></button>
</nav>

<style>
  .bookmarks-bar { height: 34px; flex: 0 0 auto; display: flex; align-items: center; gap: 2px; padding: 0 8px 4px; background: var(--raised); overflow: hidden; }
  button { min-width: 0; max-width: 170px; height: 28px; display: flex; align-items: center; gap: 8px; padding: 0 10px; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); font-size: 13px; }
  button:hover { background: var(--hover); }
  span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .all { flex: 0 0 auto; margin-left: auto; color: var(--muted); }
</style>
