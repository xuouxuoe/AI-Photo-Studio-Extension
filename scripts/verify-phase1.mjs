import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const phase = process.argv.includes('--phase3')
  ? 3
  : process.argv.includes('--phase2')
    ? 2
    : 1;
const report = {
  schemaVersion: '1.0',
  phase,
  timestamp: new Date().toISOString(),
  node: process.version,
  checks: [],
  automatedStatus: 'BLOCKED',
  phaseGate: 'BLOCKED',
  manualChromeInstallation: 'NOT_VERIFIED_BY_THIS_COMMAND',
};
const npmCli = process.env.npm_execpath;
function command(name, args, showOutput = true) {
  if (!npmCli || !existsSync(npmCli)) {
    const result = {
      name,
      status: 'BLOCKED',
      reason: 'Run this checker using npm run verify:phase1.',
    };
    report.checks.push(result);
    return result;
  }
  console.log(`\nChecking ${name}...`);
  const result = spawnSync(process.execPath, [npmCli, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (showOutput) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }
  const check = {
    name,
    command: `npm ${args.join(' ')}`,
    status: result.status === 0 && !result.error ? 'PASSED' : 'FAILED',
    exitCode: result.status,
  };
  if (result.error) check.reason = result.error.code ?? 'PROCESS_ERROR';
  report.checks.push(check);
  return check;
}

const locked = existsSync(resolve(root, 'package-lock.json'));
report.checks.push({
  name: 'lockfile',
  status: locked ? 'PASSED' : 'BLOCKED',
  reason: locked
    ? 'Lockfile exists; clean npm ci evidence is still required.'
    : 'Run npm install with authorized registry access to generate the real lockfile.',
});
const missing = [];
for (const workspace of [
  '',
  'apps/extension',
  'packages/contracts',
  'packages/gateway-sdk',
]) {
  const manifest = JSON.parse(
    readFileSync(resolve(root, workspace, 'package.json'), 'utf8'),
  );
  for (const dependency of Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  })) {
    if (
      !existsSync(
        resolve(root, workspace, 'node_modules', dependency, 'package.json'),
      ) &&
      !existsSync(resolve(root, 'node_modules', dependency, 'package.json'))
    )
      missing.push(dependency);
  }
}
report.checks.push({
  name: 'installed-dependencies',
  status: missing.length ? 'BLOCKED' : 'PASSED',
  missing: [...new Set(missing)].sort(),
});
command('dependency-tree', ['ls', '--depth=0', '--json'], false);
command('phase0-documents', ['run', 'check:phase0']);
const build = command('production-build', ['run', 'build']);
command('lint', ['run', 'lint']);
command('unit-and-mock-tests', ['test']);
command('format', ['run', 'format:check']);
if (build.status === 'PASSED')
  command('installed-chromium-smoke', [
    'run',
    phase === 3 ? 'test:phase3' : phase === 2 ? 'test:phase2' : 'test:chrome',
  ]);
else
  report.checks.push({
    name: 'installed-chromium-smoke',
    status: 'BLOCKED',
    reason:
      'Production build must pass before a browser is launched; stale dist is never accepted.',
  });

const passed = report.checks.every((check) => check.status === 'PASSED');
report.automatedStatus = passed ? 'PASSED' : 'BLOCKED';
report.phaseGate = passed ? 'REVIEW_REQUIRED' : 'BLOCKED';
mkdirSync(resolve(root, 'test-results'), { recursive: true });
writeFileSync(
  resolve(root, `test-results/phase${phase}-verification.json`),
  JSON.stringify(report, null, 2),
);
console.log(
  `\nAutomated checks: ${report.automatedStatus}. Phase ${phase} gate: ${report.phaseGate}.`,
);
console.log(
  `Report: test-results/phase${phase}-verification.json. Manual Chrome and actual browser storage/restart evidence require separate review.`,
);
if (!passed) process.exitCode = 1;
