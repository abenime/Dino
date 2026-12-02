#!/usr/bin/env node
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { validateTaskPlan } from './lib/spec-task-validation.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const steeringNames = ['product', 'tech', 'structure', 'security', 'performance'];
const specNames = ['windows-browser', 'android-browser', 'linux-browser', 'release-and-submission'];
const unresolved = /\b(?:TODO|TBD|FIXME|XXX|PLACEHOLDER)\b/i;

async function text(path) {
  try {
    return await readFile(resolve(root, path), 'utf8');
  } catch (error) {
    errors.push(`${path}: cannot read (${error.message})`);
    return '';
  }
}

function requireHeadings(path, content, headings) {
  for (const heading of headings) {
    if (!content.includes(`## ${heading}`)) errors.push(`${path}: missing "## ${heading}"`);
  }
}

for (const name of steeringNames) {
  const path = `.kiro/steering/${name}.md`;
  const content = await text(path);
  if (!content.startsWith('---\ninclusion: always\n---\n')) errors.push(`${path}: must have explicit always-on front matter`);
  if (unresolved.test(content)) errors.push(`${path}: contains an unresolved marker`);
}

for (const name of specNames) {
  const base = `.kiro/specs/${name}`;
  const requirementsPath = `${base}/requirements.md`;
  const designPath = `${base}/design.md`;
  const tasksPath = `${base}/tasks.md`;
  const requirements = await text(requirementsPath);
  const design = await text(designPath);
  const tasks = await text(tasksPath);

  if (!requirements.startsWith('# Requirements Document\n')) errors.push(`${requirementsPath}: invalid title`);
  requireHeadings(requirementsPath, requirements, ['Introduction', 'Glossary', 'Requirements']);
  if ((requirements.match(/\*\*User Story:\*\*/g) ?? []).length < 6) errors.push(`${requirementsPath}: needs at least six user stories`);
  if ((requirements.match(/^\d+\. .+\bSHALL\b.+$/gm) ?? []).length < 24) errors.push(`${requirementsPath}: needs at least 24 EARS acceptance criteria`);

  if (!design.startsWith('# Design Document\n')) errors.push(`${designPath}: invalid title`);
  requireHeadings(designPath, design, ['Overview', 'Goals and Non-Goals', 'Architecture', 'Components and Interfaces', 'Data Models', 'Error Handling', 'Security', 'Performance', 'Testing Strategy', 'Requirements Traceability']);

  if (!tasks.startsWith('# Implementation Plan\n')) errors.push(`${tasksPath}: invalid title`);
  errors.push(...validateTaskPlan(tasks, tasksPath));

  for (const [path, content] of [[requirementsPath, requirements], [designPath, design], [tasksPath, tasks]]) {
    if (unresolved.test(content)) errors.push(`${path}: contains an unresolved marker`);
    if (!content.endsWith('\n')) errors.push(`${path}: must end with a newline`);
  }
}

const hooksDirectory = resolve(root, '.kiro/hooks');
try {
  const hookFiles = (await readdir(hooksDirectory)).filter((name) => name.endsWith('.json'));
  if (hookFiles.length < 2) errors.push('.kiro/hooks: at least two scoped validation hooks are required');
  for (const name of hookFiles) {
    const path = `.kiro/hooks/${name}`;
    let document;
    try { document = JSON.parse(await text(path)); } catch (error) { errors.push(`${path}: invalid JSON (${error.message})`); continue; }
    if (document.version !== 'v1' || !Array.isArray(document.hooks) || document.hooks.length === 0) errors.push(`${path}: invalid standalone hook shape`);
    for (const hook of document.hooks ?? []) {
      if (!hook.name || !hook.trigger || hook.action?.type !== 'command' || !hook.action.command) errors.push(`${path}: hook is missing required command fields`);
      if (hook.trigger === 'PostFileSave' && !hook.matcher) errors.push(`${path}: file-save hook must be path-scoped`);
      if (/\b(?:rm|rmdir|del|erase|deploy|publish)\b|git\s+(?:reset|clean|push)|--fix|[<>]{1,2}/i.test(hook.action?.command ?? '')) errors.push(`${path}: hook command appears mutating or destructive`);
    }
  }
} catch (error) {
  errors.push(`.kiro/hooks: cannot enumerate (${error.message})`);
}

// The intent record is optional; when it is present its content must be the original.
let dino = null;
try {
  dino = await readFile(resolve(root, 'dino.txt'), 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') errors.push(`dino.txt: cannot read (${error.message})`);
}
const expectedDinoHash = '49b25bd0562710cbbc3c6a9c6f022f19e6da146c6878571221e007ee09a48ab9';
if (dino !== null && createHash('sha256').update(dino).digest('hex') !== expectedDinoHash) {
  errors.push('dino.txt: content differs from the protected project-intent baseline');
}

const gitignore = await text('.gitignore');
if (!gitignore.includes('!.kiro/') || !gitignore.includes('!.kiro/**')) errors.push('.gitignore: must explicitly keep .kiro visible');

if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR ${error}`);
  console.error(`Kiro foundation validation failed with ${errors.length} error(s).`);
  process.exitCode = 1;
} else {
  console.log(`Kiro foundation validation passed: ${steeringNames.length} steering files, ${specNames.length} complete specs, ${dino === null ? 'no dino.txt' : 'protected dino.txt'}, and scoped hooks.`);
}
