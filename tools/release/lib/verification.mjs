import { access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const SAFE_ENVIRONMENT_NAMES = new Set([
  'PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'COMSPEC', 'PATHEXT',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'LOCALAPPDATA', 'APPDATA',
  'RUSTUP_HOME', 'CARGO_HOME', 'JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT',
  'CI', 'GITHUB_ACTIONS', 'GITHUB_WORKSPACE', 'RUNNER_OS', 'RUNNER_ARCH'
]);

export function sanitizedVerificationEnvironment(source, root) {
  const environment = {};
  for (const [key, value] of Object.entries(source)) {
    if (SAFE_ENVIRONMENT_NAMES.has(key.toUpperCase()) && typeof value === 'string') environment[key] = value;
  }
  environment.npm_config_audit = 'false';
  environment.npm_config_fund = 'false';
  environment.npm_config_update_notifier = 'false';
  environment.npm_config_cache = resolve(root, '.npm');
  environment.GRADLE_USER_HOME = resolve(root, 'artifacts/release-tool-cache/gradle');
  environment.CARGO_TARGET_DIR = resolve(root, 'artifacts/release-tool-cache/cargo-target');
  return environment;
}

function npmExecutable(hostPlatform) {
  return hostPlatform === 'win32' ? 'npm.cmd' : 'npm';
}

export function buildVerificationPlan(scope, { hostPlatform = process.platform } = {}) {
  if (!['foundation', 'windows', 'android', 'all'].includes(scope)) throw new TypeError(`unsupported verification scope: ${scope}`);
  const npm = npmExecutable(hostPlatform);
  const plan = [
    { gateId: 'root-locked-restore', platform: 'root', category: 'dependencies', cwd: '.', command: [npm, 'ci', '--ignore-scripts'] },
    { gateId: 'root-validation', platform: 'root', category: 'foundation', cwd: '.', command: [npm, 'run', 'check'], dependsOn: ['root-locked-restore'] }
  ];

  if (scope === 'windows' || scope === 'all') {
    plan.push(
      { gateId: 'desktop-locked-restore', platform: 'windows', category: 'dependencies', cwd: 'apps/desktop', command: [npm, 'ci', '--ignore-scripts'], dependsOn: ['root-validation'] },
      { gateId: 'desktop-frontend-validation', platform: 'windows', category: 'frontend', cwd: 'apps/desktop', command: [npm, 'run', 'validate'], dependsOn: ['desktop-locked-restore'] },
      { gateId: 'desktop-rust-format', platform: 'windows', category: 'native', cwd: 'apps/desktop/src-tauri', command: ['cargo', 'fmt', '--check'], dependsOn: ['desktop-frontend-validation'] },
      { gateId: 'desktop-rust-tests', platform: 'windows', category: 'native', cwd: 'apps/desktop/src-tauri', command: ['cargo', 'test', '--locked'], dependsOn: ['desktop-rust-format'], requiredHost: 'win32', requiredFile: 'apps/desktop/src-tauri/Cargo.lock' },
      { gateId: 'desktop-rust-lint', platform: 'windows', category: 'lint', cwd: 'apps/desktop/src-tauri', command: ['cargo', 'clippy', '--locked', '--all-targets', '--all-features', '--', '-D', 'warnings'], dependsOn: ['desktop-rust-tests'], requiredHost: 'win32', requiredFile: 'apps/desktop/src-tauri/Cargo.lock' }
    );
  }

  if (scope === 'android' || scope === 'all') {
    const gradle = hostPlatform === 'win32' ? 'gradlew.bat' : './gradlew';
    plan.push(
      { gateId: 'android-unit-tests', platform: 'android', category: 'unit', cwd: 'apps/android', command: [gradle, '--no-daemon', 'testDebugUnitTest'], dependsOn: ['root-validation'] },
      { gateId: 'android-release-lint', platform: 'android', category: 'lint', cwd: 'apps/android', command: [gradle, '--no-daemon', 'lintRelease'], dependsOn: ['android-unit-tests'] },
      { gateId: 'android-unsigned-release-build', platform: 'android', category: 'build', cwd: 'apps/android', command: [gradle, '--no-daemon', 'assembleRelease'], dependsOn: ['android-release-lint'] }
    );
  }

  return plan;
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export function createGateRecord(gate, candidateId, { startedAt, finishedAt, durationMs, outcome, exitCode, limitation = null }) {
  return {
    schemaVersion: 1,
    kind: 'gate-result',
    gateId: gate.gateId,
    candidateId,
    platform: gate.platform,
    category: gate.category,
    command: gate.command,
    startedAt,
    finishedAt,
    durationMs,
    outcome,
    exitCode,
    waiver: null,
    limitation,
    evidence: []
  };
}

export async function runVerificationGate(root, gate, candidateId, { hostPlatform = process.platform, environment = process.env } = {}) {
  const started = new Date();
  if (gate.requiredHost && gate.requiredHost !== hostPlatform) {
    const finished = new Date();
    return createGateRecord(gate, candidateId, {
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      durationMs: finished.getTime() - started.getTime(),
      outcome: 'not-applicable',
      exitCode: null,
      limitation: `Gate requires ${gate.requiredHost}; current host is ${hostPlatform}.`
    });
  }
  if (gate.requiredFile && !(await fileExists(resolve(root, gate.requiredFile)))) {
    const finished = new Date();
    return createGateRecord(gate, candidateId, {
      startedAt: started.toISOString(),
      finishedAt: finished.toISOString(),
      durationMs: finished.getTime() - started.getTime(),
      outcome: 'fail',
      exitCode: 2,
      limitation: `Required locked input is missing: ${gate.requiredFile}.`
    });
  }

  const exitCode = await new Promise((resolveExit) => {
    const child = spawn(gate.command[0], gate.command.slice(1), {
      cwd: resolve(root, gate.cwd),
      env: sanitizedVerificationEnvironment(environment, root),
      shell: false,
      stdio: 'inherit',
      windowsHide: true
    });
    child.once('error', () => resolveExit(127));
    child.once('exit', (code, signal) => resolveExit(code ?? (signal ? 128 : 1)));
  });
  const finished = new Date();
  return createGateRecord(gate, candidateId, {
    startedAt: started.toISOString(),
    finishedAt: finished.toISOString(),
    durationMs: finished.getTime() - started.getTime(),
    outcome: exitCode === 0 ? 'pass' : 'fail',
    exitCode,
    limitation: exitCode === 127 ? 'The verification executable could not be started.' : null
  });
}

export function knownScopeLimitations(scope) {
  const limitations = [];
  if (scope === 'windows' || scope === 'all') {
    limitations.push('Windows device integration, packaged install, accessibility, certificate/mixed-content behavior, and release performance are not exercised by this entry point.');
  }
  if (scope === 'android' || scope === 'all') {
    limitations.push('Android instrumentation, physical-device WebView, private-process, lifecycle, accessibility, clean-install, and release performance gates are not exercised by this entry point.');
  }
  return limitations;
}
