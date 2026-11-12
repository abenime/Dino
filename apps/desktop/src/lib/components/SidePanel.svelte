<script lang="ts">
  import { DINOS, THEMES } from '../browser/themes';
  import { formatBytes, formatRelativeTime } from '../browser/format';
  import { browserStore } from '../stores/browser';
  import type { BrowserState, DinoId, SearchEngineId, ThemeId } from '../browser/types';
  import DinoAvatar from './DinoAvatar.svelte';
  import Icon from './Icon.svelte';

  export let state: BrowserState;

  function open(url: string): void {
    browserStore.navigate(url);
  }
</script>

{#if state.panel}
  <aside class="panel" aria-label={`${state.panel} panel`}>
    <header>
      <div>
        <span class="eyebrow">DINO ARCHIVE</span>
        <h2>{state.panel}</h2>
      </div>
      <button aria-label="Close panel" onclick={() => browserStore.setPanel(null)}><Icon name="close" /></button>
    </header>

    <nav class="panel-tabs" aria-label="Browser collections">
      <button class:active={state.panel === 'bookmarks'} onclick={() => browserStore.setPanel('bookmarks')}><Icon name="bookmark" size={14} /> Bookmarks</button>
      <button class:active={state.panel === 'history'} onclick={() => browserStore.setPanel('history')}><Icon name="history" size={14} /> History</button>
      <button class:active={state.panel === 'downloads'} onclick={() => browserStore.setPanel('downloads')}><Icon name="download" size={14} /> Downloads</button>
      <button class:active={state.panel === 'settings'} onclick={() => browserStore.setPanel('settings')}><Icon name="settings" size={14} /> Settings</button>
    </nav>

    <div class="panel-content">
      {#if state.panel === 'bookmarks'}
        <div class="section-title"><span>SAVED RELICS</span><strong>{state.bookmarks.length}</strong></div>
        {#if state.bookmarks.length}
          <div class="item-list">
            {#each state.bookmarks.slice(0, 100) as bookmark (bookmark.id)}
              <button class="list-item" onclick={() => open(bookmark.url)}>
                <span class="item-icon">{bookmark.title.slice(0, 1).toUpperCase()}</span>
                <span class="item-copy"><strong>{bookmark.title}</strong><small>{new URL(bookmark.url).hostname}</small></span>
                <Icon name="external" size={13} />
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty"><Icon name="bookmark" size={26} /><strong>No relics yet</strong><span>Use the star in the address bar to keep a page.</span></div>
        {/if}
      {:else if state.panel === 'history'}
        <div class="section-title"><span>RECENT HAUNTS</span><button class="text-button" onclick={() => browserStore.clearHistory()}>Clear</button></div>
        {#if state.history.length}
          <div class="item-list">
            {#each state.history.slice(0, 100) as entry (entry.id)}
              <button class="list-item" onclick={() => open(entry.url)}>
                <span class="item-icon history-icon"><Icon name="history" size={14} /></span>
                <span class="item-copy"><strong>{entry.title}</strong><small>{new URL(entry.url).hostname} · {formatRelativeTime(entry.visitedAt)}</small></span>
              </button>
            {/each}
          </div>
        {:else}
          <div class="empty"><Icon name="history" size={26} /><strong>The trail is clean</strong><span>Private tabs never appear here.</span></div>
        {/if}
      {:else if state.panel === 'downloads'}
        <div class="section-title"><span>CAPTURED FILES</span><button class="text-button" onclick={() => browserStore.clearDownloads()}>Clear finished</button></div>
        <div class="secure-note"><Icon name="shield" size={15} /><span>Downloads start only after approval and save to WebView2's proposed Downloads location. Executables never launch automatically.</span></div>
        {#if state.downloads.length}
          <div class="item-list">
            {#each state.downloads as item (item.id)}
              <div class="list-item download-item">
                <span class="item-icon"><Icon name="download" size={14} /></span>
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
          <div class="empty"><Icon name="download" size={26} /><strong>Nothing captured</strong><span>WebView2 download events will appear here on Windows.</span></div>
        {/if}
      {:else if state.panel === 'settings'}
        <div class="settings-stack">
          <section class="setting-group">
            <div class="section-title"><span>COSTUME</span></div>
            <label class="field-label" for="theme">Shell theme</label>
            <div class="theme-grid">
              {#each THEMES as theme}
                <button class:active={state.settings.themeId === theme.id} class="theme-swatch" title={theme.displayName} onclick={() => browserStore.updateSettings({ themeId: theme.id as ThemeId })}>
                  <span style={`--swatch:${theme.palette.accent};--swatch2:${theme.palette.secondary}`}></span>{theme.displayName}
                </button>
              {/each}
            </div>
            <div class="field-label">Dino</div>
            <div class="dino-grid">
              {#each DINOS as dino}
                <button class:active={state.settings.dinoId === dino.id} title={dino.displayName} onclick={() => browserStore.updateSettings({ dinoId: dino.id as DinoId })}>
                  <DinoAvatar dinoId={dino.id} size={42} /><span>{dino.displayName}</span>
                </button>
              {/each}
            </div>
            <button class="wide secondary" onclick={() => browserStore.replayAwakening()}>Replay awakening</button>
          </section>

          <section class="setting-group">
            <div class="section-title"><span>BROWSING</span></div>
            <label class="select-row"><span>Search engine<small>Queries go directly to your provider.</small></span><select value={state.settings.searchEngine} onchange={(event) => browserStore.updateSettings({ searchEngine: event.currentTarget.value as SearchEngineId })}><option value="duckduckgo">DuckDuckGo</option><option value="brave">Brave Search</option><option value="bing">Bing</option></select></label>
            <label class="toggle-row"><span>Block known trackers<small>Shared 18-domain hostname policy, no remote request.</small></span><input type="checkbox" checked={state.settings.blockingEnabled} onchange={(event) => browserStore.updateSettings({ blockingEnabled: event.currentTarget.checked })} /></label>
            <label class="toggle-row"><span>Restore session<small>Private tabs are always excluded.</small></span><input type="checkbox" checked={state.settings.restoreSession} onchange={(event) => browserStore.updateSettings({ restoreSession: event.currentTarget.checked })} /></label>
            <label class="range-row"><span>Sleep background tabs after <strong>{state.settings.sleepAfterMinutes} min</strong></span><input type="range" min="1" max="60" step="1" value={state.settings.sleepAfterMinutes} oninput={(event) => browserStore.updateSettings({ sleepAfterMinutes: Number(event.currentTarget.value) })} /></label>
          </section>

          <section class="setting-group">
            <div class="section-title"><span>ACCESSIBILITY & SOUND</span></div>
            <label class="toggle-row"><span>Reduce motion<small>Uses a short fade for the awakening.</small></span><input type="checkbox" checked={state.settings.reducedMotion} onchange={(event) => browserStore.updateSettings({ reducedMotion: event.currentTarget.checked })} /></label>
            <label class="toggle-row"><span>Mute effects<small>No sound ships in this fallback build.</small></span><input type="checkbox" checked={state.settings.muted} onchange={(event) => browserStore.updateSettings({ muted: event.currentTarget.checked })} /></label>
          </section>

          <section class="setting-group danger-zone">
            <div class="section-title"><span>LOCAL DATA</span></div>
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
  .panel { position: absolute; z-index: 45; right: 0; top: 0; bottom: 0; width: min(390px, 92vw); display: grid; grid-template-rows: auto auto minmax(0,1fr); border-left: 1px solid color-mix(in srgb, var(--accent) 22%, transparent); background: color-mix(in srgb, var(--surface) 98%, transparent); box-shadow: -20px 0 70px #0008; }
  header { height: 68px; padding: 14px 15px 12px 18px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid color-mix(in srgb, var(--muted) 13%, transparent); }
  header .eyebrow { color: var(--accent); font: 700 7px/1 var(--pixel); letter-spacing: .16em; }
  h2 { margin: 5px 0 0; text-transform: capitalize; font: 700 20px/1 var(--display); }
  header button { width: 30px; height: 30px; display: grid; place-items: center; border: 0; background: transparent; color: var(--muted); }
  .panel-tabs { display: grid; grid-template-columns: repeat(4,1fr); padding: 7px; gap: 3px; border-bottom: 1px solid color-mix(in srgb, var(--muted) 12%, transparent); }
  .panel-tabs button { padding: 8px 2px; display: grid; justify-items: center; gap: 5px; border: 0; background: transparent; color: var(--muted); font-size: 9px; }
  .panel-tabs button.active { color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, transparent); }
  .panel-content { min-height: 0; overflow-y: auto; padding: 14px; }
  .section-title { min-height: 27px; display: flex; align-items: center; justify-content: space-between; color: var(--muted); font: 700 8px/1 var(--pixel); letter-spacing: .14em; }
  .section-title strong { color: var(--accent); }
  .text-button { border: 0; background: transparent; color: var(--accent); font-size: 10px; }
  .item-list { display: grid; gap: 5px; }
  .list-item { width: 100%; min-height: 53px; display: flex; align-items: center; gap: 10px; padding: 8px; text-align: left; border: 1px solid transparent; background: color-mix(in srgb, var(--raised) 52%, transparent); color: var(--ink); }
  button.list-item:hover { border-color: color-mix(in srgb, var(--accent) 25%, transparent); background: var(--raised); }
  .item-icon { width: 32px; height: 32px; flex: 0 0 auto; display: grid; place-items: center; background: color-mix(in srgb, var(--accent) 13%, var(--surface)); color: var(--accent); font: 700 10px/1 var(--pixel); }
  .history-icon { color: var(--muted); }
  .item-copy { min-width: 0; flex: 1; display: grid; gap: 4px; }
  .item-copy strong, .item-copy small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item-copy strong { font-size: 11px; }
  .item-copy small { color: var(--muted); font-size: 9px; }
  .download-actions { display: flex; gap: 5px; }
  .download-actions button { min-width: 48px; padding: 6px; border: 1px solid color-mix(in srgb, var(--muted) 25%, transparent); background: transparent; color: var(--muted); font-size: 9px; }
  .download-actions button.approve { border-color: color-mix(in srgb, var(--accent) 55%, transparent); color: var(--accent); }
  .empty { min-height: 240px; display: grid; place-content: center; justify-items: center; gap: 9px; text-align: center; color: var(--muted); }
  .empty strong { color: var(--ink); font: 700 11px/1 var(--pixel); }
  .empty span { max-width: 220px; font-size: 11px; line-height: 1.5; }
  .secure-note { margin: 4px 0 12px; padding: 10px; display: flex; gap: 8px; color: color-mix(in srgb, var(--accent) 72%, var(--muted)); background: color-mix(in srgb, var(--accent) 7%, transparent); font-size: 10px; line-height: 1.45; }
  .settings-stack { display: grid; gap: 13px; }
  .setting-group { padding: 11px; border: 1px solid color-mix(in srgb, var(--muted) 13%, transparent); background: color-mix(in srgb, var(--raised) 35%, transparent); }
  .field-label { display: block; margin: 10px 0 7px; color: var(--muted); font-size: 10px; }
  .theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .theme-swatch { min-height: 36px; display: flex; align-items: center; gap: 7px; padding: 6px; text-align: left; border: 1px solid transparent; background: var(--surface); color: var(--muted); font-size: 9px; }
  .theme-swatch span { width: 22px; height: 22px; background: linear-gradient(135deg,var(--swatch) 50%,var(--swatch2) 50%); }
  .theme-swatch.active, .dino-grid button.active { border-color: var(--accent); color: var(--ink); }
  .dino-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 4px; }
  .dino-grid button { min-width: 0; padding: 4px 1px 6px; display: grid; justify-items: center; gap: 2px; border: 1px solid transparent; background: var(--surface); color: var(--muted); }
  .dino-grid span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; font-size: 7px; }
  .select-row, .toggle-row, .range-row { min-height: 51px; display: flex; align-items: center; justify-content: space-between; gap: 10px; border-top: 1px solid color-mix(in srgb, var(--muted) 10%, transparent); font-size: 11px; }
  .select-row span, .toggle-row span { display: grid; gap: 3px; }
  label small { color: var(--muted); font-size: 9px; }
  select { max-width: 125px; padding: 6px; border: 1px solid color-mix(in srgb, var(--muted) 22%, transparent); background: var(--surface); color: var(--ink); font-size: 10px; }
  input[type='checkbox'] { width: 32px; height: 17px; accent-color: var(--accent); }
  .range-row { display: grid; padding: 11px 0; }
  .range-row input { width: 100%; accent-color: var(--accent); }
  .wide { width: 100%; margin-top: 9px; padding: 9px; }
  .danger-zone p { color: var(--muted); font-size: 10px; line-height: 1.5; }
  .danger { border-color: color-mix(in srgb, var(--danger) 45%, transparent); color: var(--danger); background: transparent; }
</style>
