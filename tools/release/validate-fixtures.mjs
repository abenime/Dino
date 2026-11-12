#!/usr/bin/env node
import { validateFixtureSet } from './lib/fixture-validation.mjs';

const result = await validateFixtureSet();
if (result.errors.length > 0) {
  for (const error of result.errors) console.error(`ERROR ${error}`);
  console.error(`Release fixture validation failed with ${result.errors.length} error(s).`);
  process.exitCode = 1;
} else {
  console.log(`Release fixture validation passed: ${result.validCount} valid and ${result.invalidCount} invalid fixtures.`);
}
