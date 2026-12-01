import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DESKTOP_FILE } from './policy';

const run = promisify(execFile);
const SCHEMES = ['x-scheme-handler/http', 'x-scheme-handler/https'];

export async function isDefaultBrowser(): Promise<boolean> {
  try {
    const results = await Promise.all(SCHEMES.map((scheme) => run('xdg-mime', ['query', 'default', scheme], { timeout: 5_000 })));
    return results.every(({ stdout }) => stdout.trim() === DESKTOP_FILE);
  } catch {
    return false;
  }
}

/** Sets web links only, so local HTML files keep opening in the user's current app. */
export async function makeDefaultBrowser(): Promise<void> {
  await run('xdg-mime', ['default', DESKTOP_FILE, ...SCHEMES], { timeout: 5_000 });
  if (!(await isDefaultBrowser())) throw new Error('Ubuntu did not accept the change. Install the .deb first, or use Settings > Apps > Default Apps.');
}
