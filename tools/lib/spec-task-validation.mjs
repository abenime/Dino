const TASK_PATTERN = /^(\s*)- \[([ xX])\] (\d+(?:\.\d+)*)(?:\.)?\s+(.+)$/;
const EVIDENCE_PATTERN = /^(\s*)- _Evidence: (.+)_$/;
const REQUIREMENTS_PATTERN = /^(\s*)- _Requirements: ([^_]+)_$/;

function indentation(text) {
  return text.length;
}

function blockEnd(tasks, taskIndex, lineCount) {
  const task = tasks[taskIndex];
  for (let index = taskIndex + 1; index < tasks.length; index += 1) {
    if (tasks[index].indent <= task.indent) return tasks[index].line;
  }
  return lineCount;
}

export function parseTaskPlan(content) {
  const lines = content.split('\n');
  const tasks = [];
  const evidence = [];
  const requirements = [];

  lines.forEach((line, index) => {
    const taskMatch = TASK_PATTERN.exec(line);
    if (taskMatch) {
      tasks.push({
        line: index,
        lineNumber: index + 1,
        indent: indentation(taskMatch[1]),
        checked: taskMatch[2].toLowerCase() === 'x',
        id: taskMatch[3],
        title: taskMatch[4]
      });
    }

    const evidenceMatch = EVIDENCE_PATTERN.exec(line);
    if (evidenceMatch) evidence.push({ line: index, lineNumber: index + 1, indent: indentation(evidenceMatch[1]), text: evidenceMatch[2].trim() });

    const requirementsMatch = REQUIREMENTS_PATTERN.exec(line);
    if (requirementsMatch) requirements.push({ line: index, lineNumber: index + 1, indent: indentation(requirementsMatch[1]), text: requirementsMatch[2].trim() });
  });

  return { lines, tasks, evidence, requirements };
}

export function validateTaskPlan(content, path = 'tasks.md') {
  const errors = [];
  const parsed = parseTaskPlan(content);
  const topLevel = parsed.tasks.filter((task) => task.indent === 0);

  if (topLevel.length < 8) errors.push(`${path}: needs at least eight top-level tasks`);

  for (let index = 0; index < parsed.tasks.length; index += 1) {
    const task = parsed.tasks[index];
    const end = blockEnd(parsed.tasks, index, parsed.lines.length);
    const directEvidence = parsed.evidence.filter((marker) => marker.line > task.line && marker.line < end && marker.indent === task.indent + 2);

    if (task.checked && directEvidence.length === 0) {
      errors.push(`${path}:${task.lineNumber}: checked task ${task.id} needs a direct _Evidence: ..._ marker`);
    }
    if (directEvidence.length > 1) {
      errors.push(`${path}:${task.lineNumber}: task ${task.id} has more than one direct evidence marker`);
    }
    for (const marker of directEvidence) {
      if (marker.text.length < 12) errors.push(`${path}:${marker.lineNumber}: evidence marker must identify a command, report, or immutable run`);
    }
  }

  for (let index = 0; index < topLevel.length; index += 1) {
    const task = topLevel[index];
    const next = topLevel[index + 1];
    const end = next?.line ?? parsed.lines.length;
    const directRequirements = parsed.requirements.filter((marker) => marker.line > task.line && marker.line < end && marker.indent === 2);
    if (directRequirements.length !== 1) errors.push(`${path}:${task.lineNumber}: top-level task ${task.id} needs exactly one direct _Requirements: ..._ marker`);
  }

  for (const marker of parsed.evidence) {
    const owner = parsed.tasks.findLast((task, index) => {
      const end = blockEnd(parsed.tasks, index, parsed.lines.length);
      return marker.line > task.line && marker.line < end && marker.indent === task.indent + 2;
    });
    if (!owner) errors.push(`${path}:${marker.lineNumber}: evidence marker is not a direct child of a task`);
  }

  return errors;
}
