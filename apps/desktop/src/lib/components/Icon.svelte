<script lang="ts">
  import { PIXEL_ICONS, pixelPath, type IconName } from './pixelIcons';

  export let name: IconName;
  export let size = 22;

  // Snap to whole multiples of the 11px grid so every icon pixel stays square.
  $: snapped = Math.max(1, Math.round(size / 11)) * 11;
</script>

<svg width={snapped} height={snapped} viewBox="0 0 11 11" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
  <path d={pixelPath(PIXEL_ICONS[name])} fill="currentColor" />
</svg>

<style>
  svg { display: block; flex: 0 0 auto; }
</style>
