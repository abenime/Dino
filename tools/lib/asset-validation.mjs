import { createHash } from 'node:crypto';
import { access, readFile, readdir, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { domainToASCII, URL } from 'node:url';
import { jsonEqual, validateJsonAgainstSchema, validateSchemaDefinition } from './json-schema-validation.mjs';
import { validateAwakeningVectorOutcomes } from './shared-contract-validation.mjs';

const REQUIRED_THEME_IDS = [
  'haunted-graveyard',
  'cursed-jungle',
  'meteor-wasteland',
  'fossil-laboratory',
  'midnight-museum'
];

const REQUIRED_DINO_IDS = [
  'tyrannosaurus',
  'triceratops',
  'velociraptor',
  'stegosaurus',
  'ankylosaurus',
  'spinosaurus',
  'parasaurolophus',
  'brachiosaurus'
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
  'focus'
];

const FORBIDDEN_SVG_PATTERNS = [
  [/<\s*script\b/i, 'script elements are forbidden'],
  [/<\s*(?:image|use|foreignObject|style|animate|animateTransform|set|a|iframe|object|embed)\b/i, 'active or reference-capable elements are forbidden'],
  [/\s(?:href|xlink:href)\s*=/i, 'references are forbidden'],
  [/\son[a-z][a-z0-9_-]*\s*=/i, 'event attributes are forbidden'],
  [/\sstyle\s*=/i, 'inline CSS is forbidden'],
  [/\burl\s*\(/i, 'CSS URL references are forbidden'],
  [/@import\b/i, 'CSS imports are forbidden'],
  [/<!DOCTYPE|<!ENTITY/i, 'document types and entities are forbidden'],
  [/<\?/i, 'processing instructions are forbidden'],
  [/\s(?:transform|filter|mask|clip-path)\s*=/i, 'transforms and effects are forbidden'],
  [/data:/i, 'data URLs are forbidden']
];

const ALLOWED_SVG_TAGS = new Set(['svg', 'title', 'desc', 'rect', 'polygon']);
const COLOR_PATTERN = /^#[0-9A-F]{6}$/;

export function validateSvgText(text, label = '<svg>') {
  const errors = [];
  const byteLength = Buffer.byteLength(text, 'utf8');

  if (byteLength > 4096) errors.push(`${label}: exceeds the 4096-byte compactness limit`);
  if (text.includes('\r')) errors.push(`${label}: must use LF line endings`);
  if (!text.endsWith('\n')) errors.push(`${label}: must end with a newline`);

  for (const [pattern, message] of FORBIDDEN_SVG_PATTERNS) {
    if (pattern.test(text)) errors.push(`${label}: ${message}`);
  }

  const rootMatch = text.match(/^<svg\b([^>]*)>/);
  if (!rootMatch) {
    errors.push(`${label}: must begin with an svg root element`);
    return errors;
  }

  const rootAttributes = rootMatch[1];
  if (!/\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(rootAttributes)) {
    errors.push(`${label}: must declare the SVG namespace`);
  }
  if (!/\bshape-rendering="crispEdges"/.test(rootAttributes)) {
    errors.push(`${label}: must request crispEdges rendering`);
  }
  if (!/\brole="img"/.test(rootAttributes) || !/\baria-labelledby="[^"]+"/.test(rootAttributes)) {
    errors.push(`${label}: must expose an accessible image role and labels`);
  }

  const viewBox = rootAttributes.match(/\bviewBox="([^"]+)"/);
  const width = rootAttributes.match(/\bwidth="([^"]+)"/);
  const height = rootAttributes.match(/\bheight="([^"]+)"/);
  if (!viewBox || !width || !height) {
    errors.push(`${label}: must declare viewBox, width, and height`);
  } else {
    const values = viewBox[1].split(/\s+/);
    if (values.length !== 4 || values.some((value) => !/^\d+$/.test(value))) {
      errors.push(`${label}: viewBox values must be non-negative integers`);
    } else if (values[0] !== '0' || values[1] !== '0' || values[2] !== width[1] || values[3] !== height[1]) {
      errors.push(`${label}: width and height must match a zero-origin viewBox`);
    }
  }

  if (!/<title\s+id="[^"]+">[^<]+<\/title>/.test(text)) {
    errors.push(`${label}: must contain a non-empty titled label`);
  }
  if (!/<desc\s+id="[^"]+">[^<]+<\/desc>/.test(text)) {
    errors.push(`${label}: must contain a non-empty description`);
  }

  const tags = [...text.matchAll(/<\/?([A-Za-z][A-Za-z0-9:-]*)\b/g)].map((match) => match[1]);
  for (const tag of tags) {
    if (!ALLOWED_SVG_TAGS.has(tag)) errors.push(`${label}: element <${tag}> is not allowed`);
  }

  const shapeCount = (text.match(/<(?:rect|polygon)\b/g) ?? []).length;
  if (shapeCount < 6) errors.push(`${label}: needs at least six geometric primitives`);

  for (const tagMatch of text.matchAll(/<(?:svg|rect|polygon)\b([^>]*)>/g)) {
    const attributes = tagMatch[1];
    for (const attrMatch of attributes.matchAll(/\b(viewBox|x|y|width|height|points)="([^"]*)"/g)) {
      const [, name, value] = attrMatch;
      const coordinates = value.trim().split(/[\s,]+/);
      if (coordinates.some((coordinate) => !/^-?\d+$/.test(coordinate))) {
        errors.push(`${label}: ${name} must contain integer-grid values only`);
      }
    }
    for (const fillMatch of attributes.matchAll(/\bfill="([^"]+)"/g)) {
      if (!COLOR_PATTERN.test(fillMatch[1])) errors.push(`${label}: fill colors must use uppercase six-digit hex`);
    }
  }

  if ((text.match(/<svg\b/g) ?? []).length !== 1 || (text.match(/<\/svg>/g) ?? []).length !== 1) {
    errors.push(`${label}: must contain exactly one svg root`);
  }

  return [...new Set(errors)];
}

export function normalizeNetworkHost(urlText) {
  let parsed;
  try {
    parsed = new URL(urlText);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  let host = parsed.hostname.toLowerCase();
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (!host || /[\u0000-\u0020\u007F]/.test(host) || host.length > 253) return null;
  return host;
}

export function classifyTrackerUrl(urlText, entries) {
  const normalizedHost = normalizeNetworkHost(urlText);
  if (!normalizedHost) return { decision: 'invalid', normalizedHost: null, matchedDomain: null };

  const matched = entries.find(({ domain, includeSubdomains }) =>
    normalizedHost === domain || (includeSubdomains && normalizedHost.endsWith(`.${domain}`))
  );

  return matched
    ? { decision: 'block', normalizedHost, matchedDomain: matched.domain }
    : { decision: 'allow', normalizedHost, matchedDomain: null };
}

function isValidDnsHost(host) {
  const ascii = domainToASCII(host).toLowerCase();
  if (!ascii || ascii.length > 253 || !ascii.includes('.')) return null;
  const labels = ascii.split('.');
  if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
  return ascii;
}

function normalizedHttpUrl(candidate) {
  try {
    return new URL(candidate).href;
  } catch {
    return null;
  }
}

export function routeOmnibox(input, searchTemplate = 'https://duckduckgo.com/?q={query}') {
  if (/[\u0000-\u001F\u007F]/.test(input)) return { action: 'reject', reason: 'control-character' };
  const value = input.trim();
  if (!value) return { action: 'reject', reason: 'empty' };

  const explicitHttp = /^https?:\/\//i.test(value);
  if (explicitHttp) {
    const uri = normalizedHttpUrl(value);
    return uri ? { action: 'navigate', uri } : { action: 'reject', reason: 'invalid-url' };
  }

  const explicitScheme = value.match(/^([a-z][a-z0-9+.-]*):/i);
  if (explicitScheme && !/^localhost:\d+(?:[/?#]|$)/i.test(value)) {
    const scheme = explicitScheme[1].toLowerCase();
    const blocked = new Set(['javascript', 'data', 'file']);
    return { action: 'reject', reason: blocked.has(scheme) ? 'blocked-scheme' : 'unsupported-scheme' };
  }

  if (/^localhost(?::\d+)?(?:[/?#]|$)/i.test(value) || /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:[/?#]|$)/.test(value) || /^\[[0-9a-f:]+\](?::\d+)?(?:[/?#]|$)/i.test(value)) {
    const uri = normalizedHttpUrl(`http://${value}`);
    return uri ? { action: 'navigate', uri } : { action: 'reject', reason: 'invalid-url' };
  }

  const hostCandidate = value.split(/[/?#]/, 1)[0];
  if (isValidDnsHost(hostCandidate)) {
    const uri = normalizedHttpUrl(`https://${value}`);
    if (uri) return { action: 'navigate', uri };
  }

  const query = value;
  return {
    action: 'search',
    query,
    uri: searchTemplate.replace('{query}', encodeURIComponent(query))
  };
}

export function validateTrackerVectorOutcomes(document, entries, label = 'shared/test-vectors/tracker-matching.json') {
  if (!Array.isArray(document?.vectors)) return [`${label}: cannot execute vectors from an invalid document shape`];
  const errors = [];
  for (const vector of document.vectors) {
    const actual = classifyTrackerUrl(vector.url, entries);
    if (!jsonEqual(actual, vector.expected)) errors.push(`${label} vector ${JSON.stringify(vector.name)}: expected ${JSON.stringify(vector.expected)}, got ${JSON.stringify(actual)}`);
  }
  return errors;
}

export function validateOmniboxVectorOutcomes(document, label = 'shared/test-vectors/omnibox-routing.json') {
  if (!Array.isArray(document?.vectors)) return [`${label}: cannot execute vectors from an invalid document shape`];
  const errors = [];
  for (const vector of document.vectors) {
    const actual = routeOmnibox(vector.input, document.fixtureSearchTemplate);
    if (!jsonEqual(actual, vector.expected)) errors.push(`${label} vector ${JSON.stringify(vector.name)}: expected ${JSON.stringify(vector.expected)}, got ${JSON.stringify(actual)}`);
  }
  return errors;
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function geometryFingerprint(text) {
  return sha256(
    text
      .replace(/<title[^>]*>.*?<\/title>/gs, '')
      .replace(/<desc[^>]*>.*?<\/desc>/gs, '')
      .replace(/\s(?:fill|id|aria-labelledby)="[^"]*"/g, '')
      .replace(/\s+/g, ' ')
  );
}

function relativePath(root, absolutePath) {
  return absolutePath.slice(root.endsWith(sep) ? root.length : root.length + 1).split(sep).join('/');
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  }));
  return nested.flat();
}

const MAX_SHARED_JSON_BYTES = 256 * 1024;

async function readJson(path, errors, label) {
  try {
    const metadata = await stat(path);
    if (metadata.size > MAX_SHARED_JSON_BYTES) {
      errors.push(`${label}: exceeds the ${MAX_SHARED_JSON_BYTES}-byte JSON limit`);
      return null;
    }
    const source = await readFile(path, 'utf8');
    return JSON.parse(source);
  } catch (error) {
    errors.push(`${label}: invalid JSON (${error.message})`);
    return null;
  }
}

async function loadContract(root, documentPath, schemaPath, errors) {
  const schema = await readJson(resolve(root, schemaPath), errors, schemaPath);
  const document = await readJson(resolve(root, documentPath), errors, documentPath);
  let schemaValid = false;
  let documentValid = false;

  if (schema) {
    const schemaErrors = validateSchemaDefinition(schema, { label: schemaPath });
    errors.push(...schemaErrors);
    schemaValid = schemaErrors.length === 0;
  }
  if (document && schemaValid) {
    const documentErrors = validateJsonAgainstSchema(document, schema, { label: documentPath });
    errors.push(...documentErrors);
    documentValid = documentErrors.length === 0;
  }

  return { document, documentValid };
}

function ensureSafeSharedPath(root, candidate, errors, label) {
  const absolute = resolve(root, candidate);
  const sharedRoot = resolve(root, 'shared');
  if (absolute !== sharedRoot && !absolute.startsWith(`${sharedRoot}${sep}`)) {
    errors.push(`${label}: path escapes shared/: ${candidate}`);
    return null;
  }
  return absolute;
}

function luminance(color) {
  const channels = color.slice(1).match(/../g).map((value) => Number.parseInt(value, 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(first, second) {
  const high = Math.max(luminance(first), luminance(second));
  const low = Math.min(luminance(first), luminance(second));
  return (high + 0.05) / (low + 0.05);
}

export async function validateRepository(root) {
  const errors = [];
  const counts = { svg: 0, themes: 0, dinosaurs: 0, trackerEntries: 0, goldenVectors: 0 };
  const assetsRoot = resolve(root, 'shared/assets');
  let svgFiles = [];

  try {
    svgFiles = (await listFiles(assetsRoot)).filter((path) => extname(path) === '.svg');
  } catch (error) {
    errors.push(`shared/assets: cannot enumerate assets (${error.message})`);
  }

  const expectedSvgPaths = [
    ...REQUIRED_THEME_IDS.map((id) => `shared/assets/themes/${id}.svg`),
    ...REQUIRED_DINO_IDS.map((id) => `shared/assets/dinos/${id}.svg`)
  ];
  const observedPaths = new Set(svgFiles.map((path) => relativePath(root, path)));
  for (const expected of expectedSvgPaths) {
    if (!observedPaths.has(expected)) errors.push(`${expected}: required SVG is missing`);
  }
  for (const observed of observedPaths) {
    if (!expectedSvgPaths.includes(observed)) errors.push(`${observed}: unexpected SVG asset`);
  }

  const contentHashes = new Map();
  const geometryHashes = new Map();
  for (const path of svgFiles) {
    const label = relativePath(root, path);
    const text = await readFile(path, 'utf8');
    errors.push(...validateSvgText(text, label));
    const contentHash = sha256(text);
    const geometryHash = geometryFingerprint(text);
    if (contentHashes.has(contentHash)) errors.push(`${label}: duplicates ${contentHashes.get(contentHash)}`);
    if (geometryHashes.has(geometryHash)) errors.push(`${label}: geometry duplicates ${geometryHashes.get(geometryHash)}`);
    contentHashes.set(contentHash, label);
    geometryHashes.set(geometryHash, label);
  }
  counts.svg = svgFiles.length;

  const themeContract = await loadContract(
    root,
    'shared/themes/themes.json',
    'shared/themes/themes.schema.json',
    errors
  );
  const themes = themeContract.document;
  if (themeContract.documentValid) {
    const themeItems = themes.themes;
    const dinoItems = themes.dinosaurs;
    counts.themes = themeItems.length;
    counts.dinosaurs = dinoItems.length;

    const themeIds = themeItems.map(({ id }) => id);
    const dinoIds = dinoItems.map(({ id }) => id);
    if (!jsonEqual(themeIds, REQUIRED_THEME_IDS)) errors.push('shared/themes/themes.json: theme IDs or order differ from the contract');
    if (!jsonEqual(dinoIds, REQUIRED_DINO_IDS)) errors.push('shared/themes/themes.json: dinosaur IDs or order differ from the contract');
    if (!themeIds.includes(themes.defaultThemeId)) errors.push('shared/themes/themes.json: defaultThemeId is unknown');

    for (const theme of themeItems) {
      const label = `theme ${theme.id}`;
      if (theme.asset !== `shared/assets/themes/${theme.id}.svg`) errors.push(`${label}: asset path does not match ID`);
      const path = ensureSafeSharedPath(root, theme.asset, errors, label);
      if (path) {
        try { await access(path); } catch { errors.push(`${label}: asset does not exist`); }
      }
      for (const dinoId of theme.featuredDinosaurIds) {
        if (!dinoIds.includes(dinoId)) errors.push(`${label}: unknown featured dinosaur ${dinoId}`);
      }
      if (!jsonEqual(Object.keys(theme.palette), PALETTE_KEYS)) errors.push(`${label}: palette keys or order differ from the contract`);
      if (contrastRatio(theme.palette.text, theme.palette.background) < 4.5) errors.push(`${label}: text/background contrast is below 4.5:1`);
      if (contrastRatio(theme.palette.text, theme.palette.surface) < 4.5) errors.push(`${label}: text/surface contrast is below 4.5:1`);
    }

    for (const dino of dinoItems) {
      const label = `dinosaur ${dino.id}`;
      if (dino.asset !== `shared/assets/dinos/${dino.id}.svg`) errors.push(`${label}: asset path does not match ID`);
      const path = ensureSafeSharedPath(root, dino.asset, errors, label);
      if (path) {
        try { await access(path); } catch { errors.push(`${label}: asset does not exist`); }
      }
    }

    const featured = new Set(themeItems.flatMap(({ featuredDinosaurIds }) => featuredDinosaurIds));
    for (const id of REQUIRED_DINO_IDS) {
      if (!featured.has(id)) errors.push(`dinosaur ${id}: is not featured by any theme`);
    }
  }

  const trackerContract = await loadContract(
    root,
    'shared/blocklists/starter-trackers.json',
    'shared/blocklists/starter-trackers.schema.json',
    errors
  );
  const policy = trackerContract.document;
  const policyEntries = trackerContract.documentValid ? policy.entries : [];
  if (trackerContract.documentValid) {
    counts.trackerEntries = policyEntries.length;
    const domains = policyEntries.map(({ domain }) => domain);
    const sorted = [...domains].sort((a, b) => a.localeCompare(b, 'en'));
    if (!jsonEqual(domains, sorted)) errors.push('shared/blocklists/starter-trackers.json: domains must be sorted');
    if (new Set(domains).size !== domains.length) errors.push('shared/blocklists/starter-trackers.json: domains must be unique');
    for (const entry of policyEntries) {
      if (entry.includeSubdomains !== true) errors.push(`tracker entry ${entry.domain}: starter entries must include subdomains`);
      if (entry.rationale.length < 12) errors.push(`tracker entry ${entry.domain}: rationale must contain at least 12 characters for source review`);
    }
  }

  const trackerVectorContract = await loadContract(
    root,
    'shared/test-vectors/tracker-matching.json',
    'shared/test-vectors/tracker-matching.schema.json',
    errors
  );
  const trackerVectors = trackerVectorContract.document;
  if (trackerVectorContract.documentValid && trackerContract.documentValid) {
    errors.push(...validateTrackerVectorOutcomes(trackerVectors, policyEntries));
    counts.goldenVectors += trackerVectors.vectors.length;
  }

  const omniboxVectorContract = await loadContract(
    root,
    'shared/test-vectors/omnibox-routing.json',
    'shared/test-vectors/omnibox-routing.schema.json',
    errors
  );
  const omnibox = omniboxVectorContract.document;
  if (omniboxVectorContract.documentValid) {
    errors.push(...validateOmniboxVectorOutcomes(omnibox));
    counts.goldenVectors += omnibox.vectors.length;
  }

  const awakeningVectorContract = await loadContract(
    root,
    'shared/test-vectors/awakening-state-machine.json',
    'shared/test-vectors/awakening-state-machine.schema.json',
    errors
  );
  const awakening = awakeningVectorContract.document;
  if (awakeningVectorContract.documentValid) {
    errors.push(...validateAwakeningVectorOutcomes(awakening));
    counts.goldenVectors += awakening.vectors.length;
  }

  const vectorNames = [];
  for (const contract of [trackerVectorContract, omniboxVectorContract, awakeningVectorContract]) {
    if (!contract.documentValid) continue;
    for (const vector of contract.document.vectors) vectorNames.push(`${contract.document.subject}:${vector.name}`);
  }
  if (new Set(vectorNames).size !== vectorNames.length) errors.push('shared/test-vectors: vector names must be unique within each subject');

  return { errors, counts };
}

export function formatValidationSummary({ errors, counts }) {
  if (errors.length > 0) return `Shared validation failed with ${errors.length} error(s).`;
  return `Shared validation passed: ${counts.svg} SVGs, ${counts.themes} themes, ${counts.dinosaurs} dinosaurs, ${counts.trackerEntries} tracker entries, ${counts.goldenVectors} golden vectors.`;
}
