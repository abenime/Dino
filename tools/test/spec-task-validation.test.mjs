import assert from 'node:assert/strict';
import test from 'node:test';
import { validateTaskPlan } from '../lib/spec-task-validation.mjs';

function plan(firstTask) {
  return `# Implementation Plan\n\n## Tasks\n\n${firstTask}\n  - _Requirements: R1.1_\n\n- [ ] 2. Task two\n  - _Requirements: R2.1_\n\n- [ ] 3. Task three\n  - _Requirements: R3.1_\n\n- [ ] 4. Task four\n  - _Requirements: R4.1_\n\n- [ ] 5. Task five\n  - _Requirements: R5.1_\n\n- [ ] 6. Task six\n  - _Requirements: R6.1_\n\n- [ ] 7. Task seven\n  - _Requirements: R7.1_\n\n- [ ] 8. Task eight\n  - _Requirements: R8.1_\n`;
}

test('keeps all-unchecked plans valid', () => {
  assert.deepEqual(validateTaskPlan(plan('- [ ] 1. Task one'), 'tasks.md'), []);
});

test('allows a checked task only when it has a direct documented evidence marker', () => {
  const content = plan('- [x] 1. Task one\n  - _Evidence: `npm run check` passed; report retained in the linked CI run._');
  assert.deepEqual(validateTaskPlan(content, 'tasks.md'), []);
});

test('rejects checked tasks without evidence', () => {
  assert.match(validateTaskPlan(plan('- [x] 1. Task one'), 'tasks.md').join('\n'), /checked task 1 needs a direct _Evidence/);
});

test('does not let a nested task evidence marker complete its parent', () => {
  const content = plan('- [x] 1. Task one\n  - [x] 1.1 Nested work\n    - _Evidence: Unit report and immutable CI run identify the passing checks._');
  const errors = validateTaskPlan(content, 'tasks.md').join('\n');
  assert.match(errors, /checked task 1 needs a direct _Evidence/);
  assert.doesNotMatch(errors, /checked task 1\.1 needs/);
});

test('requires one direct requirements marker for each top-level task', () => {
  const content = plan('- [ ] 1. Task one').replace('  - _Requirements: R1.1_\n', '');
  assert.match(validateTaskPlan(content, 'tasks.md').join('\n'), /top-level task 1 needs exactly one direct _Requirements/);
});

test('rejects orphan and empty evidence markers', () => {
  const orphan = `${plan('- [ ] 1. Task one')}\n- _Evidence: This marker has no owning task block._\n`;
  assert.match(validateTaskPlan(orphan, 'tasks.md').join('\n'), /evidence marker is not a direct child/);

  const short = plan('- [x] 1. Task one\n  - _Evidence: pass_');
  assert.match(validateTaskPlan(short, 'tasks.md').join('\n'), /must identify a command, report, or immutable run/);
});
