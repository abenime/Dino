<script lang="ts">
  import { isTauriRuntime } from '../bridge/desktop';
  import type { BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';

  export let tab: BrowserTab;
  const desktop = isTauriRuntime();
</script>

<section class="preview" class:desktop aria-label={`Page content for ${tab.title}`}>
  {#if desktop}
    <div class="native-placeholder">
      <span class="loader"></span>
      <strong>WebView2 page surface</strong>
      <small>The native child webview occupies this geometry on Windows.</small>
    </div>
  {:else}
    <div class="preview-notice">
      <div><Icon name="shield" size={13} /> SANDBOXED VITE FALLBACK</div>
      <span>Some sites refuse iframe previews. The Windows build opens them in an isolated WebView2 child.</span>
    </div>
    <iframe
      src={tab.url}
      title={tab.title}
      sandbox="allow-forms allow-modals allow-popups allow-scripts"
      referrerpolicy="strict-origin-when-cross-origin"
      loading="eager"
    ></iframe>
  {/if}
</section>

<style>
  .preview { position: relative; width: 100%; height: 100%; min-height: 0; background: #f5f5f5; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; background: white; }
  .preview-notice { position: absolute; z-index: 2; left: 14px; bottom: 14px; max-width: min(520px, calc(100% - 28px)); display: flex; gap: 12px; align-items: center; padding: 8px 10px; background: #11151aeb; color: #dfe6df; border: 1px solid #42504a; box-shadow: 0 8px 25px #0007; font-size: 10px; pointer-events: none; }
  .preview-notice div { display: flex; align-items: center; gap: 5px; flex: 0 0 auto; color: var(--accent); font: 700 7px/1 var(--pixel); }
  .preview-notice span { color: #9fa8a1; }
  .native-placeholder { height: 100%; display: grid; place-content: center; justify-items: center; gap: 9px; color: var(--muted); background: var(--void); }
  .native-placeholder strong { font: 700 9px/1 var(--pixel); letter-spacing: .1em; }
  .native-placeholder small { font-size: 11px; }
  .loader { width: 18px; height: 18px; border: 2px solid var(--raised); border-top-color: var(--accent); animation: spin .7s steps(8) infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
