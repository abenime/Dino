<script lang="ts">
  import { onMount } from 'svelte';
  import { getDino } from '../browser/themes';
  import type { DinoId } from '../browser/types';
  import { DINO_SPRITES } from './dinoSprites';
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
  /** Free play inside the browser: no finish line, and a best score to beat. */
  export let endless = false;
  export let paused = false;
  export let onAwaken: () => void = () => {};
  export let onExit: () => void = () => {};

  const BEST_SCORE_KEY = 'dino.runner.best';
  const RESTART_DELAY_MS = 450;

  function loadBest(): number {
    try {
      return Math.max(0, Math.floor(Number(localStorage.getItem(BEST_SCORE_KEY)) || 0));
    } catch {
      return 0;
    }
  }

  function saveBest(value: number): void {
    if (value <= best) return;
    best = value;
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(value));
    } catch {
      // The best score still lasts until the game is closed.
    }
  }

  let section: HTMLElement;
  let best = endless ? loadBest() : 0;

  let canvas: HTMLCanvasElement;
  let runner: RunnerState = createRunnerState();
  let active = true;
  let jumpQueued = false;
  let ducking = false;
  let completed = false;
  let deathAt = 0;
  $: dino = getDino(dinoId);
  $: score = Math.floor(runner.score);
  $: skipAvailable = canSkipRunner(runner);

  // Original scenery, drawn on a coarse grid. Letters index SPRITE_COLORS.
  const SPRITE_COLORS: Record<string, string> = { g: '#858585', l: '#C4C4C4', d: '#5C5C5C', r: '#9A9A9A', w: '#FFFFFF', p: '#B5B5B5', q: '#7A7A7A', y: '#FFFFFF', m: '#E8E8E8', n: '#B0B0B0' };
  const FOSSIL_STONE = ['..lllll..', '.lgggggd.', 'lgggggggd', 'lggwwwggd', 'lgwgggwgd', 'lgwgwgwgd', 'lgwgwwwgd', 'lgwgggggd', 'lggwwwwgd', 'lgggggggd', 'lgggggggd', 'lggdggggd', 'lgggggdgd', 'lgggggggd', 'lgggggggd', 'ddddddddd'];
  const MUSHROOMS = ['..rrrr.....', '.rwrrwr....', 'rrrrrrrr...', 'rwrrrrwr.rr', '...ww..rrwr', '...ww..rrrr', '...ww...ww.', '...ww...ww.', '..wwww..ww.'];
  const BAT_UP = ['q...........q', 'qp.........pq', 'qpp.p...p.ppq', '.pppppppppppp', '..ppypppypp..', '....ppppp....', '.....ppp.....'];
  const BAT_DOWN = ['....p...p....', '....ppppp....', '..ppypppypp..', '.pppppppppppp', 'qppp.ppp.pppq', 'qp.........pq', 'q...........q'];
  const MOON = ['..mmmm..', '.mmmmmm.', 'mmnnmmmm', 'mmnnmmmm', 'mmmmmnmm', 'mmmmmmmm', '.mmnmmm.', '..mmmm..'];
  const FAR_HILLS = [5, 6, 7, 8, 9, 9, 8, 7, 6, 5, 5, 6, 7, 7, 6, 5, 4, 4, 4, 5];
  const NEAR_HILLS = [2, 2, 3, 4, 4, 3, 2, 1, 1, 2, 3, 3, 4, 5, 4, 3, 2, 1, 1, 1];
  const STARS = [[60, 48], [150, 112], [236, 30], [330, 84], [418, 40], [520, 100], [610, 28], [700, 92], [900, 120], [930, 32]] as const;
  const HILL_BLOCK = 16;

  function drawSprite(ctx: CanvasRenderingContext2D, rows: readonly string[], x: number, y: number, scale: number): void {
    const left = Math.round(x);
    rows.forEach((row, rowIndex) => [...row].forEach((cell, column) => {
      const color = SPRITE_COLORS[cell];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(left + column * scale, y + rowIndex * scale, scale, scale);
    }));
  }

  function drawHills(ctx: CanvasRenderingContext2D, heights: readonly number[], offset: number, color: string): void {
    ctx.fillStyle = color;
    const first = Math.floor(offset / HILL_BLOCK);
    const shift = Math.round(offset % HILL_BLOCK);
    for (let column = 0; column <= RUNNER_WIDTH / HILL_BLOCK + 1; column += 1) {
      const height = heights[(first + column) % heights.length] * HILL_BLOCK;
      ctx.fillRect(column * HILL_BLOCK - shift, GROUND_Y - height, HILL_BLOCK, height);
    }
  }

  const STRIDE_FRAMES = [1, 0, 2, 0];
  const DINO_PIXEL = 3;

  function drawPixelDino(ctx: CanvasRenderingContext2D): void {
    const sprite = DINO_SPRITES[dinoId];
    const airborne = runner.playerY < GROUND_Y - 0.5;
    const step = Math.floor(runner.activeSeconds * 12) % STRIDE_FRAMES.length;
    const frame = sprite.frames[airborne ? 1 : STRIDE_FRAMES[step]];
    const left = 72;
    // Ducking squashes the sprite to two thirds of its height.
    const rowHeight = runner.ducking ? 2 : DINO_PIXEL;
    const top = Math.round(runner.playerY) - frame.length * rowHeight;
    frame.forEach((row, y) => [...row].forEach((cell, x) => {
      const color = sprite.colors[Number(cell)];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(left + x * DINO_PIXEL, top + y * rowHeight, DINO_PIXEL, rowHeight);
    }));

    if (!sprite.drip) return;
    const [dripX, dripY] = sprite.drip;
    ctx.fillStyle = '#E5202B';
    for (const offset of [0, 4]) {
      const fall = (runner.activeSeconds * 9 + offset) % 8;
      const y = top + Math.floor(dripY + fall) * rowHeight;
      if (y < GROUND_Y) ctx.fillRect(left + (dripX - Math.floor(fall / 3)) * DINO_PIXEL, y, DINO_PIXEL, DINO_PIXEL);
    }
  }

  function render(): void {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);

    const travelled = runner.activeSeconds * runner.speed;
    ctx.fillStyle = '#202020';
    ctx.fillRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);

    ctx.fillStyle = '#9E9E9E';
    for (const [x, y] of STARS) ctx.fillRect(x, y, 4, 4);
    drawSprite(ctx, MOON, 780, 36, 8);

    drawHills(ctx, FAR_HILLS, travelled * 0.05, '#2D2D2D');
    drawHills(ctx, NEAR_HILLS, travelled * 0.14, '#3E3E3E');

    ctx.fillStyle = '#E0E0E0';
    ctx.fillRect(0, GROUND_Y, RUNNER_WIDTH, 8);
    ctx.fillStyle = '#4A4A4A';
    ctx.fillRect(0, GROUND_Y + 8, RUNNER_WIDTH, RUNNER_HEIGHT - GROUND_Y - 8);
    for (let x = -(travelled % 96); x < RUNNER_WIDTH; x += 96) {
      ctx.fillStyle = '#6E6E6E';
      ctx.fillRect(x + 12, GROUND_Y + 20, 16, 8);
      ctx.fillRect(x + 64, GROUND_Y + 40, 24, 8);
      ctx.fillStyle = '#E0E0E0';
      ctx.fillRect(x + 40, GROUND_Y - 4, 4, 4);
      ctx.fillRect(x + 48, GROUND_Y - 8, 4, 8);
    }

    for (const obstacle of runner.obstacles) {
      if (obstacle.kind === 'raven') drawSprite(ctx, Math.floor(runner.activeSeconds * 8) % 2 ? BAT_UP : BAT_DOWN, obstacle.x, GROUND_Y - 72, 4);
      else if (obstacle.kind === 'bramble') drawSprite(ctx, MUSHROOMS, obstacle.x, GROUND_Y - 36, 4);
      else drawSprite(ctx, FOSSIL_STONE, obstacle.x, GROUND_Y - 64, 4);
    }

    drawPixelDino(ctx);

    if (runner.status === 'dead') {
      ctx.fillStyle = 'rgba(32,32,32,.8)';
      ctx.fillRect(0, 0, RUNNER_WIDTH, RUNNER_HEIGHT);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = "600 40px 'Pixelify Sans', sans-serif";
      ctx.fillText('Ouch!', RUNNER_WIDTH / 2, 170);
      ctx.fillStyle = '#9E9E9E';
      ctx.font = "20px 'Pixelify Sans', sans-serif";
      ctx.fillText(endless ? 'Press Space or click to play again' : 'Getting back up…', RUNNER_WIDTH / 2, 204);
    }
  }

  function queueJump(): void {
    if (paused) return;
    if (endless && runner.status === 'dead') {
      if (deathAt && performance.now() - deathAt > RESTART_DELAY_MS) restart();
      return;
    }
    if (runner.status === 'running') jumpQueued = true;
  }

  function restart(): void {
    runner = restartRunner(runner);
    jumpQueued = false;
    deathAt = 0;
  }

  /** Typing and focused controls keep their normal keys. */
  function usesOwnKeys(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('input, select, textarea, button, [role="button"]') !== null;
  }

  function awaken(): void {
    if (completed) return;
    completed = true;
    onAwaken();
  }

  onMount(() => {
    // Draw at the game's native size and let CSS scale it, so no seams appear between pixels.
    canvas.width = RUNNER_WIDTH;
    canvas.height = RUNNER_HEIGHT;
    render();
    if (endless) section.focus({ preventScroll: true });

    const keyDown = (event: KeyboardEvent): void => {
      if (paused || event.ctrlKey || event.altKey || event.metaKey || usesOwnKeys(event.target)) return;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault();
      const restarting = endless && runner.status === 'dead';
      if ((event.code === 'Space' || event.code === 'ArrowUp') && !(event.repeat && restarting)) queueJump();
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
      if (active && !paused && runner.status === 'running') {
        runner = advanceRunner(runner, elapsed, { jump: jumpQueued, duck: ducking }, endless);
        jumpQueued = false;
      }
      if (runner.status === 'dead') {
        if (!deathAt) {
          deathAt = now;
          if (endless) saveBest(Math.floor(runner.score));
        }
        if (!endless && now - deathAt > 820) restart();
      }
      render();
      if (runner.status === 'complete') awaken();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      if (endless) saveBest(Math.floor(runner.score));
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
    };
  });
</script>

<section class="runner" class:endless bind:this={section} tabindex="-1" aria-labelledby="runner-title">
  <header>
    <div>
      <h1 id="runner-title">{endless ? 'Dino run' : 'Wake the browser'}</h1>
      <p>{endless ? 'How far can you go?' : 'Score 100 to open Dino.'}</p>
    </div>
    <div class="scoreboard">
      <span>{endless ? `Best ${Math.max(best, score)}` : 'Score'}</span>
      <strong>{String(score).padStart(3, '0')}{#if !endless}<i>/{SCORE_TO_AWAKEN}</i>{/if}</strong>
    </div>
  </header>

  <div class="canvas-frame" class:flash={runner.status === 'dead'}>
    <canvas bind:this={canvas} onpointerdown={queueJump} aria-label={`${dino.displayName} runner game. Press Space or click to jump. Hold Down Arrow to duck.`}></canvas>
  </div>

  <footer>
    <div class="controls">
      <span><kbd>Space</kbd> or <kbd>Click</kbd> to jump</span>
      <span><kbd>Down</kbd> to duck</span>
    </div>
    <div class="attempts">
      {#if reducedMotion}<span>Reduced motion is on</span>{/if}
      {#if !endless}<span>{runner.deaths} {runner.deaths === 1 ? 'fall' : 'falls'}</span>{/if}
      {#if endless}<button class="secondary skip" onclick={onExit}>Close (Esc)</button>
      {:else if skipAvailable}<button class="secondary skip" onclick={awaken}>Skip</button>{/if}
    </div>
  </footer>

</section>

<style>
  .runner { position: fixed; z-index: 110; inset: 0; display: grid; grid-template-rows: auto minmax(260px, 1fr) auto; gap: 22px; padding: clamp(24px, 4vw, 56px); background: var(--void); color: var(--ink); overflow: hidden; }
  .runner:focus { outline: 0; }
  /* Free play sits below the tabs and toolbar, and under the side panel. */
  .runner.endless { position: absolute; z-index: 40; grid-template-rows: auto minmax(0, 1fr) auto; gap: 12px; padding: 20px 32px; }
  .endless .canvas-frame { min-height: 0; container-type: size; }
  .endless canvas { width: min(100cqw, calc(100cqh * 8 / 3)); }
  header, footer { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  h1 { margin: 0; font-size: clamp(28px, 3.4vw, 44px); font-weight: 600; line-height: 1.1; }
  header p { margin: 6px 0 0; color: var(--muted); font-size: 17px; }
  .scoreboard { text-align: right; min-width: 130px; }
  .scoreboard span { display: block; color: var(--muted); }
  .scoreboard strong { display: block; color: var(--ink); font-size: clamp(30px, 3.4vw, 44px); font-weight: 600; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .scoreboard i { color: var(--muted); font-size: .5em; font-style: normal; font-weight: 400; }
  .canvas-frame { min-height: 260px; display: grid; place-items: center; overflow: hidden; }
  .canvas-frame.flash { animation: damage .16s steps(2) 2; }
  canvas { width: 100%; max-height: 100%; aspect-ratio: 8 / 3; display: block; clip-path: var(--pill); cursor: pointer; touch-action: manipulation; image-rendering: pixelated; }
  footer { min-height: 40px; color: var(--muted); font-size: 15px; }
  .controls { display: flex; gap: 20px; }
  kbd { padding: 4px 9px; background: var(--raised); color: var(--ink); font: inherit; clip-path: var(--notch); }
  .attempts { display: flex; align-items: center; gap: 16px; }
  .skip { padding: 10px 16px; }
  @keyframes damage { 50% { transform: translateX(4px); } }
  @media (max-width: 720px) { .runner { padding: 24px 18px; } .controls { display: none; } }
  @media (prefers-reduced-motion: reduce) { .canvas-frame.flash { animation: none; } }
</style>
