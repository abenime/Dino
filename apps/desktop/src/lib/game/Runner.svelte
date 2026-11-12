<script lang="ts">
  import { onMount } from 'svelte';
  import { getDino } from '../browser/themes';
  import type { DinoId } from '../browser/types';
  import {
    GROUND_Y,
    RUNNER_HEIGHT,
    RUNNER_WIDTH,
    SCORE_TO_AWAKEN,
    advanceRunner,
    canSkipRunner,
    createRunnerState,
    restartRunner,
    type RunnerState,
  } from './engine';

  export let dinoId: DinoId;
  export let reducedMotion = false;
  export let onAwaken: () => void;

  let canvas: HTMLCanvasElement;
  let runner: RunnerState = createRunnerState();
  let active = true;
  let jumpQueued = false;
  let ducking = false;
  let completed = false;
  let deathAt = 0;
  let dinoImage: HTMLImageElement | null = null;
  let loadedDinoUrl = '';
  $: dino = getDino(dinoId);
  $: if (dino.assetUrl !== loadedDinoUrl && typeof Image !== 'undefined') {
    loadedDinoUrl = dino.assetUrl;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => { dinoImage = image; };
    image.onerror = () => { dinoImage = null; };
    image.src = dino.assetUrl;
  }
  $: score = Math.floor(runner.score);
  $: skipAvailable = canSkipRunner(runner);

  function drawPixelDino(ctx: CanvasRenderingContext2D): void {
    const x = 72;
    const y = runner.playerY;
    const bob = runner.ducking ? 0 : Math.floor(runner.activeSeconds * 11) % 2 === 0 ? 0 : 2;
    const width = runner.ducking ? 104 : 96;
    const height = runner.ducking ? 65 : 60;
    const top = runner.ducking ? y - 53 : y - 61 + bob;

    if (dinoImage?.complete && dinoImage.naturalWidth > 0) {
      ctx.drawImage(dinoImage, x, top, width, height);
      return;
    }

    ctx.fillStyle = '#3A3154';
    ctx.fillRect(x + 10, top + 10, width - 20, height - 16);
    ctx.fillStyle = '#FFD866';
    ctx.fillRect(x + width - 22, top + 18, 6, 6);
  }

  function render(): void {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);

    const sky = ctx.createLinearGradient(0, 0, 0, RUNNER_HEIGHT);
    sky.addColorStop(0, '#07070d');
    sky.addColorStop(1, '#12131a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);

    ctx.fillStyle = 'rgba(255,255,255,.035)';
    for (let y = 0; y < RUNNER_HEIGHT; y += 5) ctx.fillRect(0, y, RUNNER_WIDTH, 1);

    ctx.fillStyle = '#30253d';
    ctx.beginPath();
    ctx.arc(790, 75, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b0a10';
    ctx.beginPath();
    ctx.arc(773, 66, 40, 0, Math.PI * 2);
    ctx.fill();

    const drift = (runner.activeSeconds * runner.speed * 0.08) % 96;
    ctx.fillStyle = '#171b22';
    for (let x = -drift; x < RUNNER_WIDTH; x += 96) {
      ctx.fillRect(x, GROUND_Y - 35, 4, 35);
      ctx.fillRect(x - 8, GROUND_Y - 35, 20, 4);
      ctx.fillRect(x + 52, GROUND_Y - 21, 25, 21);
      ctx.fillRect(x + 57, GROUND_Y - 30, 15, 9);
    }

    ctx.fillStyle = '#58615a';
    ctx.fillRect(0, GROUND_Y + 8, RUNNER_WIDTH, 3);
    ctx.fillStyle = '#252c27';
    for (let x = -((runner.activeSeconds * runner.speed) % 40); x < RUNNER_WIDTH; x += 40) ctx.fillRect(x, GROUND_Y + 16, 18, 3);

    for (const obstacle of runner.obstacles) {
      if (obstacle.kind === 'raven') {
        const y = GROUND_Y - 72;
        ctx.fillStyle = '#665b82';
        ctx.fillRect(obstacle.x, y + 8, obstacle.width, 13);
        ctx.fillRect(obstacle.x + 17, y, 18, 26);
        ctx.fillStyle = '#ff526d';
        ctx.fillRect(obstacle.x + 38, y + 9, 4, 4);
      } else if (obstacle.kind === 'bramble') {
        ctx.fillStyle = '#52684c';
        ctx.fillRect(obstacle.x + 18, GROUND_Y - obstacle.height, 9, obstacle.height);
        ctx.fillRect(obstacle.x, GROUND_Y - 25, obstacle.width, 8);
        ctx.fillRect(obstacle.x + 4, GROUND_Y - 34, 7, 14);
        ctx.fillRect(obstacle.x + 34, GROUND_Y - 31, 7, 13);
      } else {
        ctx.fillStyle = '#666973';
        ctx.fillRect(obstacle.x, GROUND_Y - obstacle.height, obstacle.width, obstacle.height);
        ctx.fillStyle = '#30323a';
        ctx.fillRect(obstacle.x + 7, GROUND_Y - obstacle.height + 13, obstacle.width - 14, 4);
        ctx.fillRect(obstacle.x + 14, GROUND_Y - obstacle.height + 9, 5, 23);
      }
    }

    drawPixelDino(ctx);

    if (runner.status === 'dead') {
      ctx.fillStyle = 'rgba(7,6,12,.72)';
      ctx.fillRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);
      ctx.fillStyle = '#ff526d';
      ctx.font = '700 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('THE NIGHT TAKES ONE', RUNNER_WIDTH / 2, 160);
      ctx.fillStyle = '#f1eee8';
      ctx.font = '14px monospace';
      ctx.fillText('reforming bones…', RUNNER_WIDTH / 2, 190);
    }
  }

  function queueJump(): void {
    jumpQueued = true;
  }

  function awaken(): void {
    if (completed) return;
    completed = true;
    onAwaken();
  }

  onMount(() => {
    const resize = (): void => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      ctx?.setTransform(canvas.width / RUNNER_WIDTH, 0, 0, canvas.height / RUNNER_HEIGHT, 0, 0);
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const keyDown = (event: KeyboardEvent): void => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
      if (event.code === 'Space' || event.code === 'ArrowUp') queueJump();
      if (event.code === 'ArrowDown') ducking = true;
    };
    const keyUp = (event: KeyboardEvent): void => {
      if (event.code === 'ArrowDown') ducking = false;
    };
    const visibility = (): void => { active = document.visibilityState === 'visible' && document.hasFocus(); };
    const focus = (): void => { active = true; };
    const blur = (): void => { active = false; };
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);

    let frame = 0;
    let previous = performance.now();
    const tick = (now: number): void => {
      const elapsed = (now - previous) / 1000;
      previous = now;
      if (active && runner.status === 'running') {
        runner = advanceRunner(runner, elapsed, { jump: jumpQueued, duck: ducking });
        jumpQueued = false;
      }
      if (runner.status === 'dead') {
        if (!deathAt) deathAt = now;
        if (now - deathAt > 820) {
          runner = restartRunner(runner);
          deathAt = 0;
        }
      }
      render();
      if (runner.status === 'complete') awaken();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
    };
  });
</script>

<section class="runner" aria-labelledby="runner-title">
  <div class="runner-noise"></div>
  <header>
    <div>
      <span class="chapter">FIRST RUN / THE AWAKENING</span>
      <h1 id="runner-title">OUTRUN THE DEAD SIGNAL</h1>
    </div>
    <div class="scoreboard" aria-live="polite">
      <span>SCORE</span>
      <strong>{String(score).padStart(3, '0')}<i>/100</i></strong>
    </div>
  </header>

  <div class="canvas-frame" class:flash={runner.status === 'dead'}>
    <canvas bind:this={canvas} onpointerdown={queueJump} aria-label={`${dino.displayName} runner game. Press Space or click to jump. Hold Down Arrow to duck.`}></canvas>
    <div class="corner top-left"></div><div class="corner top-right"></div>
    <div class="corner bottom-left"></div><div class="corner bottom-right"></div>
  </div>

  <footer>
    <div class="controls">
      <span><kbd>SPACE</kbd> / <kbd>CLICK</kbd> JUMP</span>
      <span><kbd>↓</kbd> DUCK</span>
    </div>
    <p>Reach 100 to awaken the browser.</p>
    <div class="attempts"><span class="skull">☠</span> {runner.deaths} {runner.deaths === 1 ? 'death' : 'deaths'}</div>
  </footer>

  {#if skipAvailable}
    <button class="skip" onclick={awaken}>Skip the trial <span>→</span></button>
  {/if}
  {#if reducedMotion}<span class="motion-note">Reduced motion is active</span>{/if}
</section>

<style>
  .runner { position: fixed; z-index: 110; inset: 0; display: grid; grid-template-rows: auto minmax(260px, 1fr) auto; gap: 20px; padding: clamp(28px, 5vw, 68px); background: #07070d; color: #f1eee8; overflow: hidden; }
  .runner-noise { position: absolute; inset: 0; pointer-events: none; opacity: .16; background-image: repeating-linear-gradient(0deg, transparent 0 3px, #ffffff0b 3px 4px), radial-gradient(circle at 75% 20%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 35%); }
  header, footer { position: relative; display: flex; align-items: end; justify-content: space-between; gap: 24px; }
  .chapter { color: var(--accent); font: 700 9px/1 var(--pixel); letter-spacing: .22em; }
  h1 { margin: 12px 0 0; font: 800 clamp(24px, 4vw, 54px)/.95 var(--display); letter-spacing: -.035em; }
  .scoreboard { text-align: right; min-width: 130px; }
  .scoreboard span { display: block; color: #8f929b; font: 700 8px/1 var(--pixel); letter-spacing: .18em; }
  .scoreboard strong { display: block; margin-top: 7px; color: var(--accent); font: 700 clamp(24px, 3vw, 42px)/1 var(--pixel); text-shadow: 0 0 22px color-mix(in srgb, var(--accent) 50%, transparent); }
  .scoreboard i { color: #6f747d; font-size: .36em; font-style: normal; }
  .canvas-frame { position: relative; min-height: 260px; border: 1px solid #42464e; background: #0a0a10; box-shadow: 0 0 0 5px #0d0e14, 0 28px 80px #000; overflow: hidden; }
  .canvas-frame.flash { animation: damage .16s steps(2) 2; }
  canvas { width: 100%; height: 100%; display: block; cursor: pointer; touch-action: manipulation; image-rendering: pixelated; }
  .corner { position: absolute; width: 17px; height: 17px; border-color: var(--accent); pointer-events: none; }
  .top-left { left: 7px; top: 7px; border-left: 2px solid; border-top: 2px solid; }
  .top-right { right: 7px; top: 7px; border-right: 2px solid; border-top: 2px solid; }
  .bottom-left { left: 7px; bottom: 7px; border-left: 2px solid; border-bottom: 2px solid; }
  .bottom-right { right: 7px; bottom: 7px; border-right: 2px solid; border-bottom: 2px solid; }
  footer { align-items: center; color: #8f929b; font-size: 11px; }
  footer p { margin: 0; color: #d4d5d1; font: 600 11px/1.4 var(--pixel); text-align: center; }
  .controls { display: flex; gap: 14px; }
  kbd { border: 1px solid #565a64; border-bottom-width: 3px; padding: 4px 6px; color: #d9dbd5; background: #15161d; font: inherit; }
  .attempts { min-width: 130px; text-align: right; }
  .skull { color: #ff526d; }
  .skip { position: absolute; right: clamp(28px, 5vw, 68px); bottom: 18px; border: 0; background: transparent; color: #aaaeb7; font: 700 9px/1 var(--pixel); text-transform: uppercase; letter-spacing: .1em; }
  .skip:hover { color: var(--accent); }
  .motion-note { position: absolute; left: clamp(28px, 5vw, 68px); bottom: 18px; color: #70737b; font-size: 10px; }
  @keyframes damage { 50% { filter: invert(1); transform: translateX(4px); } }
  @media (max-width: 720px) { .runner { padding: 25px 18px 46px; gap: 14px; } header { align-items: start; } .controls { display: none; } .canvas-frame { min-height: 240px; } }
  @media (prefers-reduced-motion: reduce) { .canvas-frame.flash { animation: none; } }
</style>
