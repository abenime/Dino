import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { calculateInventoryHash, serializedJson } from './release-validation.mjs';

const EXCLUDED_DIRECTORIES = new Set([
  '.git', '.gradle', '.gradle-user-home', '.kotlin', '.android', '.npm', '.npm-cache', '.tooling', '.tmp',
  'node_modules', 'coverage', 'artifacts', 'reports', 'dist', 'target', 'build', 'bin', 'obj', 'AppPackages', 'BundleArtifacts'
]);
const EXCLUDED_DIRECTORY_PREFIXES = [
  'apps/desktop/public/generated/',
  'apps/desktop/src/lib/generated/'
];
const EXCLUDED_FILE_NAMES = new Set(['local.properties', '.DS_Store', '.env']);
const EXCLUDED_FILE_SUFFIXES = ['.jks', '.keystore', '.trace', '.hprof', '.log', '.salive'];
const OUTPUT_ROOTS = ['artifacts', 'reports'];
const MAX_INVENTORY_FILES = 20000;
const MAX_INVENTORY_FILE_BYTES = 1024 * 1024 * 1024;

function portablePath(root, path) {
  return relative(root, path).split(sep).join('/');
}

function excludedFile(name) {
  return EXCLUDED_FILE_NAMES.has(name) || EXCLUDED_FILE_SUFFIXES.some((suffix) => name.endsWith(suffix)) || (name.startsWith('.env.') && name !== '.env.example');
}

function excludedDirectory(root, path, name) {
  if (EXCLUDED_DIRECTORIES.has(name) || name.startsWith('.shared-sync-')) return true;
  const candidate = `${portablePath(root, path)}/`;
  return EXCLUDED_DIRECTORY_PREFIXES.some((prefix) => candidate.startsWith(prefix));
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function walk(root, directory, records) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((first, second) => first.name.localeCompare(second.name, 'en'));
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`candidate input contains a symbolic link: ${portablePath(root, path)}`);
    if (entry.isDirectory()) {
      if (!excludedDirectory(root, path, entry.name)) await walk(root, path, records);
      continue;
    }
    if (!entry.isFile() || excludedFile(entry.name)) continue;
    const metadata = await stat(path);
    if (metadata.size > MAX_INVENTORY_FILE_BYTES) throw new Error(`candidate input exceeds the per-file bound: ${portablePath(root, path)}`);
    records.push({ path: portablePath(root, path), bytes: metadata.size, sha256: await hashFile(path) });
    if (records.length > MAX_INVENTORY_FILES) throw new Error(`candidate contains more than ${MAX_INVENTORY_FILES} source files`);
  }
}

export async function collectCandidateFiles(root) {
  const absoluteRoot = resolve(root);
  const records = [];
  await walk(absoluteRoot, absoluteRoot, records);
  return records.sort((first, second) => first.path.localeCompare(second.path, 'en'));
}

export function compareCandidateFiles(expected, actual) {
  const expectedByPath = new Map(expected.map((record) => [record.path, record]));
  const actualByPath = new Map(actual.map((record) => [record.path, record]));
  const paths = [...new Set([...expectedByPath.keys(), ...actualByPath.keys()])].sort((first, second) => first.localeCompare(second, 'en'));
  const differences = [];
  for (const path of paths) {
    const before = expectedByPath.get(path);
    const after = actualByPath.get(path);
    if (!before) differences.push(`added ${path}`);
    else if (!after) differences.push(`removed ${path}`);
    else if (before.bytes !== after.bytes || before.sha256 !== after.sha256) differences.push(`changed ${path}`);
  }
  return differences;
}

function runGit(root, arguments_) {
  const result = spawnSync('git', arguments_, {
    cwd: root,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' },
    windowsHide: true
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

export function readSourceIdentity(root) {
  const revision = runGit(root, ['rev-parse', '--verify', 'HEAD']);
  const tag = revision ? runGit(root, ['describe', '--tags', '--exact-match', revision]) : null;
  const statusText = runGit(root, ['status', '--porcelain=v1', '--untracked-files=all']);
  return {
    revision: revision && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(revision) ? revision : null,
    tag: tag || null,
    clean: revision !== null && statusText === ''
  };
}

function expectedLocks(scope) {
  const locks = [{ path: 'package-lock.json', required: true }];
  if (scope === 'windows' || scope === 'all') {
    locks.push(
      { path: 'apps/desktop/package-lock.json', required: true },
      { path: 'apps/desktop/src-tauri/Cargo.lock', required: true }
    );
  }
  if (scope === 'android' || scope === 'all') {
    locks.push(
      { path: 'apps/android/gradle/wrapper/gradle-wrapper.properties', required: true },
      { path: 'apps/android/app/gradle.lockfile', required: true }
    );
  }
  return locks;
}

async function lockRecords(root, scope) {
  const records = [];
  for (const expected of expectedLocks(scope)) {
    const path = resolve(root, expected.path);
    try {
      const metadata = await stat(path);
      if (!metadata.isFile()) throw new Error(`locked input is not a regular file: ${expected.path}`);
      records.push({ ...expected, present: true, sha256: await hashFile(path) });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      records.push({ ...expected, present: false, sha256: null });
    }
  }
  return records;
}

export async function createCandidateManifest(root, { scope = 'all', now = new Date() } = {}) {
  if (!['foundation', 'windows', 'android', 'all'].includes(scope)) throw new TypeError(`unsupported verification scope: ${scope}`);
  const absoluteRoot = resolve(root);
  const packageDocument = JSON.parse(await readFile(resolve(absoluteRoot, 'package.json'), 'utf8'));
  const files = await collectCandidateFiles(absoluteRoot);
  const treeSha256 = calculateInventoryHash(files);
  const sharedFiles = files.filter((file) => file.path.startsWith('shared/'));
  const source = readSourceIdentity(absoluteRoot);
  const locks = await lockRecords(absoluteRoot, scope);
  const limitations = [];
  if (source.revision === null) limitations.push('No immutable source revision is available; this inventory is not release provenance.');
  if (!source.clean) limitations.push('The source tree is not clean; this inventory is not a releasable candidate freeze.');
  for (const lock of locks) {
    if (lock.required && !lock.present) limitations.push(`Required locked input is missing: ${lock.path}.`);
  }

  const versionId = String(packageDocument.version).toLowerCase().replace(/[^a-z0-9.-]/g, '-');
  return {
    schemaVersion: 1,
    kind: 'candidate-manifest',
    candidateId: `dino-${versionId}-${treeSha256.slice(0, 12)}`,
    projectVersion: packageDocument.version,
    generatedAt: now.toISOString(),
    configuration: 'release-verification',
    scope,
    source,
    treeSha256,
    sharedTreeSha256: sharedFiles.length > 0 ? calculateInventoryHash(sharedFiles) : null,
    files,
    lockInputs: locks,
    limitations
  };
}

function isWithin(parent, candidate) {
  return candidate.startsWith(`${parent}${sep}`);
}

export function resolveArtifactOutput(root, requestedPath) {
  const absoluteRoot = resolve(root);
  const output = resolve(absoluteRoot, requestedPath);
  if (!OUTPUT_ROOTS.some((directory) => isWithin(resolve(absoluteRoot, directory), output))) {
    throw new Error('release output must be a file below ignored artifacts/ or reports/');
  }
  return output;
}

async function assertIgnoredOutputRoot(root, output) {
  const gitignore = await readFile(resolve(root, '.gitignore'), 'utf8');
  const relativeOutput = portablePath(root, output);
  const outputRoot = relativeOutput.split('/')[0];
  if (!gitignore.split(/\r?\n/).includes(`${outputRoot}/`)) throw new Error(`${outputRoot}/ is not declared as ignored output`);
}

async function rejectSymlinkParents(root, output) {
  const parent = dirname(output);
  const relativeParent = relative(root, parent);
  let current = root;
  for (const part of relativeParent.split(sep).filter(Boolean)) {
    current = resolve(current, part);
    try {
      const metadata = await lstat(current);
      if (metadata.isSymbolicLink()) throw new Error(`release output parent is a symbolic link: ${portablePath(root, current)}`);
      if (!metadata.isDirectory()) throw new Error(`release output parent is not a directory: ${portablePath(root, current)}`);
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
}

export async function writeJsonArtifact(root, requestedPath, document) {
  const absoluteRoot = resolve(root);
  const output = resolveArtifactOutput(absoluteRoot, requestedPath);
  await assertIgnoredOutputRoot(absoluteRoot, output);
  await rejectSymlinkParents(absoluteRoot, output);
  await mkdir(dirname(output), { recursive: true });
  try {
    await lstat(output);
    throw new Error(`release output already exists: ${portablePath(absoluteRoot, output)}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = resolve(dirname(output), `.${basename(output)}.${process.pid}.${Date.now()}.tmp`);
  await writeFile(temporary, serializedJson(document), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  await rename(temporary, output);
  return { absolutePath: output, path: portablePath(absoluteRoot, output), sha256: await hashFile(output) };
}
