<script lang="ts">
  import { browserStore } from '../stores/browser';
  import { isTauriRuntime, desktopBridge } from '../bridge/desktop';
  import Icon from './Icon.svelte';

  const desktop = isTauriRuntime();

  async function closeWindow(): Promise<void> {
    try {
      await browserStore.flush();
    } finally {
      await desktopBridge.windowAction('close');
    }
  }
</script>

<header class="titlebar" data-tauri-drag-region>
  <div class="brand" data-tauri-drag-region>
    <span class="brand-mark">D</span>
    <span class="brand-name">DINO</span>
    <span class="edition">NIGHTLY</span>
  </div>
  <div class="drag-space" data-tauri-drag-region></div>
  {#if desktop}
    <div class="window-controls">
      <button aria-label="Minimize window" title="Minimize" onclick={() => desktopBridge.windowAction('minimize')}><Icon name="minus" size={14} /></button>
      <button aria-label="Maximize window" title="Maximize" onclick={() => desktopBridge.windowAction('toggle-maximize')}><Icon name="maximize" size={12} /></button>
      <button class="window-close" aria-label="Close window" title="Close" onclick={closeWindow}><Icon name="close" size={14} /></button>
    </div>
  {:else}
    <span class="preview-badge">VITE PREVIEW</span>
  {/if}
</header>

<style>
  .titlebar { height: 31px; display: flex; align-items: center; border-bottom: 1px solid color-mix(in srgb, var(--accent) 14%, transparent); background: color-mix(in srgb, var(--void) 94%, var(--accent)); user-select: none; }
  .brand { display: flex; align-items: center; gap: 7px; padding: 0 10px; height: 100%; }
  .brand-mark { width: 18px; height: 18px; display: grid; place-items: center; background: var(--accent); color: var(--void); font: 800 12px/1 var(--pixel); clip-path: polygon(0 0, 100% 0, 100% 72%, 72% 72%, 72% 100%, 0 100%); }
  .brand-name { font: 700 11px/1 var(--pixel); letter-spacing: .16em; color: var(--ink); }
  .edition { font: 700 7px/1 var(--pixel); letter-spacing: .1em; color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); padding: 3px 4px 2px; }
  .drag-space { flex: 1; align-self: stretch; }
  .window-controls { display: flex; height: 100%; }
  button { width: 45px; height: 100%; border: 0; border-radius: 0; background: transparent; color: var(--muted); display: grid; place-items: center; }
  button:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
  button.window-close:hover { background: #c42b43; color: white; }
  .preview-badge { margin-right: 10px; color: var(--accent2); font: 700 8px/1 var(--pixel); letter-spacing: .11em; }
</style>
