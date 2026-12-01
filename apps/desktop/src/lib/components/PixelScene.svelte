<script lang="ts">
  import { getDino } from '../browser/themes';
  import type { DinoId } from '../browser/types';

  export let dinoId: DinoId;

  // Hill heights in 8px blocks; the strip repeats so it fills any window width.
  const far = [3, 4, 5, 6, 7, 8, 8, 7, 6, 5, 4, 4, 5, 6, 6, 5, 4, 3, 2, 2, 3, 4, 5, 5, 4, 3, 2, 2];
  const near = [2, 2, 3, 3, 4, 4, 3, 2, 1, 1, 1, 2, 3, 4, 5, 5, 4, 3, 3, 2, 1, 1, 1, 2, 2, 3, 3, 2];
  const stars = [[4, 22], [11, 48], [17, 14], [24, 34], [31, 8], [66, 12], [73, 40], [80, 20], [88, 52], [95, 10]];
  const ridge = (heights: number[]): string => heights.map((height, x) => `M${x} ${10 - height}h1V10h-1z`).join('');
</script>

<div class="scene" aria-hidden="true">
  {#each stars as [x, y], index}<i class:big={index % 3 === 0} style={`left:${x}%;top:${y}%`}></i>{/each}
  <svg class="moon" viewBox="0 0 12 12" shape-rendering="crispEdges">
    <path class="disc" d="M4 0h4v1h2v1h1v2h1v4h-1v2h-1v1H8v1H4v-1H2v-1H1V8H0V4h1V2h1V1h2z" />
    <path class="crater" d="M3 3h2v2H3zM8 5h1v1H8zM5 8h2v1H5zM8 2h1v1H8z" />
  </svg>
  <svg class="land" width="100%" height="104">
    <defs>
      <pattern id="dino-far" width="224" height="80" patternUnits="userSpaceOnUse"><path class="far" d={ridge(far)} transform="scale(8)" shape-rendering="crispEdges" /></pattern>
      <pattern id="dino-near" width="224" height="80" patternUnits="userSpaceOnUse"><path class="near" d={ridge(near)} transform="scale(8)" shape-rendering="crispEdges" /></pattern>
      <pattern id="dino-grass" width="96" height="104" patternUnits="userSpaceOnUse">
        <path class="grass" shape-rendering="crispEdges" d="M0 80h96v4H0zM12 72h4v8h-4zM8 76h4v4H8zM16 76h4v4h-4zM60 76h4v4h-4zM68 72h4v8h-4z" />
        <path class="soil" shape-rendering="crispEdges" d="M0 84h96v20H0z" />
        <path class="pebble" shape-rendering="crispEdges" d="M20 92h8v4h-8zM52 88h4v4h-4zM76 96h12v4H76z" />
      </pattern>
    </defs>
    <rect width="100%" height="80" fill="url(#dino-far)" />
    <rect width="100%" height="80" fill="url(#dino-near)" />
    <rect width="100%" height="104" fill="url(#dino-grass)" />
  </svg>
  <img src={getDino(dinoId).assetUrl} alt="" draggable="false" />
</div>

<style>
  .scene { position: absolute; inset: 0; overflow: hidden; pointer-events: none; user-select: none; }
  .scene > i { position: absolute; width: 2px; height: 2px; background: var(--muted); }
  .scene > i.big { width: 4px; height: 4px; background: var(--secondary); }
  .moon { position: absolute; right: 9%; top: 9%; width: 72px; height: 72px; }
  .disc { fill: var(--ink); }
  .crater { fill: var(--muted); }
  .land { position: absolute; left: 0; bottom: 0; display: block; }
  .far { fill: var(--surface); }
  .near { fill: var(--raised); }
  .grass { fill: var(--muted); }
  .soil { fill: color-mix(in srgb, var(--muted) 22%, var(--void)); }
  .pebble { fill: color-mix(in srgb, var(--muted) 45%, var(--void)); }
  img { position: absolute; left: 9%; bottom: 24px; width: 192px; height: 120px; image-rendering: pixelated; }
  @media (max-height: 640px) { .moon, img { display: none; } }
</style>
