import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spritePixels } from '../../../tools/generate-pixel-art.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src-tauri', 'icons');
mkdirSync(root, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const output = Buffer.alloc(data.length + 12);
  output.writeUInt32BE(data.length, 0);
  name.copy(output, 4);
  data.copy(output, 8);
  output.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
  return output;
}

// A 32x32 tile: a charcoal square with stepped corners, the mascot, and a grass strip.
const CORNER_INSETS = [5, 3, 2, 1, 1];
const sprite = spritePixels('tyrannosaurus');

function iconColor(x, y) {
  const inset = CORNER_INSETS[Math.min(y, 31 - y)] ?? 0;
  if (x < inset || x > 31 - inset) return null;
  const dino = sprite[y - 5]?.[x];
  if (dino && x > 0 && x < 31) return dino;
  if (y === 25) return '#E0E0E0';
  return y > 25 ? '#4A4A4A' : '#35363A';
}

function iconPixels(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const scale = size / 32;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const color = iconColor(Math.floor(x / scale), Math.floor(y / scale));
    if (color) pixels.set([...Buffer.from(color.slice(1), 'hex'), 255], (y * size + x) * 4);
  }
  return pixels;
}

function svg() {
  const rects = [];
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < 32;) {
    const color = iconColor(x, y);
    const start = x;
    while (x < 32 && iconColor(x, y) === color) x += 1;
    if (color) rects.push(`<path fill="${color}" d="M${start} ${y}h${x - start}v1H${start}z"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">\n${rects.join('\n')}\n</svg>\n`;
}

function png(size) {
  const pixels = iconPixels(size);
  const rows = [];
  for (let y = 0; y < size; y += 1) rows.push(Buffer.concat([Buffer.from([0]), pixels.subarray(y * size * 4, (y + 1) * size * 4)]));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const icon32 = png(32);
const icon128 = png(128);
const icon256 = png(256);
writeFileSync(join(root, 'icon.svg'), svg());
writeFileSync(join(root, '32x32.png'), icon32);
writeFileSync(join(root, '128x128.png'), icon128);
writeFileSync(join(root, '128x128@2x.png'), icon256);

const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
icoHeader[6] = 0;
icoHeader[7] = 0;
icoHeader[8] = 0;
icoHeader[9] = 0;
icoHeader.writeUInt16LE(1, 10);
icoHeader.writeUInt16LE(32, 12);
icoHeader.writeUInt32LE(icon256.length, 14);
icoHeader.writeUInt32LE(22, 18);
writeFileSync(join(root, 'icon.ico'), Buffer.concat([icoHeader, icon256]));
// Linux launchers pick the closest size from this folder.
const linuxIcons = join(root, '../../../linux/build/icons');
mkdirSync(linuxIcons, { recursive: true });
for (const size of [32, 64, 128, 256, 512]) writeFileSync(join(linuxIcons, `${size}x${size}.png`), png(size));
console.log(`Generated Dino icons in ${root} and ${linuxIcons}`);
