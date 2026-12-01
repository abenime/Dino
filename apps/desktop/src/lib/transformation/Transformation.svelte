<script lang="ts">
  import { onMount } from 'svelte';
  import { BLOOD_COVERED_MS, BLOOD_DONE_MS, BLOOD_DRAIN_MS, drawBlood } from './blood';

  export let reducedMotion = false;
  /** Called once the screen is fully hidden, so the game can be swapped for the browser. */
  export let onCovered: () => void;
  export let onDone: () => void;
  export let onFailed: () => void;

  const MAX_STEP_MS = 50;

  let canvas: HTMLCanvasElement;
  let time = 0;
  let finished = false;

  function finish(): void {
    if (finished) return;
    finished = true;
    try {
      onDone();
    } catch {
      onFailed();
    }
  }

  onMount(() => {
    if (reducedMotion) {
      onCovered();
      const timer = window.setTimeout(finish, 360);
      return () => clearTimeout(timer);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onFailed();
      return undefined;
    }
    // One canvas pixel is one blood pixel; CSS scales the canvas up.
    const cell = Math.max(6, Math.round(window.innerWidth / 160));
    canvas.width = Math.ceil(window.innerWidth / cell);
    canvas.height = Math.ceil(window.innerHeight / cell);
    canvas.style.width = `${canvas.width * cell}px`;
    canvas.style.height = `${canvas.height * cell}px`;

    let frame = 0;
    let covered = false;
    let previous = performance.now();
    const tick = (now: number): void => {
      time += Math.min(now - previous, MAX_STEP_MS);
      previous = now;
      try {
        drawBlood(ctx, canvas.width, canvas.height, time);
        if (!covered && time >= BLOOD_COVERED_MS) {
          covered = true;
          onCovered();
        }
      } catch {
        onFailed();
        return;
      }
      if (time >= BLOOD_DONE_MS) finish();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="transformation" class:reduced={reducedMotion} role="status" aria-live="assertive" aria-label="The dino caught her. Opening the browser.">
  {#if !reducedMotion}<canvas bind:this={canvas}></canvas>{/if}
  {#if reducedMotion || (time >= BLOOD_COVERED_MS && time < BLOOD_DRAIN_MS)}<span>Dino is awake</span>{/if}
</div>

<style>
  .transformation { position: fixed; z-index: 120; inset: 0; display: grid; place-items: center; overflow: hidden; pointer-events: none; }
  canvas { position: absolute; left: 0; top: 0; image-rendering: pixelated; }
  span { position: relative; color: #FFFFFF; font-size: 40px; font-weight: 600; }
  .reduced { background: #17181B; animation: reveal .36s ease forwards; }
  @keyframes reveal { to { opacity: 0; visibility: hidden; } }
</style>
