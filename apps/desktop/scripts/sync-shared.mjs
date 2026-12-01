import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(scriptDirectory, '..');
const repositoryRoot = resolve(desktopRoot, '../..');
const sharedRoot = resolve(repositoryRoot, 'shared');
const generatedSource = join(desktopRoot, 'src/lib/generated/shared-contracts.ts');
const generatedPublic = join(desktopRoot, 'public/generated/shared');

const THEME_IDS = [
  'haunted-graveyard',
  'cursed-jungle',
  'meteor-wasteland',
  'fossil-laboratory',
  'midnight-museum',
];
const DINOSAUR_IDS = [
  'tyrannosaurus',
  'triceratops',
  'velociraptor',
  'stegosaurus',
  'ankylosaurus',
  'spinosaurus',
  'parasaurolophus',
  'brachiosaurus',
];
const PALETTE_KEYS = [
  'background',
  'surface',
  'surfaceRaised',
  'primary',
  'secondary',
  'accent',
  'text',
  'textMuted',
  'danger',
  'focus',
];
const AWAKENING_EFFECTS = new Set([
  'grave-rise',
  'vine-snap',
  'impact-flash',
  'specimen-breach',
  'exhibit-blackout',
]);
const TRACKER_CATEGORIES = new Set([
  'advertising',
  'analytics',
  'content-recommendation',
  'measurement',
  'session-replay',
]);
const COLOR_PATTERN = /^#[0-9A-F]{6}$/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_JSON_BYTES = 128 * 1024;
const MAX_SVG_BYTES = 4 * 1024;

function fail(message) {
  throw new Error(`Shared desktop sync rejected input: ${message}`);
}

function runRootValidation() {
  // Node can start npm on Windows only through a shell. This command is fixed, so that is safe.
  const result = spawnSync('npm run check', {
    shell: true,
    cwd: repositoryRoot,
    env: process.env,
    stdio: 'inherit',
  });
  if (result.error) fail(`root validation could not start (${result.error.message})`);
  if (result.status !== 0) fail(`root validation exited with status ${result.status ?? 'unknown'}`);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertExactKeys(value, keys, label) {
  assert(isRecord(value), `${label} must be an object`);
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${label} has unsupported fields`);
}

function assertBoundedString(value, minimum, maximum, label) {
  assert(typeof value === 'string', `${label} must be a string`);
  assert(value.length >= minimum && value.length <= maximum, `${label} length must be ${minimum}-${maximum}`);
}

function sourcePath(relativePath) {
  const absolute = resolve(repositoryRoot, relativePath);
  assert(
    absolute === sharedRoot || absolute.startsWith(`${sharedRoot}${sep}`),
    `${relativePath} escapes shared/`,
  );
  return absolute;
}

async function readRegularFile(relativePath, maximumBytes) {
  const absolute = sourcePath(relativePath);
  const metadata = await lstat(absolute);
  assert(metadata.isFile() && !metadata.isSymbolicLink(), `${relativePath} must be a regular non-symlink file`);
  assert(metadata.size <= maximumBytes, `${relativePath} exceeds ${maximumBytes} bytes`);
  return readFile(absolute, 'utf8');
}

async function readJson(relativePath) {
  const text = await readRegularFile(relativePath, MAX_JSON_BYTES);
  try {
    return { value: JSON.parse(text), text };
  } catch (error) {
    fail(`${relativePath} is invalid JSON (${error instanceof Error ? error.message : 'parse failed'})`);
  }
}

function validateThemeContract(contract) {
  assertExactKeys(contract, ['$schema', 'schemaVersion', 'license', 'defaultThemeId', 'themes', 'dinosaurs'], 'theme contract');
  assert(contract.schemaVersion === 1, 'theme schemaVersion is unsupported');
  assert(contract.license === 'MIT', 'theme license is unsupported');
  assert(contract.defaultThemeId === THEME_IDS[0], 'default theme ID is unsupported');
  assert(Array.isArray(contract.themes) && contract.themes.length === 5, 'theme contract must contain exactly five themes');
  assert(Array.isArray(contract.dinosaurs) && contract.dinosaurs.length === 8, 'theme contract must contain exactly eight dinosaurs');
  assert(
    JSON.stringify(contract.themes.map((theme) => theme?.id)) === JSON.stringify(THEME_IDS),
    'theme IDs or order differ from the supported contract',
  );
  assert(
    JSON.stringify(contract.dinosaurs.map((dinosaur) => dinosaur?.id)) === JSON.stringify(DINOSAUR_IDS),
    'dinosaur IDs or order differ from the supported contract',
  );

  for (const theme of contract.themes) {
    assertExactKeys(
      theme,
      ['id', 'displayName', 'asset', 'featuredDinosaurIds', 'palette', 'awakeningEffect', 'normalBrowsingAnimated'],
      `theme ${theme?.id ?? '<missing>'}`,
    );
    assert(ID_PATTERN.test(theme.id), `theme ${theme.id} has an invalid ID`);
    assertBoundedString(theme.displayName, 1, 64, `theme ${theme.id} displayName`);
    assert(theme.asset === `shared/assets/themes/${theme.id}.svg`, `theme ${theme.id} asset path is invalid`);
    assert(
      Array.isArray(theme.featuredDinosaurIds)
        && theme.featuredDinosaurIds.length >= 1
        && theme.featuredDinosaurIds.length <= DINOSAUR_IDS.length
        && new Set(theme.featuredDinosaurIds).size === theme.featuredDinosaurIds.length
        && theme.featuredDinosaurIds.every((id) => DINOSAUR_IDS.includes(id)),
      `theme ${theme.id} has invalid featured dinosaur IDs`,
    );
    assertExactKeys(theme.palette, PALETTE_KEYS, `theme ${theme.id} palette`);
    for (const key of PALETTE_KEYS) {
      assert(COLOR_PATTERN.test(theme.palette[key]), `theme ${theme.id} palette.${key} is invalid`);
    }
    assert(AWAKENING_EFFECTS.has(theme.awakeningEffect), `theme ${theme.id} awakening effect is unsupported`);
    assert(theme.normalBrowsingAnimated === false, `theme ${theme.id} cannot animate normal browsing`);
  }

  for (const dinosaur of contract.dinosaurs) {
    assertExactKeys(dinosaur, ['id', 'displayName', 'asset'], `dinosaur ${dinosaur?.id ?? '<missing>'}`);
    assert(ID_PATTERN.test(dinosaur.id), `dinosaur ${dinosaur.id} has an invalid ID`);
    assertBoundedString(dinosaur.displayName, 1, 64, `dinosaur ${dinosaur.id} displayName`);
    assert(dinosaur.asset === `shared/assets/dinos/${dinosaur.id}.svg`, `dinosaur ${dinosaur.id} asset path is invalid`);
  }
}

function validateTrackerContract(contract) {
  assertExactKeys(
    contract,
    ['$schema', 'schemaVersion', 'title', 'license', 'selection', 'reviewedOn', 'matching', 'entries'],
    'tracker contract',
  );
  assert(contract.schemaVersion === 1, 'tracker schemaVersion is unsupported');
  assert(contract.license === 'MIT', 'tracker license is unsupported');
  assert(contract.selection === 'independent-manual-compilation', 'tracker selection metadata is unsupported');
  assert(contract.matching === 'canonical-host-equals-or-subdomain', 'tracker matching mode is unsupported');
  assertBoundedString(contract.title, 1, 128, 'tracker title');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(contract.reviewedOn), 'tracker review date is invalid');
  assert(Array.isArray(contract.entries) && contract.entries.length === 18, 'tracker contract must contain exactly 18 entries');

  let previous = '';
  const seen = new Set();
  for (const entry of contract.entries) {
    assertExactKeys(entry, ['domain', 'category', 'includeSubdomains', 'rationale'], `tracker ${entry?.domain ?? '<missing>'}`);
    assert(typeof entry.domain === 'string' && entry.domain.length <= 253 && DOMAIN_PATTERN.test(entry.domain), `tracker domain ${entry.domain} is invalid`);
    assert(!seen.has(entry.domain), `tracker domain ${entry.domain} is duplicated`);
    assert(!previous || previous.localeCompare(entry.domain, 'en') < 0, 'tracker domains must be strictly sorted');
    assert(TRACKER_CATEGORIES.has(entry.category), `tracker ${entry.domain} category is unsupported`);
    assert(entry.includeSubdomains === true, `tracker ${entry.domain} must include subdomains`);
    assertBoundedString(entry.rationale, 12, 160, `tracker ${entry.domain} rationale`);
    previous = entry.domain;
    seen.add(entry.domain);
  }
}

function validateVectorDocument(document, subject, maximumVectors) {
  assert(isRecord(document), `${subject} vectors must be an object`);
  assert(document.schemaVersion === 1, `${subject} vector schemaVersion is unsupported`);
  assert(document.subject === subject, `${subject} vector subject is unsupported`);
  assert(Array.isArray(document.vectors) && document.vectors.length >= 1 && document.vectors.length <= maximumVectors, `${subject} vector count is invalid`);
  const names = new Set();
  for (const vector of document.vectors) {
    assert(isRecord(vector), `${subject} vector must be an object`);
    assertBoundedString(vector.name, 1, 128, `${subject} vector name`);
    assert(!names.has(vector.name), `${subject} vector name ${vector.name} is duplicated`);
    names.add(vector.name);
  }
}

function validateVectors(omnibox, trackers, awakening) {
  validateVectorDocument(omnibox, 'omnibox-routing', 64);
  assertBoundedString(omnibox.fixtureSearchTemplate, 1, 512, 'omnibox search template');
  assert(omnibox.fixtureSearchTemplate.includes('{query}'), 'omnibox search template needs a query placeholder');
  for (const vector of omnibox.vectors) {
    assertBoundedString(vector.input, 0, 4096, `omnibox vector ${vector.name} input`);
    assert(isRecord(vector.expected), `omnibox vector ${vector.name} expected value is invalid`);
  }

  validateVectorDocument(trackers, 'tracker-host-matching', 64);
  assert(trackers.policyFile === 'shared/blocklists/starter-trackers.json', 'tracker vector policy path is unsupported');
  for (const vector of trackers.vectors) {
    assertBoundedString(vector.url, 1, 4096, `tracker vector ${vector.name} URL`);
    assert(isRecord(vector.expected), `tracker vector ${vector.name} expected value is invalid`);
  }

  validateVectorDocument(awakening, 'first-launch-awakening-state-machine', 64);
  assert(awakening.initialState === 'game', 'awakening initial state is unsupported');
  assert(JSON.stringify(awakening.states) === JSON.stringify(['game', 'transformation', 'browser']), 'awakening states are unsupported');
  for (const vector of awakening.vectors) {
    assert(['game', 'transformation', 'browser'].includes(vector.from), `awakening vector ${vector.name} has an invalid state`);
    assert(isRecord(vector.event) && typeof vector.event.type === 'string', `awakening vector ${vector.name} event is invalid`);
    assert(isRecord(vector.expected), `awakening vector ${vector.name} expected value is invalid`);
  }
}

function validateSvg(text, label) {
  assert(Buffer.byteLength(text, 'utf8') <= MAX_SVG_BYTES, `${label} exceeds ${MAX_SVG_BYTES} bytes`);
  assert(!text.includes('\r') && text.endsWith('\n'), `${label} must be LF text with a final newline`);
  assert(/^<svg\b/.test(text) && (text.match(/<svg\b/g) ?? []).length === 1 && (text.match(/<\/svg>/g) ?? []).length === 1, `${label} must contain one SVG root`);
  assert(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(text), `${label} is missing the SVG namespace`);
  assert(/shape-rendering="crispEdges"/.test(text), `${label} must request crisp edges`);
  assert(/role="img"/.test(text) && /aria-labelledby="[^"]+"/.test(text), `${label} must expose accessible image metadata`);
  assert(/<title\s+id="[^"]+">[^<]+<\/title>/.test(text), `${label} needs a title`);
  assert(/<desc\s+id="[^"]+">[^<]+<\/desc>/.test(text), `${label} needs a description`);
  assert(!/<\s*(?:script|image|use|foreignObject|style|animate|animateTransform|set|a|iframe|object|embed)\b/i.test(text), `${label} contains active or reference-capable content`);
  assert(!/\s(?:href|xlink:href|on[a-z][a-z0-9_-]*|style|transform|filter|mask|clip-path)\s*=/i.test(text), `${label} contains a forbidden attribute`);
  assert(!/\burl\s*\(|@import\b|<!DOCTYPE|<!ENTITY|<\?|data:/i.test(text), `${label} contains a forbidden reference`);
  const tags = [...text.matchAll(/<\/?([A-Za-z][A-Za-z0-9:-]*)\b/g)].map((match) => match[1]);
  assert(tags.every((tag) => ['svg', 'title', 'desc', 'rect', 'polygon'].includes(tag)), `${label} contains an unsupported element`);
  assert((text.match(/<(?:rect|polygon)\b/g) ?? []).length >= 6, `${label} needs at least six geometric primitives`);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function publicAssetUrl(sourceAsset) {
  return `/generated/${sourceAsset}`;
}

function generateTypeScript(themes, trackers, vectors) {
  const themeContract = {
    ...themes,
    themes: themes.themes.map((theme) => ({
      ...theme,
      sourceAsset: theme.asset,
      assetUrl: publicAssetUrl(theme.asset),
    })),
    dinosaurs: themes.dinosaurs.map((dinosaur) => ({
      ...dinosaur,
      sourceAsset: dinosaur.asset,
      assetUrl: publicAssetUrl(dinosaur.asset),
    })),
  };

  return `/* This file is generated by scripts/sync-shared.mjs. Do not edit it directly. */\n\n`
    + `export const SHARED_THEME_SCHEMA_VERSION = 1 as const;\n`
    + `export const SHARED_TRACKER_SCHEMA_VERSION = 1 as const;\n`
    + `export const SHARED_VECTOR_SCHEMA_VERSION = 1 as const;\n\n`
    + `export const SHARED_THEME_IDS = ${JSON.stringify(THEME_IDS, null, 2)} as const;\n`
    + `export type SharedThemeId = (typeof SHARED_THEME_IDS)[number];\n\n`
    + `export const SHARED_DINOSAUR_IDS = ${JSON.stringify(DINOSAUR_IDS, null, 2)} as const;\n`
    + `export type SharedDinosaurId = (typeof SHARED_DINOSAUR_IDS)[number];\n\n`
    + `export type SharedAwakeningEffect = 'grave-rise' | 'vine-snap' | 'impact-flash' | 'specimen-breach' | 'exhibit-blackout';\n`
    + `export type SharedTrackerCategory = 'advertising' | 'analytics' | 'content-recommendation' | 'measurement' | 'session-replay';\n\n`
    + `export const SHARED_THEME_CONTRACT = ${JSON.stringify(themeContract, null, 2)} as const;\n\n`
    + `export const SHARED_TRACKER_POLICY = ${JSON.stringify(trackers, null, 2)} as const;\n\n`
    + `export const SHARED_OMNIBOX_VECTORS = ${JSON.stringify(vectors.omnibox, null, 2)} as const;\n\n`
    + `export const SHARED_TRACKER_VECTORS = ${JSON.stringify(vectors.trackers, null, 2)} as const;\n\n`
    + `export const SHARED_AWAKENING_VECTORS = ${JSON.stringify(vectors.awakening, null, 2)} as const;\n`;
}

async function swapFile(staged, target) {
  await mkdir(dirname(target), { recursive: true });
  const backup = `${target}.previous`;
  await rm(backup, { force: true });
  let hadPrevious = false;
  try {
    await rename(target, backup);
    hadPrevious = true;
  } catch (error) {
    if (!isRecord(error) || error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(staged, target);
    if (hadPrevious) await rm(backup, { force: true });
  } catch (error) {
    if (hadPrevious) await rename(backup, target);
    throw error;
  }
}

async function swapDirectory(staged, target) {
  await mkdir(dirname(target), { recursive: true });
  const backup = `${target}.previous`;
  await rm(backup, { recursive: true, force: true });
  let hadPrevious = false;
  try {
    await rename(target, backup);
    hadPrevious = true;
  } catch (error) {
    if (!isRecord(error) || error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(staged, target);
    if (hadPrevious) await rm(backup, { recursive: true, force: true });
  } catch (error) {
    if (hadPrevious) await rename(backup, target);
    throw error;
  }
}

async function main() {
  // GitHub only builds the apps. Everywhere else, the checks run first.
  if (process.env.DINO_BUILD_ONLY !== '1') runRootValidation();

  const [themesDocument, trackerDocument, omniboxDocument, trackerVectorsDocument, awakeningDocument] = await Promise.all([
    readJson('shared/themes/themes.json'),
    readJson('shared/blocklists/starter-trackers.json'),
    readJson('shared/test-vectors/omnibox-routing.json'),
    readJson('shared/test-vectors/tracker-matching.json'),
    readJson('shared/test-vectors/awakening-state-machine.json'),
  ]);
  const themes = themesDocument.value;
  const trackers = trackerDocument.value;
  const omnibox = omniboxDocument.value;
  const trackerVectors = trackerVectorsDocument.value;
  const awakening = awakeningDocument.value;
  validateThemeContract(themes);
  validateTrackerContract(trackers);
  validateVectors(omnibox, trackerVectors, awakening);

  const assets = [
    ...themes.themes.map((theme) => theme.asset),
    ...themes.dinosaurs.map((dinosaur) => dinosaur.asset),
  ];
  const assetTexts = new Map();
  for (const asset of assets) {
    const text = await readRegularFile(asset, MAX_SVG_BYTES);
    validateSvg(text, asset);
    assetTexts.set(asset, text);
  }

  const stagingRoot = join(desktopRoot, `.shared-sync-${process.pid}`);
  const stagedPublic = join(stagingRoot, 'public');
  const stagedSource = join(stagingRoot, 'shared-contracts.ts');
  await rm(stagingRoot, { recursive: true, force: true });
  await mkdir(stagedPublic, { recursive: true });

  try {
    for (const [asset, text] of assetTexts) {
      const source = sourcePath(asset);
      const destination = join(stagedPublic, asset.replace(/^shared\//, ''));
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(source, destination);
      const copied = await readFile(destination, 'utf8');
      assert(copied === text, `${asset} changed while copying`);
    }

    const generatedText = generateTypeScript(themes, trackers, {
      omnibox,
      trackers: trackerVectors,
      awakening,
    });
    await writeFile(stagedSource, generatedText, 'utf8');

    const manifest = {
      schemaVersion: 1,
      acceptedContracts: { themes: 1, trackers: 1, vectors: 1 },
      files: [
        ['shared/themes/themes.json', themesDocument.text],
        ['shared/blocklists/starter-trackers.json', trackerDocument.text],
        ['shared/test-vectors/omnibox-routing.json', omniboxDocument.text],
        ['shared/test-vectors/tracker-matching.json', trackerVectorsDocument.text],
        ['shared/test-vectors/awakening-state-machine.json', awakeningDocument.text],
        ...[...assetTexts].map(([path, text]) => [path, text]),
      ].map(([path, text]) => ({ path, sha256: sha256(text) })),
    };
    await writeFile(join(stagedPublic, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    await swapDirectory(stagedPublic, generatedPublic);
    await swapFile(stagedSource, generatedSource);
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }

  const relativeSource = relative(desktopRoot, generatedSource).split(sep).join('/');
  console.log(`Desktop shared sync complete: ${assets.length} passive SVGs, ${trackers.entries.length} tracker domains, ${relativeSource}.`);
}

await main();
