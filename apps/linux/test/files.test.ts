import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { JsonFile } from '../src/files';

let folder: string;
let path: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'dino-files-'));
  path = join(folder, 'deep', 'state.json');
});
afterEach(() => rm(folder, { recursive: true, force: true }));

it('saves privately and reads back the newest value', async () => {
  const file = new JsonFile(path);
  expect(await file.read()).toBeNull();
  await Promise.all(Array.from({ length: 20 }, (_, value) => file.write({ value })));
  expect(await file.read()).toEqual({ value: 19 });
  expect((await stat(path)).mode & 0o777).toBe(0o600);
});

it('recovers from damage and keeps the good backup on the next save', async () => {
  const file = new JsonFile(path);
  await file.write({ value: 1 });
  await file.write({ value: 2 });
  await writeFile(path, '{"value":');
  expect(await file.read()).toEqual({ value: 1 });
  await file.write({ value: 3 });
  expect(JSON.parse(await readFile(`${path}.bak`, 'utf8'))).toEqual({ value: 1 });
  expect(await file.read()).toEqual({ value: 3 });
});

it('refuses oversized data and still saves afterwards', async () => {
  const file = new JsonFile(path);
  await expect(file.write('x'.repeat(9 * 1024 * 1024))).rejects.toThrow('too large');
  await file.write({ fine: true });
  expect(await file.read()).toEqual({ fine: true });
});
