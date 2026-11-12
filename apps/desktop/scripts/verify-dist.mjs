import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const distRoot = join(desktopRoot, 'dist');

async function filesBelow(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesBelow(path) : [path];
  }));
  return nested.flat();
}

const files = await filesBelow(distRoot);
const maps = files.filter((path) => extname(path) === '.map');
const mappedScripts = [];
for (const path of files.filter((candidate) => extname(candidate) === '.js')) {
  if ((await readFile(path, 'utf8')).includes('sourceMappingURL=')) mappedScripts.push(path);
}

const sharedAssetRoot = join(distRoot, 'generated/shared/assets');
const sharedSvgFiles = files.filter((path) => path.startsWith(`${sharedAssetRoot}${sep}`) && extname(path) === '.svg');
if (sharedSvgFiles.length !== 13) {
  throw new Error(`Production bundle must contain 13 generated shared SVGs; found ${sharedSvgFiles.length}`);
}
const manifestPath = join(distRoot, 'generated/shared/manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (manifest?.schemaVersion !== 1 || manifest?.acceptedContracts?.themes !== 1 || manifest?.acceptedContracts?.trackers !== 1 || manifest?.acceptedContracts?.vectors !== 1) {
  throw new Error('Production bundle has an unsupported generated shared manifest');
}

if (maps.length || mappedScripts.length) {
  const labels = [...maps, ...mappedScripts]
    .map((path) => relative(desktopRoot, path).split(sep).join('/'))
    .join(', ');
  throw new Error(`Production source maps are forbidden: ${labels}`);
}

console.log(`Desktop release asset check passed: ${files.length} files and no source maps.`);
