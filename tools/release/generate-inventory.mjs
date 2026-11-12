#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCandidateManifest, writeJsonArtifact } from './lib/candidate-inventory.mjs';
import { validateReleaseDocument } from './lib/release-validation.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arguments_ = process.argv.slice(2);
let scope = 'all';
let output;

for (let index = 0; index < arguments_.length; index += 1) {
  const argument = arguments_[index];
  if (argument === '--scope') scope = arguments_[++index];
  else if (argument === '--output') output = arguments_[++index];
  else if (argument === '--help') {
    console.log('Usage: node tools/release/generate-inventory.mjs [--scope foundation|windows|android|all] [--output artifacts/.../manifest.json]');
    process.exit(0);
  } else {
    throw new Error(`unknown argument: ${argument}`);
  }
}

const manifest = await createCandidateManifest(root, { scope });
const errors = await validateReleaseDocument('manifest', manifest);
if (errors.length > 0) throw new Error(`generated manifest is invalid: ${errors.join('; ')}`);
const requestedOutput = output ?? `artifacts/release-verification/${manifest.candidateId}/manifest.json`;
const written = await writeJsonArtifact(root, requestedOutput, manifest);
const missingLocks = manifest.lockInputs.filter((lock) => lock.required && !lock.present).length;
console.log(`Candidate inventory written to ${written.path}`);
console.log(`Inventory ${manifest.candidateId}: ${manifest.files.length} files, tree SHA-256 ${manifest.treeSha256}, source clean ${manifest.source.clean}, missing required locks ${missingLocks}.`);
