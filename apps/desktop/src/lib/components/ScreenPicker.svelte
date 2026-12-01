<script lang="ts">
  import type { ScreenRequest } from '../browser/types';
  import { browserStore } from '../stores/browser';

  export let request: ScreenRequest;
  let selected = '';
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape') browserStore.chooseScreen(null); }} />

<div class="scrim">
  <div class="card" role="dialog" aria-modal="true" aria-labelledby="screen-title">
    <h2 id="screen-title">Choose what to share</h2>
    <p><strong>{request.origin}</strong> will see everything in the screen or window you choose.</p>
    <div class="sources">
      {#each request.sources as source (source.id)}
        <button class:selected={selected === source.id} aria-pressed={selected === source.id} onclick={() => { selected = source.id; }} ondblclick={() => browserStore.chooseScreen(source.id)}>
          <img src={source.thumbnail} alt="" draggable="false" /><span>{source.name}</span>
        </button>
      {/each}
    </div>
    <div class="actions">
      <button class="secondary" onclick={() => browserStore.chooseScreen(null)}>Cancel</button>
      <button class="primary" disabled={!selected} onclick={() => browserStore.chooseScreen(selected)}>Share</button>
    </div>
  </div>
</div>

<style>
  .scrim { position: fixed; z-index: 96; inset: 0; display: grid; place-items: center; background: #00000099; }
  .card { width: min(720px, calc(100vw - 36px)); max-height: calc(100vh - 36px); display: flex; flex-direction: column; padding: 26px; background: var(--surface); clip-path: var(--pill); }
  h2 { margin: 0 0 10px; font-size: 21px; font-weight: 500; }
  p { margin: 0 0 16px; color: var(--muted); font-size: 15px; }
  strong { color: var(--ink); font-weight: 500; overflow-wrap: anywhere; }
  .sources { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; overflow-y: auto; }
  .sources button { min-width: 0; padding: 8px; display: grid; gap: 8px; border: 0; background: var(--raised); color: var(--ink); clip-path: var(--notch); }
  .sources button.selected { background: var(--accent); color: var(--void); }
  img { width: 100%; height: 112px; object-fit: contain; background: var(--void); }
  span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
  .actions button { min-width: 106px; padding: 10px 16px; }
  .actions button:disabled { background: var(--raised); color: var(--muted); cursor: default; }
</style>
