import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

const MAX_BYTES = 8 * 1024 * 1024;

/** Reads JSON, falling back to the last good copy if the main file is damaged. */
export async function readJson(path: string): Promise<unknown | null> {
  for (const candidate of [path, `${path}.bak`]) {
    try {
      const text = await readFile(candidate, 'utf8');
      if (text.length <= MAX_BYTES) return JSON.parse(text);
    } catch {
      // Missing or damaged: try the next copy.
    }
  }
  return null;
}

/** Replaces the file in one step, so a crash never leaves half-written data. */
async function replace(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.tmp`;
  const file = await open(temporary, 'w', 0o600);
  try {
    await file.writeFile(text);
    await file.sync();
  } finally {
    await file.close();
  }
  try {
    // Only back up a readable file, so damage is never copied over the good backup.
    JSON.parse(await readFile(path, 'utf8'));
    await rename(path, `${path}.bak`);
  } catch {
    // There is nothing worth backing up.
  }
  await rename(temporary, path);
}

/** Saves one at a time. If several saves are waiting, only the newest is written. */
export class JsonFile {
  private queue: Promise<void> = Promise.resolve();
  private latest = 0;

  constructor(private readonly path: string) {}

  read(): Promise<unknown | null> {
    return readJson(this.path);
  }

  write(value: unknown): Promise<void> {
    const text = JSON.stringify(value);
    if (!text || text.length > MAX_BYTES) return Promise.reject(new Error('Saved data is too large'));
    const turn = ++this.latest;
    const save = this.queue.then(() => (turn === this.latest ? replace(this.path, text) : undefined));
    this.queue = save.catch(() => undefined);
    return save.then(() => (turn === this.latest ? undefined : this.queue));
  }
}
