<script lang="ts">
  import { isNativeRuntime } from '../bridge/desktop';
  import type { BrowserTab } from '../browser/types';
  import Icon from './Icon.svelte';
  import SiteTile from './SiteTile.svelte';

  export let tab: BrowserTab;
  const desktop = isNativeRuntime();
</script>

<section class="preview" class:desktop aria-label={`Page content for ${tab.title}`}>
  {#if desktop}
    <div class="native-placeholder">
      <SiteTile title={tab.title} size={48} />
      <span>{tab.title}</span>
    </div>
  {:else}
    <div class="preview-notice">
      <div><Icon name="shield" size={11} /> Preview mode</div>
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
  .preview { position: relative; width: 100%; height: 100%; min-height: 0; background: #FFFFFF; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; background: #FFFFFF; }
  .preview-notice { position: absolute; z-index: 2; left: 14px; bottom: 14px; max-width: min(560px, calc(100% - 28px)); display: flex; gap: 14px; align-items: center; padding: 12px 14px; background: var(--surface); color: var(--muted); clip-path: var(--notch); font-size: 13px; pointer-events: none; }
  .preview-notice div { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; color: var(--accent); }
  :global(html.pages-behind) .preview.desktop, :global(html.pages-behind) .native-placeholder { background: transparent; }
  :global(html.pages-behind) .native-placeholder > :global(*) { visibility: hidden; }
  .native-placeholder { height: 100%; display: grid; place-content: center; justify-items: center; gap: 14px; background: var(--void); color: var(--muted); font-size: 16px; }
</style>
