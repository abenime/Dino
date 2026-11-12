import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { validateJsonAgainstSchema, validateSchemaDefinition } from '../lib/json-schema-validation.mjs';
import { validateOmniboxVectorOutcomes, validateTrackerVectorOutcomes } from '../lib/asset-validation.mjs';
import { reduceAwakening, validateAwakeningVectorOutcomes } from '../lib/shared-contract-validation.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

async function json(path) {
  return JSON.parse(await readFile(resolve(root, path), 'utf8'));
}

async function contract(documentPath, schemaPath) {
  return { document: await json(documentPath), schema: await json(schemaPath), documentPath, schemaPath };
}

function errorsFor(document, schema, label = 'fixture') {
  return validateJsonAgainstSchema(document, schema, { label });
}

function expectInvalid(document, schema, pattern) {
  const errors = errorsFor(document, schema).join('\n');
  assert.match(errors, pattern);
}

const contractPaths = [
  ['shared/themes/themes.json', 'shared/themes/themes.schema.json'],
  ['shared/blocklists/starter-trackers.json', 'shared/blocklists/starter-trackers.schema.json'],
  ['shared/test-vectors/tracker-matching.json', 'shared/test-vectors/tracker-matching.schema.json'],
  ['shared/test-vectors/omnibox-routing.json', 'shared/test-vectors/omnibox-routing.schema.json'],
  ['shared/test-vectors/awakening-state-machine.json', 'shared/test-vectors/awakening-state-machine.schema.json']
];

for (const [documentPath, schemaPath] of contractPaths) {
  test(`${documentPath} matches its fully supported schema`, async () => {
    const { document, schema } = await contract(documentPath, schemaPath);
    assert.deepEqual(validateSchemaDefinition(schema, { label: schemaPath }), []);
    assert.deepEqual(errorsFor(document, schema, documentPath), []);
  });
}

test('schema support fails closed on an undeclared validation keyword', () => {
  assert.match(validateSchemaDefinition({ type: 'string', unsupportedBound: 10 }).join('\n'), /unsupported schema keyword/);
});

test('theme schema rejects extra, missing, enum, version, uniqueness, and string-bound violations', async () => {
  const { document, schema } = await contract('shared/themes/themes.json', 'shared/themes/themes.schema.json');

  const extra = structuredClone(document);
  extra.themes[0].unexpected = true;
  expectInvalid(extra, schema, /additional property is not allowed/);

  const missing = structuredClone(document);
  delete missing.themes[0].displayName;
  expectInvalid(missing, schema, /missing required property "displayName"/);

  const invalidEnum = structuredClone(document);
  invalidEnum.themes[0].awakeningEffect = 'unknown-effect';
  expectInvalid(invalidEnum, schema, /must be one of/);

  const invalidVersion = structuredClone(document);
  invalidVersion.schemaVersion = 2;
  expectInvalid(invalidVersion, schema, /must equal 1/);

  const duplicate = structuredClone(document);
  duplicate.themes[0].featuredDinosaurIds = ['tyrannosaurus', 'tyrannosaurus'];
  expectInvalid(duplicate, schema, /duplicates an earlier item/);

  const oversized = structuredClone(document);
  oversized.themes[0].displayName = 'x'.repeat(65);
  expectInvalid(oversized, schema, /at most 64 characters/);

  const missingPaletteField = structuredClone(document);
  delete missingPaletteField.themes[0].palette.focus;
  expectInvalid(missingPaletteField, schema, /missing required property "focus"/);
});

test('tracker schema rejects undeclared fields, malformed metadata, enums, versions, and collection bounds', async () => {
  const { document, schema } = await contract('shared/blocklists/starter-trackers.json', 'shared/blocklists/starter-trackers.schema.json');

  const extra = structuredClone(document);
  extra.entries[0].source = 'undeclared';
  expectInvalid(extra, schema, /additional property is not allowed/);

  const missing = structuredClone(document);
  delete missing.matching;
  expectInvalid(missing, schema, /missing required property "matching"/);

  const invalidEnum = structuredClone(document);
  invalidEnum.entries[0].category = 'profiling';
  expectInvalid(invalidEnum, schema, /must be one of/);

  const invalidVersion = structuredClone(document);
  invalidVersion.schemaVersion = 7;
  expectInvalid(invalidVersion, schema, /must equal 1/);

  const invalidDate = structuredClone(document);
  invalidDate.reviewedOn = '2026-02-30';
  expectInvalid(invalidDate, schema, /not a valid date/);

  const empty = structuredClone(document);
  empty.entries = [];
  expectInvalid(empty, schema, /at least 1 items/);

  const oversized = structuredClone(document);
  oversized.entries = Array.from({ length: 257 }, () => structuredClone(document.entries[0]));
  expectInvalid(oversized, schema, /at most 256 items/);
});

test('golden-vector schemas reject extra and missing fields, invalid versions, bounds, and result variants', async () => {
  for (const [documentPath, schemaPath] of contractPaths.slice(2)) {
    const { document, schema } = await contract(documentPath, schemaPath);

    const extra = structuredClone(document);
    extra.vectors[0].unexpected = true;
    expectInvalid(extra, schema, /additional property is not allowed/);

    const missing = structuredClone(document);
    delete missing.vectors[0].expected;
    expectInvalid(missing, schema, /missing required property "expected"/);

    const version = structuredClone(document);
    version.schemaVersion = 2;
    expectInvalid(version, schema, /must equal 1/);

    const nameBound = structuredClone(document);
    nameBound.vectors[0].name = 'x'.repeat(121);
    expectInvalid(nameBound, schema, /at most 120 characters/);
  }

  const tracker = await contract('shared/test-vectors/tracker-matching.json', 'shared/test-vectors/tracker-matching.schema.json');
  const trackerOutcome = structuredClone(tracker.document);
  trackerOutcome.vectors[0].expected.decision = 'redirect';
  expectInvalid(trackerOutcome, tracker.schema, /must match exactly one allowed shape/);

  const omnibox = await contract('shared/test-vectors/omnibox-routing.json', 'shared/test-vectors/omnibox-routing.schema.json');
  const omniboxOutcome = structuredClone(omnibox.document);
  omniboxOutcome.vectors[0].expected = { action: 'navigate', reason: 'empty' };
  expectInvalid(omniboxOutcome, omnibox.schema, /must match exactly one allowed shape/);

  const awakening = await contract('shared/test-vectors/awakening-state-machine.json', 'shared/test-vectors/awakening-state-machine.schema.json');
  const awakeningOutcome = structuredClone(awakening.document);
  awakeningOutcome.vectors[0].expected = { state: 'unknown', persistOnboardingComplete: false };
  expectInvalid(awakeningOutcome, awakening.schema, /must match exactly one allowed shape/);

  const scoreBound = structuredClone(awakening.document);
  scoreBound.vectors[0].event.score = 1000001;
  expectInvalid(scoreBound, awakening.schema, /must match exactly one allowed shape/);
});

test('reference execution rejects schema-valid but incorrect tracker and omnibox outcomes', async () => {
  const policy = await json('shared/blocklists/starter-trackers.json');
  const tracker = await json('shared/test-vectors/tracker-matching.json');
  tracker.vectors[0].expected = { decision: 'allow', normalizedHost: 'doubleclick.net', matchedDomain: null };
  assert.match(validateTrackerVectorOutcomes(tracker, policy.entries).join('\n'), /expected .* got/);

  const omnibox = await json('shared/test-vectors/omnibox-routing.json');
  omnibox.vectors[0].expected = {
    action: 'search',
    query: 'example.com',
    uri: 'https://duckduckgo.com/?q=example.com'
  };
  assert.match(validateOmniboxVectorOutcomes(omnibox).join('\n'), /expected .* got/);
});

test('awakening reference reducer executes every declared vector exactly', async () => {
  const document = await json('shared/test-vectors/awakening-state-machine.json');
  assert.deepEqual(validateAwakeningVectorOutcomes(document), []);
  for (const vector of document.vectors) assert.deepEqual(reduceAwakening(vector.from, vector.event), vector.expected, vector.name);
});

test('awakening outcome mismatches and malformed events fail safely', async () => {
  const document = await json('shared/test-vectors/awakening-state-machine.json');
  document.vectors.at(-1).expected.state = 'browser';
  assert.match(validateAwakeningVectorOutcomes(document).join('\n'), /expected .* got/);
  assert.throws(() => reduceAwakening('game', { type: 'score-changed', score: -1 }), /outside the supported bounds/);
  assert.throws(() => reduceAwakening('game', { type: 'transition-completed', extra: true }), /extra fields/);
  assert.throws(() => reduceAwakening('unknown', { type: 'suspended' }), /unsupported awakening state/);
});
