#!/usr/bin/env node
// Source of truth for Dino's original sprites. Edit a grid below, then run:
//   node tools/generate-pixel-art.mjs && npm --prefix apps/desktop run icons
// This writes the shared SVGs plus the animated desktop and Android sprites.
// Legend: # body  b belly  d marking  D far limb  s accent  r blood  e eye  w ivory  . empty
// The exposed top edge of every body is highlighted automatically.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const WIDTH = 32;
const HEIGHT = 20;
const SCALE = 2;
const IVORY = '#FFF3D6';
const EYE = '#17181B';

const sprites = {
  tyrannosaurus: {
    title: 'Pixel Tyrannosaurus',
    desc: 'A crouching grey horned tyrannosaurus with a spined back, gaping fangs, and blood running from a red eye.',
    colors: { '#': '#A6A6A6', h: '#F2F2F2', b: '#D0D0D0', d: '#4A4A4A', D: '#606060', s: '#D0D0D0', w: '#FFFFFF', e: '#3D070C', r: '#E5202B' },
    drip: [21, 12],
    grid: `
......................w..w
.................w...ww.ww
.............w...##.########
.........w...ww.####eeee#####
......w..ww..#######erre######
......ww.##.########rree#######
#.....##########d###r##########
##...####d##d##d####r#eweeweew
.##.####d##d##d##d##r#eweeeeew
..#########d##d##d###reeeeeee
...##########d##d##bbreeweewew
.....##############bb.#########
.......###########bb....######
........#########bb.##
.......DDD#####b....w#w
......DDD..####......w
......DD....####
.......DD....###
.......DD...###
.....wDwD..w#w#`,
    // Hand-drawn running legs: each replaces the rows from legsFrom down.
    legsFrom: 14,
    strides: [
      `
.....DDDD######b....w#w
...DDDD....#####.....w
..DDD........####
.wDD...........###
.w..............###
...............w#w#w`,
      `
......#######DDD....w#w
....####....DDDDD....w
...###.........DDD
..w##...........DD
..w.............DD
...............wDwDw`,
    ],
  },
  triceratops: {
    title: 'Pixel Triceratops',
    desc: 'A sturdy coral triceratops with a golden frill, three ivory horns, and dark spots.',
    colors: { '#': '#E0745C', h: '#F7A58B', b: '#F8D7B0', d: '#B04F45', D: '#8E3F3C', s: '#F2B84B' },
    legsFrom: 14,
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
    legsFrom: 14,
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
    legsFrom: 15,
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
    legsFrom: 15,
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
    legsFrom: 15,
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
    legsFrom: 15,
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
    legsFrom: 15,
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

// Runner props use their own small palette and are never auto-highlighted.
const PROP_COLORS = { w: '#EDEDED', l: '#C4C4C4', g: '#858585', d: '#5C5C5C', k: '#202020', r: '#E5202B', h: '#7C7C7C', s: '#F6F6F6', t: '#CFCFCF', p: '#989898', b: '#FFFFFF' };
const props = {
  grave: [`
....llllll
..llggggggdd
.llggggggggdd
.lggwwwwwwggd
llgwwwwwwwwgdd
lggwkkwwkkwggd
lggwkrwwrkwggd
lggwwwkkwwwggd
lgggwwwwwwgggd
lgggwkwkwkgggd
lggggggkgggggd
lgggggkkgggggd
lggggggkgggggd
lggkkkgkkgkkgd
lggggggggkkggd
lggkkkkggkgggd
lgggggggggkggd
lggggggggggggd
.lgggggggggggd
dlggddggggddgd
dddddddddddddd`],
  skulls: [`
......wwwww
.....wwwwwww
.....wkkwkkw
.....wkrwrkw
.....wwwkwww
..lll.wkwkw.lll
.lllllwwwwwlllll
llllllldwdlllllll
lkklkkldwdlkklkkl
lkrlrkldwdlkrlrkl
.llkllldwdllkll
..lklkl.ww.lklkl`],
  hand: [`
.....ww
..w..ww.ww
.ww..ww.ww
.ww..kw.ww
.kw..ww.kw.w
.ww..ww.ww.ww
.wwk.wwkww.ww
..wwwwwwww.kw
..wwwwwwwwwww
...wwwwwwwww
...wwwwwwww
....wwwwww
.....wkkw
.....wkkw
.....wkkw
....dwkkwd
..dddwkkwddd
.dddddddddddd`],
  tree: [`
..d.......d
..g...d..gd
d.gg..g..g..d
gd.g..gd.g.dg
.gg.g.gg.gdg
..gg.gggggg..d
...gggggggg.gd
.d..gggggg.gg
.gg.ggggggggg
..ggggggggg
....ggggggg
....gkkgkkg
....gkrgrkg
....gkkgkkg
....ggggggg
....gkkkkkg
....kwkwkwk
....kkkkkkk
....gwkwkwg
....gggkggd
....ggggggd
...ggggggggd
...gggdggggd
..gggg.gggggd
.ggg.g..gg.ggd`],
  tentacle: [`
.....lll
....lllll
...lll.lll
...ll...ll..ll
...l...lll.llll
......lllw.l.ll
.....lllw....ll
....lllw....lll
....llw....llw
....lllw..llw
.....lllwllw
..l...llllw
.lll...lllw
ll.ll.llllw
l..lllllllw
...wlllllllw
..kkkllllkkk
..krklllwkrk
.dddllllllllddd
ddddddddddddddd`],
  spider: [`
........g
.g....ggggg....g
.gg..ggggggg..gg
..gg.gglwlgg.gg
...gggglwlgggg
.gg..ggggggg..gg
gg.ggggkkkgggg.gg
g...ggkrkrkgg...g
...gggkkkkkggg
..gg.ggrkrgg.gg
.gg...gwgwg...gg
.g.....w.w.....g
.g.............g
..g...........g`, `
........g
..g...ggggg...g
..gg.ggggggg.gg
...g.gglwlgg.g
.gggggglwlggggggg
gg...ggggggg...gg
g..ggggkkkgggg..g
..ggggkrkrkgggg
.gg..gkkkkkg..gg
.g..gggrkrggg..g
...gg.gwgwg.gg
...g...w.w...g
....g.......g
`],
  coffin: [`
..............ddd
............ddgggd
.....ww...ddggggd
....wwww.dgggggd
....krkr.dggggd
....wwwwdggggd
.w...kwkdgggd
.ww.wwwwdggd
..wwwwww.dd
llllllllllllllllllllll
lggggggggkkkgggggggggd
lgggggggkkwkkggggggggd
lggggggggkwkgggggggggd
ldggggggggkggggggggdgd
.dddddddddddddddddddd`],
  reaper: [`
.....gggg..wwww
....gggggg..wwwww
...ggkkkkgg...dww
...gkwwwwkg...d.w
...gkrwwrkg...d.w
...gkwkkwkg...d
...ggkwwkgg...d
...gggkkggg...d
..ggggggggg..ww
.gggggggggggwwd
.ggggkgggggggwd
.gggggkgggggg.d
.gggggkgggg...d
.gggggkgggg...d
.ggkgggkggg...d
..gkgggkgggg..d
..gkgggkgggg..d
..ggkggkggkg..d
.gggkggkggkg..d
.gggkggkggkgg.d
.gggkgggkgkgg.d
ggggggggkggkg.d
gg.ggg.gg.ggg.d
g...gg..g..gg.d
....g......g..d`],
  // An adult hiker: two running frames, then a crouch.
  runaway: [`
......hhhh
....hhhhhhh
..hhhhhhsss
hhhhhhhssks
hhh.hhhssss
hh...hhsss
h......ss
.....tttt
....ttttttss
...sttttt.ss
..ss.tttt
..s..tttt
.....pppp
....pppppp
....ppp.ppp
...ppp...ppp
..ppp.....pp
.ppp......ppp
bbp........pp
bb.........bbb`, `
......hhhh
....hhhhhhh
.hhhhhhhsss
hhhhhhhssks
hhhhhhhssss
.hh..hhsss
.......ss
.....tttt
....tttttt
...ssttttts
...s.ttttss
.....tttt
.....pppp
.....pppp
.....ppppp
.....pp.pp
....ppp..pp
....pp..bpp
....pp..bb
....bbb`, `
....hhhhh
.hhhhhhsss
hhhhhhssks
hh..hhssss
.....tttsss
....ttttt.ss
...pppptt
..ppppppppp
.pp....ppppp
.pbb......bbb`],
};

function encodeProp(name) {
  const frames = props[name].map((grid) => grid.replace(/^\n/, '').split('\n'));
  const keys = [...new Set(frames.flat().join('').replaceAll('.', ''))];
  return {
    colors: keys.map((key) => PROP_COLORS[key]),
    frames: frames.map((rows) => rows.map((row) => [...row].map((cell) => (cell === '.' ? '.' : keys.indexOf(cell))).join(''))),
  };
}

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

function palette(name) {
  return { w: IVORY, e: EYE, ...sprites[name].colors };
}

function cellColors(cells, name) {
  const colors = palette(name);
  return cells.map((row) => row.map((cell) => colors[cell] ?? null));
}

/** Returns a 20x32 grid of hex colours (or null) so app icons can reuse a sprite. */
export function spritePixels(name) {
  return cellColors(parse(sprites[name].grid, name), name);
}

/** Lifts one set of legs while the other pushes back, for sprites without hand-drawn strides. */
function autoStride(cells, from, liftFar) {
  const result = cells.map((row, y) => (y < from ? [...row] : row.map(() => '.')));
  for (const far of [true, false]) {
    const lifted = far === liftFar;
    for (let y = from; y < HEIGHT; y += 1) for (let x = 0; x < WIDTH; x += 1) {
      const cell = cells[y][x];
      if (cell === '.' || (cell === 'D') !== far) continue;
      const toY = lifted ? y - 2 : y;
      const toX = x + (lifted ? 1 : -1);
      if (toY >= from && toX >= 0 && toX < WIDTH) result[toY][toX] = cell;
    }
  }
  return result;
}

/** Standing frame, then two opposite strides. */
function spriteFrames(name) {
  const { grid, legsFrom, strides } = sprites[name];
  const standing = parse(grid, name);
  const running = strides
    ? strides.map((legs) => parse([...grid.replace(/^\n/, '').split('\n').slice(0, legsFrom), ...legs.replace(/^\n/, '').split('\n')].join('\n'), name))
    : [autoStride(standing, legsFrom, false), autoStride(standing, legsFrom, true)];
  return [standing, ...running].map((cells) => cellColors(cells, name));
}

/** Frames as rows of digits that index a shared colour list. */
function encode(name) {
  const frames = spriteFrames(name);
  const colors = [...new Set(frames.flat(2).filter(Boolean))];
  const rows = frames.map((frame) => frame.map((row) => row.map((color) => (color ? colors.indexOf(color) : '.')).join('').replace(/\.+$/, '')));
  return { colors, frames: rows, drip: sprites[name].drip ?? null };
}

function pathsByColor(name) {
  const paths = new Map();
  spritePixels(name).forEach((row, y) => {
    for (let x = 0; x < WIDTH;) {
      const color = row[x];
      const start = x;
      while (x < WIDTH && row[x] === color) x += 1;
      if (color) paths.set(color, `${paths.get(color) ?? ''}M${start},${y}h${x - start}v1h-${x - start}z`);
    }
  });
  return [...paths];
}

async function writeDesktopSprites() {
  const entries = Object.keys(sprites).map((name) => `  ${name}: ${JSON.stringify(encode(name))},`);
  await writeFile(new URL('apps/desktop/src/lib/game/dinoSprites.ts', ROOT), `/* Generated by tools/generate-pixel-art.mjs. Do not edit it directly. */
import type { DinoId } from '../browser/types';

export interface PixelSprite {
  /** Digits in each frame row index this list. */
  readonly colors: readonly string[];
  readonly frames: readonly (readonly string[])[];
}

/** Frames are standing, then two opposite strides. */
export interface DinoSprite extends PixelSprite {
  /** Where blood drips from, in sprite pixels. */
  readonly drip: readonly number[] | null;
}

export const DINO_SPRITES: Readonly<Record<DinoId, DinoSprite>> = {
${entries.join('\n')}
};

export const RUNNER_PROPS = {
${Object.keys(props).map((name) => `  ${name}: ${JSON.stringify(encodeProp(name))},`).join('\n')}
} satisfies Record<string, PixelSprite>;
`);
}

async function writeAndroidSprites() {
  const entries = Object.keys(sprites).map((name) => {
    const { colors, frames, drip } = encode(name);
    return `        "${name}" to DinoSprite(
            frames = frames(
                colors = listOf(${colors.map((color) => `Color(0xFF${color.slice(1)})`).join(', ')}),
${frames.map((rows) => `                "${rows.join('/')}",`).join('\n')}
            ),
            drip = ${drip ? `${drip[0]} to ${drip[1]}` : 'null'},
        ),`;
  });
  const android = new URL('apps/android/app/src/main/', ROOT);
  await writeFile(new URL('kotlin/dev/dino/browser/ui/dino/DinoSprites.kt', android), `// Generated by tools/generate-pixel-art.mjs. Do not edit it directly.
package dev.dino.browser.ui.dino

import androidx.compose.ui.graphics.Color

/** Digits in [rows] index [colors]; any other character is transparent. */
class PixelSprite(val rows: List<String>, val colors: List<Color>)

/** [frames] holds a standing frame, then two opposite strides. [drip] is where blood falls from. */
class DinoSprite(val frames: List<PixelSprite>, val drip: Pair<Int, Int>?) {
    /** Cycles stride, pass, opposite stride, pass. */
    fun running(seconds: Float): PixelSprite = when ((seconds * 12f).toInt() % 4) {
        0 -> frames[1]
        2 -> frames[2]
        else -> frames[0]
    }
}

object DinoSprites {
    fun dino(id: String): DinoSprite = sprites[id] ?: sprites.getValue("tyrannosaurus")

    fun sprite(id: String): PixelSprite = dino(id).frames.first()

    private fun frames(colors: List<Color>, vararg rows: String): List<PixelSprite> =
        rows.map { PixelSprite(it.split('/'), colors) }

    private val sprites: Map<String, DinoSprite> = mapOf(
${entries.join('\n')}
    )

${Object.keys(props).map((name) => {
    const { colors, frames } = encodeProp(name);
    return `    val ${name}: List<PixelSprite> = frames(
        colors = listOf(${colors.map((color) => `Color(0xFF${color.slice(1)})`).join(', ')}),
${frames.map((rows) => `        "${rows.join('/')}",`).join('\n')}
    )`;
  }).join('\n\n')}
}
`);

  const mascot = pathsByColor('tyrannosaurus');
  await writeFile(new URL('res/drawable/ic_launcher_foreground.xml', android), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="1.75"
        android:scaleY="1.75"
        android:translateX="26"
        android:translateY="36.5">
${mascot.map(([color, path]) => `        <path\n            android:fillColor="${color}"\n            android:pathData="${path}" />`).join('\n')}
    </group>
</vector>
`);
  const inline = `<svg class="dino" viewBox="0 0 ${WIDTH} ${HEIGHT}" shape-rendering="crispEdges" aria-hidden="true">${mascot.map(([color, path]) => `<path fill="${color}" d="${path}"/>`).join('')}</svg>`;
  for (const page of ['assets/newtab.html', 'assets/offline.html']) {
    const file = new URL(page, android);
    const html = (await readFile(file, 'utf8'))
      .replace(/<svg class="dino"[\s\S]*?<\/svg>/, () => inline)
      .replace(/^const PROPS=.*$/m, () => `const PROPS=${JSON.stringify({ skulls: encodeProp('skulls') })};`);
    await writeFile(file, html);
  }
}

async function main() {
  for (const [name, sprite] of Object.entries(sprites)) {
    const cells = parse(sprite.grid, name);
    const colors = palette(name);
    const order = ['D', '#', 'h', 'b', 's', 'd', 'w', 'e', 'r'];
    const shapes = order.flatMap((key, index) => {
      const rects = cover(cells, key, new Set(order.slice(index + 1)));
      return rects.length ? [polygon(rects, colors[key])] : [];
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH * SCALE} ${HEIGHT * SCALE}" width="${WIDTH * SCALE}" height="${HEIGHT * SCALE}" shape-rendering="crispEdges" role="img" aria-labelledby="${name}-title ${name}-desc">\n`
      + `<title id="${name}-title">${sprite.title}</title><desc id="${name}-desc">${sprite.desc}</desc>\n${shapes.join('\n')}\n</svg>\n`;
    await writeFile(new URL(`shared/assets/dinos/${name}.svg`, ROOT), svg);
    console.log(`${name}: ${svg.length} bytes`);
  }
  await writeDesktopSprites();
  await writeAndroidSprites();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
