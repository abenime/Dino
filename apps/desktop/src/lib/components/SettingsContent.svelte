<script lang="ts">
  import { SEARCH_ENGINES } from '../browser/omnibox';
  import { DINOS, THEMES } from '../browser/themes';
  import type { BrowserState, DinoId, SearchEngineId, ThemeId } from '../browser/types';
  import { browserStore } from '../stores/browser';
  import { isLinuxRuntime } from '../bridge/desktop';
  import DefaultBrowser from './DefaultBrowser.svelte';
  import DinoAvatar from './DinoAvatar.svelte';

  export let state: BrowserState;
</script>

<div class="settings-stack">
  <section class="setting-group">
    <div class="section-title"><span>Appearance</span></div>
    <label class="field-label" for="theme">Theme</label>
    <div class="theme-grid">
      {#each THEMES as theme}
        <button class:active={state.settings.themeId === theme.id} class="theme-swatch" title={theme.displayName} onclick={() => browserStore.updateSettings({ themeId: theme.id as ThemeId })}>
          <img src={theme.assetUrl} alt="" draggable="false" />{theme.displayName}
        </button>
      {/each}
    </div>
    <div class="field-label">Dino</div>
    <div class="dino-grid">
      {#each DINOS as dino}
        <button class:active={state.settings.dinoId === dino.id} title={dino.displayName} onclick={() => browserStore.updateSettings({ dinoId: dino.id as DinoId })}>
          <DinoAvatar dinoId={dino.id} size={128} /><span>{dino.displayName}</span>
        </button>
      {/each}
    </div>
    <button class="wide secondary" onclick={() => browserStore.replayAwakening()}>Replay awakening</button>
  </section>

  <section class="setting-group">
    <div class="section-title"><span>Browsing</span></div>
    {#if isLinuxRuntime()}<DefaultBrowser />{/if}
    <label class="select-row"><span>Search engine<small>Queries go directly to your provider.</small></span><select value={state.settings.searchEngine} onchange={(event) => browserStore.updateSettings({ searchEngine: event.currentTarget.value as SearchEngineId })}>{#each Object.entries(SEARCH_ENGINES) as [id, name]}<option value={id}>{name}</option>{/each}</select></label>
    <label class="toggle-row"><span>Block known trackers<small>Shared 18-domain hostname policy, no remote request.</small></span><input type="checkbox" checked={state.settings.blockingEnabled} onchange={(event) => browserStore.updateSettings({ blockingEnabled: event.currentTarget.checked })} /></label>
    <label class="toggle-row"><span>Show bookmarks bar<small>Appears once you have saved a page.</small></span><input type="checkbox" checked={state.settings.showFavorites} onchange={(event) => browserStore.updateSettings({ showFavorites: event.currentTarget.checked })} /></label>
    <label class="toggle-row"><span>Restore session<small>Private tabs are always excluded.</small></span><input type="checkbox" checked={state.settings.restoreSession} onchange={(event) => browserStore.updateSettings({ restoreSession: event.currentTarget.checked })} /></label>
    <label class="range-row"><span>Sleep background tabs after <strong>{state.settings.sleepAfterMinutes} min</strong></span><input type="range" min="1" max="60" step="1" value={state.settings.sleepAfterMinutes} oninput={(event) => browserStore.updateSettings({ sleepAfterMinutes: Number(event.currentTarget.value) })} /></label>
  </section>

  <section class="setting-group">
    <div class="section-title"><span>Motion and sound</span></div>
    <label class="toggle-row"><span>Reduce motion<small>Uses a short fade for the awakening.</small></span><input type="checkbox" checked={state.settings.reducedMotion} onchange={(event) => browserStore.updateSettings({ reducedMotion: event.currentTarget.checked })} /></label>
    <label class="toggle-row"><span>Mute effects<small>No sound ships in this fallback build.</small></span><input type="checkbox" checked={state.settings.muted} onchange={(event) => browserStore.updateSettings({ muted: event.currentTarget.checked })} /></label>
  </section>

  <section class="setting-group danger-zone">
    <div class="section-title"><span>Privacy</span></div>
    <p>History and browser-shell state stay on this device. So do cookies and other website data.</p>
    <button class="wide danger" onclick={() => browserStore.clearHistory()}>Clear local history</button>
    <button class="wide danger" onclick={() => { if (window.confirm('Clear cookies, cache, and site storage for all websites?')) browserStore.clearBrowserData(); }}>Clear website data</button>
  </section>
</div>

<style>
  .section-title { min-height: 32px; display: flex; align-items: center; }
  .settings-stack { display: grid; gap: 14px; }
  .setting-group { padding: 10px 16px 16px; background: color-mix(in srgb, var(--raised) 60%, var(--surface)); clip-path: var(--pill); }
  .setting-group > .section-title { color: var(--ink); font-size: 16px; font-weight: 500; }
  .field-label { display: block; margin: 10px 0 8px; color: var(--muted); font-size: 13px; }
  .theme-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .theme-swatch, .dino-grid button { border: 0; background: var(--surface); color: var(--muted); clip-path: var(--notch); }
  .theme-swatch { min-width: 0; padding: 6px; display: grid; gap: 7px; font-size: 13px; }
  .theme-swatch img { width: 100%; height: 64px; object-fit: cover; image-rendering: pixelated; }
  .theme-swatch:hover, .dino-grid button:hover { color: var(--ink); background: var(--raised); }
  .theme-swatch.active, .dino-grid button.active { background: var(--accent); color: var(--void); }
  .dino-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .dino-grid button { min-width: 0; padding: 10px 4px 8px; display: grid; justify-items: center; gap: 8px; }
  .dino-grid button.active { background: color-mix(in srgb, var(--accent) 28%, var(--surface)); color: var(--ink); }
  .dino-grid span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
  .select-row, .toggle-row, .range-row { min-height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 14px; border-top: 2px solid var(--surface); font-size: 15px; }
  .section-title + .select-row, .section-title + .toggle-row { border-top: 0; }
  .select-row span, .toggle-row span { display: grid; gap: 2px; }
  .range-row strong { font-weight: 400; color: var(--accent); }
  label small { color: var(--muted); font-size: 13px; line-height: 1.35; }
  select { max-width: 150px; padding: 8px; border: 0; background: var(--surface); color: var(--ink); font-size: 14px; }
  /* Square pixel switch. */
  input[type='checkbox'] { position: relative; width: 36px; height: 20px; flex: 0 0 auto; margin: 0; appearance: none; background: var(--secondary); cursor: pointer; clip-path: var(--notch); }
  input[type='checkbox']::after { content: ''; position: absolute; left: 4px; top: 4px; width: 12px; height: 12px; background: var(--ink); }
  input[type='checkbox']:checked { background: var(--accent); }
  input[type='checkbox']:checked::after { left: 20px; background: var(--void); }
  input[type='checkbox']:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
  .range-row { display: grid; padding: 14px 0 4px; }
  .range-row input { width: 100%; height: 20px; margin: 0; appearance: none; background: linear-gradient(var(--secondary) 0 0) center / 100% 4px no-repeat; cursor: pointer; }
  .range-row input::-webkit-slider-thumb { appearance: none; width: 12px; height: 20px; background: var(--accent); }
  .wide { width: 100%; margin-top: 10px; padding: 11px; border: 0; background: var(--surface); clip-path: var(--notch); }
  .wide:hover { background: color-mix(in srgb, var(--ink) 12%, var(--surface)); }
  .danger-zone p { margin: 4px 0; color: var(--muted); font-size: 13px; line-height: 1.45; }
  .danger { color: var(--danger); }
</style>
