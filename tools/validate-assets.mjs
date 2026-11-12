#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { formatValidationSummary, validateRepository } from './lib/asset-validation.mjs';

const toolsDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(toolsDirectory, '..');
const result = await validateRepository(repositoryRoot);

if (result.errors.length > 0) {
  for (const error of result.errors) console.error(`ERROR ${error}`);
  console.error(formatValidationSummary(result));
  process.exitCode = 1;
} else {
  console.log(formatValidationSummary(result));
}
