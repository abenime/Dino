/** Pixel blood that splashes over the screen, covers it, then drains away. Times are in milliseconds. */
export const BLOOD_COVERED_MS = 1100;
export const BLOOD_DRAIN_MS = 1450;
export const BLOOD_DONE_MS = 2150;

const BRIGHT = '#E5202B';
const MAIN = '#B3101B';
const DARK = '#7A0A12';
const SPLATS = 30;

/** Repeatable pseudo-random value from 0 up to 1. */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
}

function progress(time: number, start: number, duration: number): number {
  return Math.min(1, Math.max(0, (time - start) / duration));
}

/** Rows from `top` up to `bottom` that are filled in one column. */
export function bloodColumn(column: number, rows: number, time: number): { top: number; bottom: number } {
  // Neighbouring columns share a delay, which gives chunky drips.
  const drip = noise(Math.floor(column / 2) + 11);
  const fall = progress(time, 480 + drip * 280, 320);
  const drain = progress(time, BLOOD_DRAIN_MS + (1 - drip) * 280, 400);
  return { top: Math.floor(drain * drain * rows), bottom: Math.ceil(fall * rows) };
}

export function drawBlood(ctx: CanvasRenderingContext2D, columns: number, rows: number, time: number): void {
  ctx.clearRect(0, 0, columns, rows);
  if (time < BLOOD_COVERED_MS) drawSplats(ctx, columns, rows, time);

  for (let column = 0; column < columns; column += 1) {
    const { top, bottom } = bloodColumn(column, rows, time);
    if (bottom <= top) continue;
    ctx.fillStyle = noise(Math.floor(column / 3) + 70) > 0.72 ? DARK : MAIN;
    ctx.fillRect(column, top, 1, bottom - top);
    ctx.fillStyle = BRIGHT;
    if (bottom < rows) ctx.fillRect(column, bottom - 1, 1, 1);
    if (top > 0) ctx.fillRect(column, top, 1, 1);
  }
}

function drawSplats(ctx: CanvasRenderingContext2D, columns: number, rows: number, time: number): void {
  const unit = Math.min(columns, rows * 1.6);
  for (let index = 0; index < SPLATS; index += 1) {
    const grown = progress(time, index * 14, 130);
    if (grown === 0) continue;
    // The first splat lands where the dino makes the catch.
    const x = Math.round((index === 0 ? 0.24 : noise(index + 1)) * columns);
    const y = Math.round((index === 0 ? 0.66 : noise(index + 50)) * rows);
    const size = index === 0 ? 0.13 : 0.025 + 0.065 * noise(index + 90);
    const radius = Math.max(1, Math.round(size * unit * grown));

    ctx.fillStyle = index % 3 === 2 ? DARK : MAIN;
    for (let offset = -radius; offset <= radius; offset += 1) {
      const half = Math.sqrt(radius * radius - offset * offset);
      const left = Math.round(half * (0.75 + 0.4 * noise(index * 31 + offset)));
      const right = Math.round(half * (0.75 + 0.4 * noise(index * 57 + offset)));
      ctx.fillRect(x - left, y + offset, left + right + 1, 1);
    }
    for (let drop = 0; drop < 9; drop += 1) {
      const angle = noise(index * 13 + drop) * Math.PI * 2;
      const distance = radius * (1.15 + noise(index * 17 + drop));
      const dropSize = 1 + Math.floor(noise(index * 19 + drop) * 3);
      ctx.fillRect(Math.round(x + Math.cos(angle) * distance), Math.round(y + Math.sin(angle) * distance), dropSize, dropSize);
    }
    const dripLength = Math.round(radius * 2.2 * progress(time, 160 + index * 14, 700));
    for (let drip = 0; drip < 3; drip += 1) {
      const dripX = x + Math.round((noise(index * 23 + drip) - 0.5) * radius * 1.4);
      ctx.fillRect(dripX, y, Math.max(1, Math.round(radius / 7)), radius + Math.round(dripLength * noise(index * 29 + drip)));
    }
    ctx.fillStyle = BRIGHT;
    const shine = Math.max(1, Math.round(radius / 4));
    ctx.fillRect(x - Math.round(radius / 2), y - Math.round(radius / 2), shine * 2, shine);
  }
}
