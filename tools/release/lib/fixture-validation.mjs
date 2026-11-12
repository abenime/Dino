import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseDocumentTypes, validateReleaseDocument, validateReleaseSchemas } from './release-validation.mjs';

const MAX_FIXTURE_BYTES = 256 * 1024;

async function readJson(path) {
  const source = await readFile(path, 'utf8');
  if (Buffer.byteLength(source, 'utf8') > MAX_FIXTURE_BYTES) throw new Error(`exceeds ${MAX_FIXTURE_BYTES} bytes`);
  return JSON.parse(source);
}

export async function validateFixtureSet(fixturesDirectory = fileURLToPath(new URL('../fixtures/', import.meta.url))) {
  const errors = await validateReleaseSchemas();
  const indexPath = resolve(fixturesDirectory, 'index.json');
  let index;
  try {
    index = await readJson(indexPath);
  } catch (error) {
    return { errors: [`tools/release/fixtures/index.json: ${error.message}`], validCount: 0, invalidCount: 0 };
  }

  if (index?.schemaVersion !== 1 || !Array.isArray(index.fixtures) || index.fixtures.length === 0 || index.fixtures.length > 100) {
    return { errors: [...errors, 'tools/release/fixtures/index.json: invalid fixture index shape'], validCount: 0, invalidCount: 0 };
  }

  let validCount = 0;
  let invalidCount = 0;
  const knownTypes = new Set(releaseDocumentTypes);
  const observedPaths = new Set();
  for (const fixture of index.fixtures) {
    const label = `tools/release/fixtures/${fixture?.path ?? '<missing>'}`;
    if (!fixture || typeof fixture.path !== 'string' || !knownTypes.has(fixture.type) || typeof fixture.valid !== 'boolean') {
      errors.push(`${label}: invalid fixture declaration`);
      continue;
    }
    if (observedPaths.has(fixture.path)) errors.push(`${label}: duplicate fixture declaration`);
    observedPaths.add(fixture.path);

    const absolute = resolve(fixturesDirectory, fixture.path);
    if (!absolute.startsWith(`${resolve(fixturesDirectory)}${sep}`)) {
      errors.push(`${label}: path escapes the fixture directory`);
      continue;
    }

    let document;
    try {
      document = await readJson(absolute);
    } catch (error) {
      errors.push(`${label}: ${error.message}`);
      continue;
    }

    const fixtureErrors = await validateReleaseDocument(fixture.type, document);
    if (fixture.valid) {
      validCount += 1;
      if (fixtureErrors.length > 0) errors.push(`${label}: expected valid, got ${fixtureErrors.join('; ')}`);
    } else {
      invalidCount += 1;
      if (fixtureErrors.length === 0) errors.push(`${label}: expected validation failure`);
      if (typeof fixture.expectedError !== 'string' || !fixtureErrors.some((error) => error.includes(fixture.expectedError))) {
        errors.push(`${label}: did not produce expected error ${JSON.stringify(fixture.expectedError)}; got ${fixtureErrors.join('; ')}`);
      }
    }
  }

  return { errors, validCount, invalidCount };
}
