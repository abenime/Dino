#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCandidateFiles, compareCandidateFiles, createCandidateManifest, writeJsonArtifact } from './lib/candidate-inventory.mjs';
import { sha256Document, validateReleaseDocument } from './lib/release-validation.mjs';
import { buildVerificationPlan, createGateRecord, knownScopeLimitations, runVerificationGate } from './lib/verification.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arguments_ = process.argv.slice(2);
let scope = 'all';
let outputDirectory;
let printPlan = false;

for (let index = 0; index < arguments_.length; index += 1) {
  const argument = arguments_[index];
  if (argument === '--scope') scope = arguments_[++index];
  else if (argument === '--output') outputDirectory = arguments_[++index];
  else if (argument === '--plan') printPlan = true;
  else if (argument === '--help') {
    console.log('Usage: node tools/release/verify.mjs [--scope foundation|windows|android|all] [--output artifacts/.../] [--plan]');
    process.exit(0);
  } else {
    throw new Error(`unknown argument: ${argument}`);
  }
}

const plan = buildVerificationPlan(scope);
if (printPlan) {
  for (const gate of plan) console.log(`${gate.gateId}: (${gate.cwd}) ${gate.command.join(' ')}`);
  console.log('candidate-source-stability: (.) internal compare-candidate-inventory');
  process.exit(0);
}

const startedAt = new Date();
const runId = startedAt.toISOString().replace(/[:.]/g, '-');
const bundleDirectory = (outputDirectory ?? `artifacts/release-verification/run-${runId}`).replace(/\/$/, '');
const manifest = await createCandidateManifest(root, { scope, now: startedAt });
const manifestErrors = await validateReleaseDocument('manifest', manifest);
if (manifestErrors.length > 0) throw new Error(`candidate manifest is invalid: ${manifestErrors.join('; ')}`);
const manifestArtifact = await writeJsonArtifact(root, `${bundleDirectory}/manifest.json`, manifest);

const results = [];
const outcomes = new Map();
for (const gate of plan) {
  if ((gate.dependsOn ?? []).some((dependency) => outcomes.get(dependency) !== 'pass')) {
    console.error(`SKIP ${gate.gateId}: a prerequisite gate did not pass.`);
    continue;
  }
  console.log(`RUN ${gate.gateId}: ${gate.command.join(' ')}`);
  const result = await runVerificationGate(root, gate, manifest.candidateId);
  const gateErrors = await validateReleaseDocument('gate', result);
  if (gateErrors.length > 0) throw new Error(`gate ${gate.gateId} produced invalid evidence: ${gateErrors.join('; ')}`);
  const artifact = await writeJsonArtifact(root, `${bundleDirectory}/gates/${gate.gateId}.json`, result);
  results.push({ result, artifact });
  outcomes.set(gate.gateId, result.outcome);
}

const stabilityGate = {
  gateId: 'candidate-source-stability',
  platform: 'root',
  category: 'foundation',
  command: ['internal', 'compare-candidate-inventory']
};
const stabilityStarted = new Date();
let stabilityResult;
try {
  const finalFiles = await collectCandidateFiles(root);
  const differences = compareCandidateFiles(manifest.files, finalFiles);
  const stabilityFinished = new Date();
  const summary = differences.length === 0
    ? null
    : `Candidate source changed during verification: ${differences.slice(0, 5).join('; ')}${differences.length > 5 ? `; and ${differences.length - 5} more` : ''}`.slice(0, 500);
  stabilityResult = createGateRecord(stabilityGate, manifest.candidateId, {
    startedAt: stabilityStarted.toISOString(),
    finishedAt: stabilityFinished.toISOString(),
    durationMs: stabilityFinished.getTime() - stabilityStarted.getTime(),
    outcome: differences.length === 0 ? 'pass' : 'fail',
    exitCode: differences.length === 0 ? 0 : 3,
    limitation: summary
  });
} catch (error) {
  const stabilityFinished = new Date();
  stabilityResult = createGateRecord(stabilityGate, manifest.candidateId, {
    startedAt: stabilityStarted.toISOString(),
    finishedAt: stabilityFinished.toISOString(),
    durationMs: stabilityFinished.getTime() - stabilityStarted.getTime(),
    outcome: 'fail',
    exitCode: 3,
    limitation: `Candidate source could not be re-inventoried: ${error.message}`.slice(0, 500)
  });
}
const stabilityErrors = await validateReleaseDocument('gate', stabilityResult);
if (stabilityErrors.length > 0) throw new Error(`source-stability gate produced invalid evidence: ${stabilityErrors.join('; ')}`);
const stabilityArtifact = await writeJsonArtifact(root, `${bundleDirectory}/gates/${stabilityResult.gateId}.json`, stabilityResult);
results.push({ result: stabilityResult, artifact: stabilityArtifact });
outcomes.set(stabilityResult.gateId, stabilityResult.outcome);

const limitations = [...manifest.limitations, ...knownScopeLimitations(scope)];
const recordedOutcomes = results.map(({ result }) => result.outcome);
const overallOutcome = recordedOutcomes.includes('fail')
  ? 'failed'
  : recordedOutcomes.includes('not-applicable') || limitations.length > 0 || results.length !== plan.length + 1
    ? 'incomplete'
    : 'passed';
const evidence = {
  schemaVersion: 1,
  kind: 'evidence-bundle',
  candidateId: manifest.candidateId,
  generatedAt: new Date().toISOString(),
  scope,
  metadataRevision: 1,
  supersedes: null,
  manifest: { path: manifestArtifact.path, sha256: manifestArtifact.sha256 },
  gateRecords: results.map(({ result, artifact }) => ({
    gateId: result.gateId,
    platform: result.platform,
    outcome: result.outcome,
    path: artifact.path,
    sha256: artifact.sha256
  })),
  artifacts: [],
  overallOutcome,
  limitations
};
const evidenceErrors = await validateReleaseDocument('evidence', evidence, {
  manifestDocument: manifest,
  gateDocuments: results.map(({ result }) => result)
});
if (evidenceErrors.length > 0) throw new Error(`evidence bundle is invalid: ${evidenceErrors.join('; ')}`);
const evidenceArtifact = await writeJsonArtifact(root, `${bundleDirectory}/evidence.json`, evidence);

console.log(`Verification evidence written to ${evidenceArtifact.path}`);
console.log(`Verification outcome: ${overallOutcome}; ${results.length}/${plan.length + 1} planned gates recorded; ${limitations.length} limitation(s).`);
if (overallOutcome === 'failed') process.exitCode = 1;
else if (overallOutcome === 'incomplete') process.exitCode = 2;

if (sha256Document(manifest) !== manifestArtifact.sha256) throw new Error('manifest hash changed after writing');
