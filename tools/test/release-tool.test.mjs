import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { collectCandidateFiles, compareCandidateFiles, createCandidateManifest, resolveArtifactOutput, writeJsonArtifact } from '../release/lib/candidate-inventory.mjs';
import { validateFixtureSet } from '../release/lib/fixture-validation.mjs';
import { sha256Document, validateReleaseDocument } from '../release/lib/release-validation.mjs';
import { buildVerificationPlan, sanitizedVerificationEnvironment } from '../release/lib/verification.mjs';

async function fixture(path) {
  return JSON.parse(await readFile(new URL(`../release/fixtures/${path}`, import.meta.url), 'utf8'));
}

test('release schemas accept every valid fixture and reject every invalid fixture', async () => {
  const result = await validateFixtureSet();
  assert.deepEqual(result.errors, []);
  assert.equal(result.validCount, 8);
  assert.equal(result.invalidCount, 8);
});

test('candidate inventory is deterministic, excludes generated trees, and writes only below ignored roots', async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'dino-release-tool-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(resolve(root, 'shared'), { recursive: true });
  await mkdir(resolve(root, 'node_modules/example'), { recursive: true });
  await mkdir(resolve(root, 'artifacts/old'), { recursive: true });
  await mkdir(resolve(root, 'apps/desktop/src/lib/generated'), { recursive: true });
  await mkdir(resolve(root, 'apps/desktop/public/generated/shared'), { recursive: true });
  await mkdir(resolve(root, 'apps/android/app/schemas'), { recursive: true });
  await writeFile(resolve(root, '.gitignore'), 'artifacts/\nreports/\nnode_modules/\n.env\n.env.*\n!.env.example\n', 'utf8');
  await writeFile(resolve(root, '.env'), 'SYNTHETIC_VALUE=excluded\n', 'utf8');
  await writeFile(resolve(root, '.env.example'), 'EXPECTED_NAME=\n', 'utf8');
  await writeFile(resolve(root, 'package.json'), '{"name":"fixture","version":"1.2.3"}\n', 'utf8');
  await writeFile(resolve(root, 'package-lock.json'), '{}\n', 'utf8');
  await writeFile(resolve(root, 'shared/contract.json'), '{"schemaVersion":1}\n', 'utf8');
  await writeFile(resolve(root, 'node_modules/example/generated.js'), 'ignored\n', 'utf8');
  await writeFile(resolve(root, 'artifacts/old/report.json'), '{}\n', 'utf8');
  await writeFile(resolve(root, 'apps/desktop/src/lib/generated/shared-contracts.ts'), 'generated\n', 'utf8');
  await writeFile(resolve(root, 'apps/desktop/public/generated/shared/asset.svg'), 'generated\n', 'utf8');
  await writeFile(resolve(root, 'apps/android/app/schemas/schema.json'), '{}\n', 'utf8');

  const first = await collectCandidateFiles(root);
  const second = await collectCandidateFiles(root);
  assert.deepEqual(first, second);
  const inventoriedPaths = first.map(({ path }) => path);
  assert.deepEqual(new Set(inventoriedPaths), new Set([
    '.env.example',
    '.gitignore',
    'apps/android/app/schemas/schema.json',
    'package-lock.json',
    'package.json',
    'shared/contract.json'
  ]));
  assert.deepEqual(inventoriedPaths, [...inventoriedPaths].sort((firstPath, secondPath) => firstPath.localeCompare(secondPath, 'en')));
  assert.ok(!inventoriedPaths.includes('.env'));
  assert.ok(!inventoriedPaths.some((path) => path.includes('apps/desktop/src/lib/generated/')));
  assert.ok(!inventoriedPaths.some((path) => path.includes('apps/desktop/public/generated/')));
  const changed = structuredClone(second);
  changed[0].sha256 = '0'.repeat(64);
  assert.deepEqual(compareCandidateFiles(first, changed), [`changed ${first[0].path}`]);

  const manifest = await createCandidateManifest(root, { scope: 'foundation', now: new Date('2026-11-12T10:00:00.000Z') });
  assert.deepEqual(await validateReleaseDocument('manifest', manifest), []);
  const written = await writeJsonArtifact(root, 'artifacts/release-verification/manifest.json', manifest);
  assert.equal(written.path, 'artifacts/release-verification/manifest.json');
  assert.equal(JSON.parse(await readFile(written.absolutePath, 'utf8')).treeSha256, manifest.treeSha256);

  assert.throws(() => resolveArtifactOutput(root, 'docs/manifest.json'), /below ignored artifacts\/ or reports\//);
  await assert.rejects(writeJsonArtifact(root, 'artifacts/release-verification/manifest.json', manifest), /already exists/);
});

test('verification plans run root and selected app checks without signing or publishing commands', () => {
  const windows = buildVerificationPlan('windows', { hostPlatform: 'win32' });
  assert.ok(windows.some(({ gateId }) => gateId === 'root-validation'));
  assert.ok(windows.some(({ gateId }) => gateId === 'desktop-frontend-validation'));
  assert.ok(windows.some(({ gateId }) => gateId === 'desktop-rust-tests'));

  const android = buildVerificationPlan('android', { hostPlatform: 'linux' });
  assert.ok(android.some(({ gateId }) => gateId === 'root-validation'));
  assert.ok(android.some(({ gateId }) => gateId === 'android-unit-tests'));
  assert.ok(android.some(({ gateId }) => gateId === 'android-release-lint'));
  assert.ok(android.some(({ gateId }) => gateId === 'android-unsigned-release-build'));

  const commands = [...windows, ...android].flatMap(({ command }) => command).join(' ');
  assert.doesNotMatch(commands, /\b(?:publish|deploy|sign|notarize|upload)\b/i);
});

test('verification environment drops credential-shaped variables', () => {
  const environment = sanitizedVerificationEnvironment({
    PATH: '/usr/bin',
    HOME: '/home/example',
    NPM_TOKEN: 'synthetic-value',
    SIGNING_PASSWORD: 'synthetic-value',
    JAVA_HOME: '/java'
  }, '/workspace');
  assert.equal(environment.PATH, '/usr/bin');
  assert.equal(environment.JAVA_HOME, '/java');
  assert.equal(environment.NPM_TOKEN, undefined);
  assert.equal(environment.SIGNING_PASSWORD, undefined);
  assert.equal(environment.GRADLE_USER_HOME, '/workspace/artifacts/release-tool-cache/gradle');
});

test('evidence validation checks manifest and gate hashes across records', async () => {
  const manifest = await fixture('valid/manifest-windows.json');
  const gate = await fixture('valid/gate-passed.json');
  const evidence = await fixture('valid/evidence-multiplatform.json');
  evidence.scope = 'foundation';
  evidence.manifest.sha256 = sha256Document(manifest);
  evidence.gateRecords = [{
    gateId: gate.gateId,
    platform: gate.platform,
    outcome: gate.outcome,
    path: 'gates/root-validation.json',
    sha256: sha256Document(gate)
  }];
  assert.deepEqual(await validateReleaseDocument('evidence', evidence, { manifestDocument: manifest, gateDocuments: [gate] }), []);

  evidence.gateRecords[0].sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  assert.match((await validateReleaseDocument('evidence', evidence, { manifestDocument: manifest, gateDocuments: [gate] })).join('\n'), /hash differs/);
});

test('CI workflows are least-privilege cross-checks with no signing or publishing step', async () => {
  const workflows = {
    root: await readFile(new URL('../../.github/workflows/root-validation.yml', import.meta.url), 'utf8'),
    desktop: await readFile(new URL('../../.github/workflows/desktop-cross-check.yml', import.meta.url), 'utf8'),
    android: await readFile(new URL('../../.github/workflows/android-cross-check.yml', import.meta.url), 'utf8')
  };
  for (const [name, workflow] of Object.entries(workflows)) {
    assert.match(workflow, /permissions:\n  contents: read/);
    assert.doesNotMatch(workflow, /secrets\.|\b(?:publish|deploy|codesign|notarize)\b/i, name);
    assert.ok(workflow.endsWith('\n'));
  }
  assert.match(workflows.root, /npm run check/);
  assert.match(workflows.desktop, /npm run validate/);
  assert.match(workflows.desktop, /cargo test/);
  assert.match(workflows.desktop, /cargo clippy/);
  assert.match(workflows.desktop, /Ensure validation left source unchanged/);
  assert.match(workflows.android, /actions\/setup-node@v4/);
  assert.match(workflows.android, /testDebugUnitTest/);
  assert.match(workflows.android, /lintRelease/);
  assert.match(workflows.android, /assembleRelease/);
  assert.match(workflows.android, /Ensure validation left source unchanged/);
});
