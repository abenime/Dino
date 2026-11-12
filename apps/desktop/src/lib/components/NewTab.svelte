<script lang="ts">
  import { getDino, getTheme } from '../browser/themes';
  import type { BrowserState, BrowserTab } from '../browser/types';
  import DinoAvatar from './DinoAvatar.svelte';
  import Icon from './Icon.svelte';

  export let state: BrowserState;
  export let tab: BrowserTab;
  export let onNavigate: (value: string, tabId?: string) => void;

  let query = '';
  $: dino = getDino(state.settings.dinoId);
  $: theme = getTheme(state.settings.themeId);
  $: recent = state.history.slice(0, 4);
  $: favorites = state.bookmarks.slice(0, 6);

  function submit(): void {
    if (!query.trim()) return;
    onNavigate(query, tab.id);
  }
</script>

<section class="new-tab">
  <img class="theme-scene" src={theme.assetUrl} alt="" draggable="false" />
  <div class="scanlines"></div>
  <div class="moon"></div>
  <div class="hero">
    <div class="dino-wrap"><DinoAvatar dinoId={state.settings.dinoId} size={116} animated={!state.settings.reducedMotion} /></div>
    <div class="hero-copy">
      <span class="eyebrow">CRYPT CONNECTION: STABLE</span>
      <h1>Good evening, <em>survivor.</em></h1>
      <p>{dino.displayName} is watching the wires. Search the web before the signal fades.</p>
    </div>
  </div>

  <form class="new-search" onsubmit={(event) => { event.preventDefault(); submit(); }}>
    <Icon name="search" size={20} />
    <input bind:value={query} aria-label="Search the web" placeholder="Search the web or enter a URL" autocomplete="off" spellcheck="false" />
    <kbd>ENTER</kbd>
  </form>

  {#if favorites.length > 0}
    <div class="section-heading"><span>BOOKMARKED RELICS</span><i></i></div>
    <div class="shortcut-grid">
      {#each favorites as bookmark}
        <button class="shortcut" onclick={() => onNavigate(bookmark.url, tab.id)} title={bookmark.url}>
          <span class="sigil">{bookmark.title.slice(0, 1).toUpperCase()}</span>
          <strong>{bookmark.title}</strong>
          <small>{new URL(bookmark.url).hostname}</small>
        </button>
      {/each}
    </div>
  {:else}
    <div class="section-heading"><span>NIGHT ROUTES</span><i></i></div>
    <div class="shortcut-grid defaults">
      <button class="shortcut" onclick={() => onNavigate('https://developer.mozilla.org', tab.id)}><span class="sigil">M</span><strong>MDN</strong><small>developer.mozilla.org</small></button>
      <button class="shortcut" onclick={() => onNavigate('https://github.com', tab.id)}><span class="sigil">G</span><strong>GitHub</strong><small>github.com</small></button>
      <button class="shortcut" onclick={() => onNavigate('https://www.wikipedia.org', tab.id)}><span class="sigil">W</span><strong>Wikipedia</strong><small>wikipedia.org</small></button>
      <button class="shortcut" onclick={() => onNavigate('https://news.ycombinator.com', tab.id)}><span class="sigil">Y</span><strong>Hacker News</strong><small>news.ycombinator.com</small></button>
    </div>
  {/if}

  <div class="bottom-row">
    <div class="privacy-line"><Icon name="shield" size={14} /><span>Local history · no analytics · tracker rules on-device</span></div>
    {#if recent.length}<span class="last-visit">Last haunt: {recent[0].title}</span>{/if}
  </div>
</section>

<style>
  .new-tab { position: relative; height: 100%; min-height: 420px; overflow: auto; padding: clamp(34px, 7vh, 74px) clamp(28px, 7vw, 92px) 34px; background: radial-gradient(circle at 78% 18%, color-mix(in srgb, var(--accent2) 10%, transparent), transparent 26%), linear-gradient(150deg, var(--void), color-mix(in srgb, var(--surface) 93%, var(--accent))); }
  .theme-scene { position: absolute; inset: 0 0 auto auto; width: min(58%, 640px); height: min(56%, 420px); object-fit: cover; object-position: right top; opacity: .24; image-rendering: pixelated; pointer-events: none; user-select: none; }
  .scanlines { position: absolute; inset: 0; pointer-events: none; opacity: .18; background: repeating-linear-gradient(0deg, transparent 0 4px, #ffffff0a 4px 5px); mask-image: linear-gradient(to bottom, #000 0 70%, transparent); }
  .moon { position: absolute; right: 8%; top: 8%; width: 130px; height: 130px; border-radius: 50%; background: color-mix(in srgb, var(--accent2) 14%, var(--raised)); box-shadow: 0 0 80px color-mix(in srgb, var(--accent2) 10%, transparent); opacity: .65; }
  .moon::after { content: ''; position: absolute; inset: 12px 4px 4px 20px; border-radius: 50%; background: var(--void); }
  .hero { position: relative; z-index: 1; display: flex; align-items: center; max-width: 760px; margin: 0 auto 32px; gap: 26px; }
  .dino-wrap { width: 136px; height: 136px; flex: 0 0 auto; display: grid; place-items: center; border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent); background: color-mix(in srgb, var(--surface) 82%, transparent); clip-path: polygon(0 0, calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px)); }
  .eyebrow { color: var(--accent); font: 700 8px/1 var(--pixel); letter-spacing: .19em; }
  h1 { margin: 12px 0 8px; font: 700 clamp(28px, 4vw, 48px)/1 var(--display); letter-spacing: -.035em; }
  h1 em { color: var(--accent); font-style: normal; }
  .hero-copy p { margin: 0; max-width: 500px; color: var(--muted); line-height: 1.55; font-size: 13px; }
  .new-search { position: relative; z-index: 1; max-width: 760px; height: 54px; margin: 0 auto 38px; display: flex; align-items: center; gap: 13px; padding: 0 16px; color: var(--muted); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--raised)); background: color-mix(in srgb, var(--surface) 94%, transparent); box-shadow: 0 16px 50px #0004, inset 3px 0 var(--accent); }
  .new-search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent), 0 18px 55px #0006, inset 3px 0 var(--accent); }
  input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font-size: 15px; }
  kbd { color: var(--muted); border: 1px solid var(--raised); padding: 5px 7px; font: 700 8px/1 var(--pixel); }
  .section-heading { position: relative; z-index: 1; max-width: 760px; margin: 0 auto 13px; display: flex; align-items: center; gap: 13px; color: var(--muted); font: 700 8px/1 var(--pixel); letter-spacing: .15em; }
  .section-heading i { height: 1px; flex: 1; background: color-mix(in srgb, var(--muted) 17%, transparent); }
  .shortcut-grid { position: relative; z-index: 1; max-width: 760px; margin: 0 auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .shortcut-grid.defaults { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .shortcut { min-width: 0; padding: 14px; display: grid; grid-template-columns: 34px minmax(0,1fr); column-gap: 10px; text-align: left; border: 1px solid color-mix(in srgb, var(--muted) 14%, transparent); background: color-mix(in srgb, var(--surface) 75%, transparent); color: var(--ink); }
  .shortcut:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); background: color-mix(in srgb, var(--raised) 85%, transparent); transform: translateY(-2px); }
  .sigil { grid-row: 1 / 3; width: 34px; height: 34px; display: grid; place-items: center; color: var(--void); background: var(--accent); font: 700 13px/1 var(--pixel); clip-path: polygon(0 0,100% 0,100% 75%,75% 75%,75% 100%,0 100%); }
  .shortcut strong, .shortcut small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .shortcut strong { font-size: 12px; }
  .shortcut small { color: var(--muted); font-size: 10px; }
  .bottom-row { position: relative; z-index: 1; max-width: 760px; margin: 32px auto 0; display: flex; justify-content: space-between; color: var(--muted); font-size: 10px; }
  .privacy-line { display: flex; align-items: center; gap: 7px; color: color-mix(in srgb, var(--accent) 70%, var(--muted)); }
  @media (max-width: 760px) { .hero { justify-content: center; text-align: center; } .dino-wrap { display: none; } .shortcut-grid, .shortcut-grid.defaults { grid-template-columns: repeat(2,minmax(0,1fr)); } .last-visit { display: none; } }
</style>
