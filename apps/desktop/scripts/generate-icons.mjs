import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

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

function iconPixels(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const offset = (y * size + x) * 4;
    pixels.set(color, offset);
  };
  const palette = { bg: [8, 9, 13, 255], glow: [35, 62, 43, 255], body: [139, 255, 157, 255], shadow: [64, 126, 78, 255], eye: [255, 82, 109, 255] };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const distance = Math.hypot(x - size * 0.52, y - size * 0.47) / size;
    set(x, y, distance < 0.48 ? palette.glow : palette.bg);
  }
  const grid = 16;
  const scale = size / grid;
  const fill = (x, y, width, height, color) => {
    for (let py = Math.floor(y * scale); py < Math.ceil((y + height) * scale); py += 1)
      for (let px = Math.floor(x * scale); px < Math.ceil((x + width) * scale); px += 1) set(px, py, color);
  };
  fill(3, 5, 9, 6, palette.body);
  fill(9, 3, 5, 5, palette.body);
  fill(2, 8, 3, 2, palette.body);
  fill(4, 10, 2, 4, palette.shadow);
  fill(9, 10, 2, 4, palette.shadow);
  fill(4, 4, 2, 2, palette.body);
  fill(6, 3, 2, 2, palette.body);
  fill(8, 2, 2, 2, palette.body);
  fill(12, 4, 1, 1, palette.eye);
  fill(13, 7, 2, 1, palette.bg);
  return pixels;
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
console.log(`Generated Dino icons in ${root}`);
