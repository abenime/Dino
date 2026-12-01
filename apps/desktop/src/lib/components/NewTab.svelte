<script lang="ts">
  import { SEARCH_ENGINES } from '../browser/omnibox';
  import type { BrowserState, BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';
  import PixelScene from './PixelScene.svelte';
  import SiteTile from './SiteTile.svelte';
  import { pixelPath } from './pixelIcons';

  export let state: BrowserState;
  export let tab: BrowserTab;
  export let onNavigate: (value: string, tabId?: string) => void;

  const DEFAULT_SHORTCUTS = [
    { title: 'MDN', url: 'https://developer.mozilla.org' },
    { title: 'GitHub', url: 'https://github.com' },
    { title: 'Wikipedia', url: 'https://www.wikipedia.org' },
    { title: 'Hacker News', url: 'https://news.ycombinator.com' },
  ];
  const WORDMARK = [
    '#####..####.##...##..####',
    '##..##..##..###..##.##..##',
    '##..##..##..####.##.##..##',
    '##..##..##..##.####.##..##',
    '##..##..##..##..###.##..##',
    '##..##..##..##...##.##..##',
    '#####..####.##...##..####',
  ];

  let query = '';
  $: shortcuts = state.bookmarks.length ? state.bookmarks.slice(0, 5) : DEFAULT_SHORTCUTS;

  function submit(): void {
    if (!query.trim()) return;
    onNavigate(query, tab.id);
  }
</script>

<section class="new-tab">
  <PixelScene dinoId={state.settings.dinoId} />
  <div class="content">
    <h1 aria-label="Dino">
      <svg viewBox="0 0 26 8" shape-rendering="crispEdges" aria-hidden="true">
        <path d={pixelPath(WORDMARK)} fill="var(--secondary)" transform="translate(0 1)" />
        <path d={pixelPath(WORDMARK)} fill="var(--ink)" />
      </svg>
    </h1>

    <form class="new-search" onsubmit={(event) => { event.preventDefault(); submit(); }}>
      <div class="search-inner">
        <Icon name="search" />
        <input bind:value={query} aria-label="Search the web" placeholder={`Search with ${SEARCH_ENGINES[state.settings.searchEngine]} or enter address`} autocomplete="off" spellcheck="false" />
        <button class="go" aria-label="Go"><Icon name="forward" /></button>
      </div>
    </form>

    <div class="shortcuts">
      {#each shortcuts as shortcut (shortcut.url)}
        <button class="shortcut" onclick={() => onNavigate(shortcut.url, tab.id)} title={shortcut.url}>
          <span class="disc"><SiteTile title={shortcut.title} size={24} /></span>
          <span>{shortcut.title}</span>
        </button>
      {/each}
    </div>
  </div>
  <p class="hint">Press <kbd>Space</kbd> to play</p>
</section>

<style>
  .new-tab { container-type: inline-size; position: relative; height: 100%; overflow: hidden; background: var(--void); }
  .content { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; padding: clamp(24px, 11vh, 120px) 24px 84px; overflow: auto; }
  h1 { margin: 0 0 30px; line-height: 0; }
  h1 svg { width: 260px; height: 80px; }
  .new-search { width: min(580px, 100%); height: 50px; flex: 0 0 auto; padding: 2px; background: var(--raised); clip-path: var(--pill); }
  .new-search:hover { background: color-mix(in srgb, var(--ink) 8%, var(--raised)); }
  .new-search:focus-within { background: var(--accent); }
  .search-inner { height: 100%; display: flex; align-items: center; gap: 14px; padding: 0 8px 0 16px; color: var(--muted); clip-path: var(--pill); }
  .new-search:focus-within .search-inner { background: var(--raised); }
  input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 17px; }
  input::placeholder { color: var(--muted); opacity: 1; }
  .go { width: 34px; height: 34px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--accent); clip-path: var(--notch); }
  .go:hover { background: var(--hover); }
  .shortcuts { width: min(600px, 100%); display: flex; flex-wrap: wrap; justify-content: center; margin-top: 30px; }
  .shortcut { width: 112px; height: 108px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 8px; border: 0; background: transparent; color: var(--ink); font-size: 14px; clip-path: var(--notch); }
  .shortcut:hover { background: var(--hover); }
  .hint { position: absolute; left: 50%; bottom: 40px; margin: 0; padding: 7px 14px; transform: translateX(-50%); background: var(--void); color: var(--muted); white-space: nowrap; pointer-events: none; clip-path: var(--notch); }
  /* In a narrow split, sit to the right so the dino stays visible. */
  @container (max-width: 760px) { .hint { left: auto; right: 24px; transform: none; } }
  kbd { padding: 2px 8px; background: var(--raised); color: var(--ink); font: inherit; clip-path: var(--notch); }
  .disc { width: 48px; height: 48px; display: grid; place-items: center; background: var(--raised); clip-path: var(--pill); }
  .shortcut > span:last-child { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
