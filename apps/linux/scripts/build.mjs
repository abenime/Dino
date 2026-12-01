import { spawnSync } from 'node:child_process';
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));

if (!process.argv.includes('--skip-ui')) {
  const result = spawnSync('npm', ['run', 'build'], { cwd: path('../desktop/'), stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

await rm(path('dist/'), { recursive: true, force: true });
await mkdir(path('dist/'), { recursive: true });
await cp(path('../desktop/dist/'), path('dist/ui/'), { recursive: true });
await cp(path('build/icons/256x256.png'), path('dist/icon.png'));

// One small file each keeps startup fast. Electron is the only thing left outside.
const shared = { bundle: true, platform: 'node', format: 'cjs', external: ['electron'], minify: true, legalComments: 'none', logLevel: 'warning' };
await build({ ...shared, entryPoints: [path('src/main.ts')], outfile: path('dist/main.cjs'), target: 'node24' });
await build({ ...shared, entryPoints: [path('src/preload.ts')], outfile: path('dist/preload.cjs'), target: 'chrome156' });
console.log('Built the Linux app in apps/linux/dist');
