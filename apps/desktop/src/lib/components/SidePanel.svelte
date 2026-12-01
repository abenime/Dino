<script lang="ts">
  import { DINOS, THEMES } from '../browser/themes';
  import { formatBytes, formatRelativeTime } from '../browser/format';
  import { browserStore } from '../stores/browser';
  import type { BrowserState, DinoId, SearchEngineId, ThemeId } from '../browser/types';
  import DinoAvatar from './DinoAvatar.svelte';
  import Icon from './Icon.svelte';
  import SiteTile from './SiteTile.svelte';

  export let state: BrowserState;

  function open(url: string): void {
    browserStore.navigate(url);
  }
</script>

{#if state.panel}
  <aside class="panel" aria-label={`${state.panel} panel`}>
    <header>
      <h2>{state.panel}</h2>
      <button aria-label="Close panel" onclick={() => browserStore.setPanel(null)}><Icon name="close" /></button>
    </header>

    <nav class="panel-tabs" aria-label="Browser collections">
      <button class:active={state.panel === 'bookmarks'} onclick={() => browserStore.setPanel('bookmarks')}><Icon name="bookmark" size={22} /> Bookmarks</button>
      <button class:active={state.panel === 'history'} onclick={() => browserStore.setPanel('history')}><Icon name="history" size={22} /> History</button>
      <button class:active={state.panel === 'downloads'} onclick={() => browserStore.setPanel('downloads')}><Icon name="download" size={22} /> Downloads</button>
      <button class:active={state.panel === 'settings'} onclick={() => browserStore.setPanel('settings')}><Icon name="settings" size={22} /> Settings</button>
    </nav>

    <div class="panel-content">
      {#if state.panel === 'bookmarks'}
        <div class="section-title"><span>Saved pages</span><strong>{state.bookmarks.length}</strong></div>
        {#if state.bookmarks.length}
          <div class="item-list">
            {#each state.bookmarks.slice(0, 100) as bookmark (bookmark.id)}
              <button class="list-item" onclick={() => open(bookmark.url)}>
                <SiteTile title={bookmark.title} size={24} />
                <span class="item-copy"><strong>{bookmark.title}</strong><small>{new URL(bookmark.url).hostname}</small></span>
                <Icon name="external" size={11} />
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty"><Icon name="bookmark" size={33} /><strong>No bookmarks yet</strong><span>Click the star in the address bar to keep a page.</span></div>
        {/if}
      {:else if state.panel === 'history'}
        <div class="section-title"><span>Recent</span><button class="text-button" onclick={() => browserStore.clearHistory()}>Clear</button></div>
        {#if state.history.length}
          <div class="item-list">
            {#each state.history.slice(0, 100) as entry (entry.id)}
              <button class="list-item" onclick={() => open(entry.url)}>
                <span class="item-icon"><Icon name="history" size={11} /></span>
                <span class="item-copy"><strong>{entry.title}</strong><small>{new URL(entry.url).hostname} · {formatRelativeTime(entry.visitedAt)}</small></span>
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty"><Icon name="history" size={33} /><strong>No history yet</strong><span>Private tabs never appear here.</span></div>
        {/if}
      {:else if state.panel === 'downloads'}
        <div class="section-title"><span>Recent downloads</span><button class="text-button" onclick={() => browserStore.clearDownloads()}>Clear finished</button></div>
        <div class="secure-note"><Icon name="shield" size={11} /><span>Downloads start only after approval and save to WebView2's proposed Downloads location. Executables never launch automatically.</span></div>
        {#if state.downloads.length}
          <div class="item-list">
            {#each state.downloads as item (item.id)}
              <div class="list-item download-item">
                <span class="item-icon"><Icon name="download" size={11} /></span>
                <span class="item-copy"><strong>{item.fileName}</strong><small>{item.status} · {formatBytes(item.receivedBytes)}{item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}</small></span>
                {#if item.status === 'awaiting-confirmation'}
                  <span class="download-actions">
                    <button class="approve" onclick={() => browserStore.decideDownload(item.id, true)}>Save</button>
                    <button onclick={() => browserStore.decideDownload(item.id, false)}>Cancel</button>
                  </span>
                {/if}
              </div>
            {/each}
          </div>
        {:else}
          <div class="empty"><Icon name="download" size={33} /><strong>No downloads yet</strong><span>Files you download will appear here.</span></div>
        {/if}
      {:else if state.panel === 'settings'}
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
            <label class="select-row"><span>Search engine<small>Queries go directly to your provider.</small></span><select value={state.settings.searchEngine} onchange={(event) => browserStore.updateSettings({ searchEngine: event.currentTarget.value as SearchEngineId })}><option value="duckduckgo">DuckDuckGo</option><option value="brave">Brave Search</option><option value="bing">Bing</option></select></label>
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
            <p>History and browser-shell state stay on this device. Website data belongs to the WebView2 profile.</p>
            <button class="wide danger" onclick={() => browserStore.clearHistory()}>Clear local history</button>
            <button class="wide danger" onclick={() => { if (window.confirm('Clear cookies, cache, and site storage for the WebView2 profile?')) browserStore.clearBrowserData(); }}>Clear website data</button>
          </section>
        </div>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .panel { position: absolute; z-index: 45; right: 0; top: 0; bottom: 0; width: min(420px, 92vw); display: grid; grid-template-rows: auto auto minmax(0,1fr); border-left: 2px solid var(--void); background: var(--surface); }
  header { height: 58px; padding: 0 12px 0 20px; display: flex; justify-content: space-between; align-items: center; }
  h2 { margin: 0; text-transform: capitalize; font-size: 21px; font-weight: 500; }
  header button { width: 34px; height: 34px; padding: 0; display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); clip-path: var(--pill); }
  header button:hover { background: var(--hover); }
  .panel-tabs { display: grid; grid-template-columns: repeat(4,1fr); padding: 0 12px; border-bottom: 2px solid var(--raised); }
  .panel-tabs button { padding: 10px 2px 12px; display: grid; justify-items: center; gap: 8px; border: 0; background: transparent; color: var(--muted); font-size: 13px; }
  .panel-tabs button:hover { color: var(--ink); }
  .panel-tabs button.active { color: var(--accent); box-shadow: inset 0 -4px var(--accent); }
  .panel-content { min-height: 0; overflow-y: auto; padding: 14px 16px 20px; }
  .section-title { min-height: 32px; display: flex; align-items: center; justify-content: space-between; color: var(--muted); font-size: 14px; }
  .section-title strong { font-weight: 400; }
  .text-button { padding: 6px 10px; border: 0; background: transparent; color: var(--accent); font-size: 14px; clip-path: var(--notch); }
  .text-button:hover { background: var(--hover); }
  .item-list { display: grid; gap: 2px; }
  .list-item { width: 100%; min-height: 54px; display: flex; align-items: center; gap: 14px; padding: 8px 10px; text-align: left; border: 0; background: transparent; color: var(--ink); clip-path: var(--notch); }
  button.list-item:hover { background: var(--hover); }
  .item-icon { width: 24px; height: 24px; flex: 0 0 auto; display: grid; place-items: center; color: var(--muted); }
  .item-copy { min-width: 0; flex: 1; display: grid; gap: 2px; }
  .item-copy strong, .item-copy small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item-copy strong { font-size: 15px; font-weight: 400; }
  .item-copy small { color: var(--muted); font-size: 13px; }
  .download-actions { display: flex; gap: 5px; }
  .download-actions button { padding: 7px 11px; border: 0; background: var(--raised); color: var(--ink); font-size: 13px; clip-path: var(--notch); }
  .download-actions button.approve { background: var(--accent); color: var(--void); }
  .empty { min-height: 260px; display: grid; place-content: center; justify-items: center; gap: 10px; text-align: center; color: var(--muted); }
  .empty strong { margin-top: 8px; color: var(--ink); font-size: 17px; font-weight: 500; }
  .empty span { max-width: 250px; line-height: 1.45; }
  .secure-note { margin: 4px 0 12px; padding: 12px; display: flex; gap: 12px; background: var(--raised); color: var(--muted); clip-path: var(--notch); font-size: 13px; line-height: 1.45; }
  .settings-stack { display: grid; gap: 14px; }
  .setting-group { padding: 10px 16px 16px; background: color-mix(in srgb, var(--raised) 60%, var(--surface)); clip-path: var(--pill); }
  .setting-group > .section-title { color: var(--ink); font-size: 16px; font-weight: 500; }
  .field-label { display: block; margin: 10px 0 8px; color: var(--muted); font-size: 13px; }
  .theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .theme-swatch, .dino-grid button { border: 0; background: var(--surface); color: var(--muted); clip-path: var(--notch); }
  .theme-swatch { min-width: 0; padding: 6px; display: grid; gap: 7px; font-size: 13px; }
  .theme-swatch img { width: 100%; height: 64px; object-fit: cover; image-rendering: pixelated; }
  .theme-swatch:hover, .dino-grid button:hover { color: var(--ink); background: var(--raised); }
  .theme-swatch.active, .dino-grid button.active { background: var(--accent); color: var(--void); }
  .dino-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 6px; }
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
