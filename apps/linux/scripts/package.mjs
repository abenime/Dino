// Builds the .deb, then checks it. A package that fails any check stops the build.
// DINO_BUILD_ONLY=1 skips the checks.
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
// Files copied into the package must not be writable by other users.
process.umask(0o022);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options });
  if (result.status !== 0) {
    console.error(result.stdout ?? '', result.stderr ?? '', result.error ?? '');
    throw new Error(`${command} failed`);
  }
  return result.stdout ?? '';
}

async function tidy(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await tidy(path);
    await chmod(path, (await stat(path)).mode & 0o755);
  }
}

await rm(join(root, 'release'), { recursive: true, force: true });
for (const folder of ['dist', 'build']) await tidy(join(root, folder));
for (const file of ['../../LICENSE', '../desktop/public/fonts/OFL.txt']) await chmod(join(root, file), 0o644);
run('npx', ['electron-builder', '--linux', 'deb', '--publish', 'never'], { stdio: 'inherit' });

const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const deb = join(root, 'release', `dino-browser_${version}_amd64.deb`);
if (process.env.DINO_BUILD_ONLY === '1') {
  console.log(`Built without checks: ${deb}`);
  process.exit(0);
}
const problems = [];
const check = (name, passed) => {
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}`);
  if (!passed) problems.push(name);
};

const unpacked = await mkdtemp(join(tmpdir(), 'dino-deb-'));
try {
  run('dpkg-deb', ['-R', deb, unpacked]);
  const listing = run('dpkg-deb', ['-c', deb]).trim().split('\n');
  check('every file belongs to root', listing.every((line) => /\s(?:root\/root|0\/0)\s/.test(line)));
  check('no file can be changed by other users', listing.every((line) => line.startsWith('l') || (line[5] !== 'w' && line[8] !== 'w')));

  const desktop = join(unpacked, 'usr/share/applications/dino-browser.desktop');
  const launcher = await readFile(desktop, 'utf8');
  run('desktop-file-validate', [desktop]);
  check('launcher can open web links', launcher.includes('MimeType=x-scheme-handler/http;x-scheme-handler/https;') && launcher.includes('%U'));
  check('launcher keeps the sandbox on', !launcher.includes('--no-sandbox'));

  const app = join(unpacked, 'opt/Dino');
  check('AppArmor profile is included', (await readFile(join(app, 'resources/apparmor-profile'), 'utf8')).includes('/opt/Dino/dino-browser'));
  const install = await readFile(join(unpacked, 'DEBIAN/postinst'), 'utf8');
  check('install script sets up the sandbox', install.includes('chrome-sandbox') && install.includes('/etc/apparmor.d/dino-browser'));
  for (const license of ['LICENSE.electron.txt', 'LICENSES.chromium.html', 'resources/licenses/Dino-LICENSE.txt', 'resources/licenses/PixelifySans-OFL.txt']) {
    check(`includes ${license}`, (await stat(join(app, license))).size > 500);
  }

  // Electron stores its security switches after this marker in the program itself.
  const binary = await readFile(join(app, 'dino-browser'));
  const marker = binary.indexOf('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
  const fuses = marker < 0 ? '' : binary.toString('latin1', marker + 34, marker + 42);
  check('cannot be used to run other code', fuses[0] === '0' && fuses[2] === '0' && fuses[3] === '0');
  check('cookies are encrypted', fuses[1] === '1');
  check('only runs its own packaged code', fuses[5] === '1' && fuses[7] === '0');

  const packages = run('dpkg-deb', ['-f', deb, 'Depends']);
  const needed = { 'libasound.so.2': 'libasound2', 'libgbm.so.1': 'libgbm1', 'libcups.so.2': 'libcups2', 'libnss3.so': 'libnss3', 'libgtk-3.so.0': 'libgtk-3-0' };
  for (const [library, name] of Object.entries(needed)) check(`needs ${name}`, !binary.includes(library) || packages.includes(name));
  const size = (await stat(deb)).size / 1024 / 1024;
  check(`download is under 120 MB (${size.toFixed(0)} MB)`, size < 120);
} finally {
  await rm(unpacked, { recursive: true, force: true });
}

if (problems.length) throw new Error(`Package checks failed: ${problems.join('; ')}`);
console.log(`Ready: ${deb}`);
