#!/usr/bin/env node
// Source of truth for Dino's original sprites. Edit a grid below, then run:
//   node tools/generate-pixel-art.mjs
// Legend: # body  b belly  d marking  D far limb  s accent  e eye  w ivory  . empty
// The exposed top edge of every body is highlighted automatically.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const WIDTH = 32;
const HEIGHT = 20;
const SCALE = 2;
const IVORY = '#FFF3D6';
const EYE = '#17181B';

const sprites = {
  tyrannosaurus: {
    title: 'Pixel Tyrannosaurus',
    desc: 'A striped black-and-white tyrannosaurus leaning forward with a long tail, pale belly, and toothy jaw.',
    colors: { '#': '#BEBEBE', h: '#FFFFFF', b: '#EBEBEB', d: '#6E6E6E', D: '#6E6E6E', s: '#EBEBEB', w: '#FFFFFF' },
    grid: `
....................########
...................##########
..................####we######
..................####ee#######
..................#############
.................##############
................#####wbwbwbwb
.#.............#####bb
###...........d#####bbbbbbb
####.......##d###d##bbb
.#####..###d##d###d#bb
..##########d##d####bb##
....###############bb..#w
......############bb.##
........DDD######bb...#w
.........DDD.####
..........DD..###
.........DD...##
.........DD...##
.........DDDw.####w`,
  },
  triceratops: {
    title: 'Pixel Triceratops',
    desc: 'A sturdy coral triceratops with a golden frill, three ivory horns, and dark spots.',
    colors: { '#': '#E0745C', h: '#F7A58B', b: '#F8D7B0', d: '#B04F45', D: '#8E3F3C', s: '#F2B84B' },
    grid: `


..................ss
.................ssss...w
.................sdsss.ww...w
........######...ssssss#w..ww
.....###########.sdss#####ww
...####d###d####dssss##we###
..###d###d###d###sdss##ee###.w
.#################sss########w
.##################s##########
##.###############bb.#########
#..#############bbbb...###bbb
...###bbbbbbbbbbbbb
...#####DD...####DD
....###.DD....###DD
....###.DD....###DD
....###.DD....###DD
....###.DD....###DD
....wwwDDD....wwwDDD`,
  },
  velociraptor: {
    title: 'Pixel Velociraptor',
    desc: 'A lean blue velociraptor with an orange feather crest, banded tail, and raised claws.',
    colors: { '#': '#4C9FD8', h: '#8FD0F5', b: '#E6F0DC', d: '#2B6CA3', D: '#28577F', s: '#F58F4A' },
    grid: `

...................ss
..................ss######
...................s##we####
....................##ee######
...................######wbwb
#.................#####bbb
##...............#####b
.##d............#####bb
..##d##.....########bb
....##d##d##d##d####bb#ss
......###d##d##d###bb..#w
.........#########bb.##
...........######bb...#w
...........DD####
..........DD..###
...........DD..##
............D.##
...........DDw.##
..........DDDw.###w`,
  },
  stegosaurus: {
    title: 'Pixel Stegosaurus',
    desc: 'An olive stegosaurus with tall orange back plates and an ivory spiked tail.',
    colors: { '#': '#9BB84E', h: '#C8DF7C', b: '#F0E8B4', d: '#6E8C36', D: '#566F2C', s: '#F08A4B' },
    grid: `

.............ss
........ss..ssss..ss
.......ssss.ssss.ssss
....ss.ssss.ssss.ssss.ss
...ssss.ss########ss.ssss
...ssss.############..ss
w....#####d##d##d#####
.w.####d##d##d##d#######
w.#########d##d##d#######.####
.####.##################we###
#w....##################ee####
......#bbbbbbbbbbbb###.#####b
......####bbbbbb####...####bbb
......###DD....###DD
......###DD....###DD
......###DD....###DD
......###DD....###DD
......wwwDDD...wwwDDD`,
  },
  ankylosaurus: {
    title: 'Pixel Ankylosaurus',
    desc: 'A low sandy ankylosaurus covered in studded armour with a heavy tail club.',
    colors: { '#': '#C99A5B', h: '#EBC888', b: '#F3E0B5', d: '#936A3D', D: '#76532F', s: '#7E8794' },
    grid: `





..........w..w..w..w
........w.##.##.##.#.w
.......####d##d##d####
.ss..w##d##d##d##d##d#w
ssss.####d##d##d##d####.w
sssss##d##d##d##d##d#####w
ssss#####d##d##d##d####we##
.ss..w##################ee###
......#bbbbbbbbbbbbb#########
......##bbbbbbbbbbb##..#bbbb
......###DD.....###DD
......###DD.....###DD
......###DD.....###DD
......wwwDDD....wwwDDD`,
  },
  spinosaurus: {
    title: 'Pixel Spinosaurus',
    desc: 'A teal spinosaurus with a tall striped magenta sail and a long narrow snout.',
    colors: { '#': '#35AFA6', h: '#7BE0CF', b: '#EDE9BE', d: '#B83F71', D: '#216B6B', s: '#F0669A' },
    grid: `
...........sss
.........ssdssds
........sdssdssds
........sdssdssdss
.......ssdssdssdss.####
.......sdssdssdsss.##we###
......ssdssdssdss.###ee#######
......sdssdssdss..############
#....###########.####wbwbwbwb
##...################bbbbbbb
.###################bb
..##################bb#
....###############bb..#w
......############bb.##
........DDD######bb...#w
.........DDD.####
..........DD..###
.........DD...##
.........DD...##
.........DDDw.####w`,
  },
  parasaurolophus: {
    title: 'Pixel Parasaurolophus',
    desc: 'A lavender parasaurolophus with a long yellow crest sweeping behind its head.',
    colors: { '#': '#A987E0', h: '#D3BDF8', b: '#F4E4EC', d: '#7C5BB8', D: '#604692', s: '#F5CB5C' },
    grid: `
.............ss
..............sss
...............ssss
................sss####
..................##we##
..................##ee####
..................#######bb
.................#####bbbbb
#...............#####b
##............######bb
.###.....##########bb
..####d##d##d##d###bb
....###d##d##d####bb##
......###########bb..##
.......########bbb....w
.......DD#####b
........DD.###
.......DD..##
.......DD..##
.......DDDw.###w`,
  },
  brachiosaurus: {
    title: 'Pixel Brachiosaurus',
    desc: 'A golden brachiosaurus with a tall upright neck, freckled back, and pillar legs.',
    colors: { '#': '#E5AF45', h: '#FBD97D', b: '#FBEDC0', d: '#B67D2B', D: '#8F6125', s: '#FBEDC0' },
    grid: `
.....................#####
....................##we####
....................##ee####
....................#####bb
....................###b
...................d###b
...................###b
..................d###b
..................###bb
.......########..####b
....####d##d#########b
..####d##d##d##d####bb
.######d##d##d##d###bb
###.###############bb
#...##bbbbbbbbbbbbbb
....####DD....####DD
....####DD....####DD
....####DD....####DD
....####DD....####DD
....wwwwDDD...wwwwDDD`,
  },
};

function parse(grid, name) {
  const rows = grid.replace(/^\n/, '').split('\n');
  if (rows.length > HEIGHT || rows.some((row) => row.length > WIDTH)) throw new Error(`${name}: grid exceeds ${WIDTH}x${HEIGHT}`);
  while (rows.length < HEIGHT) rows.unshift('');
  const cells = rows.map((row) => [...row.padEnd(WIDTH, '.')]);
  return cells.map((row, y) => row.map((cell, x) => (cell === '#' && (cells[y - 1]?.[x] ?? '.') === '.' ? 'h' : cell)));
}

/** Greedily covers one key; cells painted by later layers may be used to merge rectangles. */
function cover(cells, key, reusable) {
  const pending = new Set();
  cells.forEach((row, y) => row.forEach((cell, x) => { if (cell === key) pending.add(y * WIDTH + x); }));
  const usable = (x, y) => x < WIDTH && y < HEIGHT && (cells[y][x] === key || reusable.has(cells[y][x]));
  const rects = [];
  while (pending.size) {
    const start = Math.min(...pending);
    const x0 = start % WIDTH;
    const y0 = Math.floor(start / WIDTH);
    let best = null;
    let limit = WIDTH;
    for (let h = 1; usable(x0, y0 + h - 1); h += 1) {
      let w = 0;
      while (w < limit && usable(x0 + w, y0 + h - 1)) w += 1;
      limit = w;
      let gain = 0;
      for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) if (pending.has(y * WIDTH + x)) gain += 1;
      if (!best || gain > best.gain) best = { x: x0, y: y0, w, h, gain };
    }
    for (let y = best.y; y < best.y + best.h; y += 1) for (let x = best.x; x < best.x + best.w; x += 1) pending.delete(y * WIDTH + x);
    rects.push(best);
  }
  return rects;
}

/** One polygon per colour: each rectangle is joined to the first corner by a zero-area bridge. */
function polygon(rects, fill) {
  const [first, ...rest] = rects;
  const corners = ({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  const points = [...corners(first), ...rest.flatMap((rect) => [...corners(rect), [first.x, first.y]])];
  return `<polygon fill="${fill}" points="${points.map(([x, y]) => `${x * SCALE},${y * SCALE}`).join(' ')}"/>`;
}

/** Returns a 20x32 grid of hex colours (or null) so app icons can reuse a sprite. */
export function spritePixels(name) {
  const colors = { w: IVORY, e: EYE, ...sprites[name].colors };
  return parse(sprites[name].grid, name).map((row) => row.map((cell) => colors[cell] ?? null));
}

async function main() {
  const output = fileURLToPath(new URL('../shared/assets/dinos/', import.meta.url));
  for (const [name, sprite] of Object.entries(sprites)) {
    const cells = parse(sprite.grid, name);
    const colors = { w: IVORY, e: EYE, ...sprite.colors };
    const order = ['D', '#', 'h', 'b', 's', 'd', 'w', 'e'];
    const shapes = order.flatMap((key, index) => {
      const rects = cover(cells, key, new Set(order.slice(index + 1)));
      return rects.length ? [polygon(rects, colors[key])] : [];
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH * SCALE} ${HEIGHT * SCALE}" width="${WIDTH * SCALE}" height="${HEIGHT * SCALE}" shape-rendering="crispEdges" role="img" aria-labelledby="${name}-title ${name}-desc">\n`
      + `<title id="${name}-title">${sprite.title}</title><desc id="${name}-desc">${sprite.desc}</desc>\n${shapes.join('\n')}\n</svg>\n`;
    await writeFile(`${output}${name}.svg`, svg);
    console.log(`${name}: ${svg.length} bytes`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
