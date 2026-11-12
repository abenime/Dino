<script lang="ts">
  import { onMount } from 'svelte';
  import type { SharedAwakeningEffect } from '../generated/shared-contracts';
  import type { DinoId } from '../browser/types';
  import DinoAvatar from '../components/DinoAvatar.svelte';

  export let dinoId: DinoId;
  export let effect: SharedAwakeningEffect;
  export let reducedMotion = false;
  export let onDone: () => void;
  export let onFailed: () => void;

  let stage: 'turn' | 'lunge' | 'dark' | 'reveal' = 'turn';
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
    try {
      if (reducedMotion) {
        const timer = window.setTimeout(finish, 360);
        return () => clearTimeout(timer);
      }
      const timers = [
        window.setTimeout(() => { stage = 'lunge'; }, 180),
        window.setTimeout(() => { stage = 'dark'; }, 700),
        window.setTimeout(() => { stage = 'reveal'; }, 950),
        window.setTimeout(finish, 1280),
      ];
      return () => timers.forEach(clearTimeout);
    } catch {
      onFailed();
      return undefined;
    }
  });
</script>

<div class:reduced={reducedMotion} class={`transformation ${stage}`} data-effect={effect} role="status" aria-live="assertive" aria-label="The Dino awakens">
  <div class="glitch glitch-a"></div>
  <div class="glitch glitch-b"></div>
  <div class="face"><DinoAvatar {dinoId} size={240} facing="front" /></div>
  <div class="jaws top-jaw"></div>
  <div class="jaws bottom-jaw"></div>
  <div class="blackout"></div>
  <span class="message">ACCESS GRANTED</span>
</div>

<style>
  .transformation { position: fixed; z-index: 120; inset: 0; overflow: hidden; pointer-events: none; background: #07070d; }
  .face { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(.35); opacity: .2; transition: transform .52s cubic-bezier(.2,.8,.1,1), opacity .16s; }
  .lunge .face { opacity: 1; transform: translate(-50%, -50%) scale(4.8) rotate(-1deg); }
  .glitch { position: absolute; z-index: 2; inset: 0; opacity: 0; background: repeating-linear-gradient(90deg, transparent 0 7%, color-mix(in srgb, var(--accent) 55%, transparent) 7% 8%, transparent 8% 17%); mix-blend-mode: screen; }
  .lunge .glitch-a { animation: glitch-a .12s steps(2) 4; }
  .lunge .glitch-b { animation: glitch-b .09s steps(2) 5 reverse; }
  .jaws { position: absolute; z-index: 3; left: -5%; width: 110%; height: 52%; background: #020204; transition: transform .24s cubic-bezier(.8,0,1,.2); }
  .top-jaw { top: 0; transform: translateY(-105%); clip-path: polygon(0 0,100% 0,100% 82%,94% 82%,91% 100%,86% 82%,79% 100%,72% 82%,65% 100%,58% 82%,50% 100%,42% 82%,34% 100%,27% 82%,20% 100%,13% 82%,8% 100%,5% 82%,0 82%); }
  .bottom-jaw { bottom: 0; transform: translateY(105%); clip-path: polygon(0 18%,6% 18%,9% 0,14% 18%,21% 0,28% 18%,36% 0,43% 18%,51% 0,59% 18%,67% 0,74% 18%,82% 0,88% 18%,94% 0,97% 18%,100% 18%,100% 100%,0 100%); }
  .dark .top-jaw, .dark .bottom-jaw { transform: translateY(0); }
  .blackout { position: absolute; z-index: 4; inset: 0; background: #020204; opacity: 0; transition: opacity .12s; }
  .dark .blackout { opacity: 1; }
  .reveal { animation: reveal .34s steps(5) forwards; }
  .message { position: absolute; z-index: 5; left: 50%; top: 50%; transform: translate(-50%,-50%); color: var(--accent); font: 700 11px/1 var(--pixel); letter-spacing: .32em; opacity: 0; }
  .dark .message { opacity: 1; }
  [data-effect='vine-snap'] .glitch { background: repeating-linear-gradient(105deg, transparent 0 9%, color-mix(in srgb, var(--primary) 58%, transparent) 9% 10%, transparent 10% 19%); }
  [data-effect='impact-flash'].dark .blackout { background: var(--accent); }
  [data-effect='specimen-breach'] .face { filter: drop-shadow(0 0 32px var(--primary)); }
  [data-effect='exhibit-blackout'] .message { color: var(--focus); }
  .reduced { animation: reveal .36s ease forwards; }
  .reduced .face, .reduced .glitch, .reduced .jaws { display: none; }
  .reduced .blackout { opacity: 1; }
  .reduced .message { opacity: 1; }
  @keyframes glitch-a { 0% { opacity: .8; transform: translateX(-3%); } 50% { clip-path: inset(20% 0 55%); transform: translateX(4%); } 100% { opacity: 0; } }
  @keyframes glitch-b { 0% { opacity: .55; transform: translateY(2%); } 60% { clip-path: inset(62% 0 12%); transform: translateX(-5%); } 100% { opacity: 0; } }
  @keyframes reveal { to { opacity: 0; visibility: hidden; } }
</style>
