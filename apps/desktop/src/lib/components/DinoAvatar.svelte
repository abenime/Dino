<script lang="ts">
  import { getDino } from '../browser/themes';
  import type { DinoId } from '../browser/types';

  export let dinoId: DinoId;
  export let size = 96;
  export let facing: 'side' | 'front' = 'side';
  export let animated = false;

  $: dino = getDino(dinoId);
</script>

<div class:animated class:front={facing === 'front'} class="dino-avatar" style={`width:${size}px;height:${Math.round(size * 0.625)}px`}>
  <img src={dino.assetUrl} alt={dino.displayName} draggable="false" />
</div>

<style>
  .dino-avatar { display: grid; place-items: center; }
  img { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; user-select: none; }
  .animated { animation: idle 1.1s steps(2, end) infinite; }
  .front { transform: scale(1.08); }
  @keyframes idle { 50% { transform: translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { .animated { animation: none; } }
</style>
