import { mkdtemp, mkdir, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { auditBuild } from '../../scripts/check-build.mjs';

const extension = resolve('apps/extension/dist');
const output = resolve('test-results');
await mkdir(output, { recursive: true });
const executablePath = process.env.GATEWAY_CHROME_PATH;
const includeQueue = process.argv.includes('--queue');
const includeAssisted = process.argv.includes('--assisted');
const reportFile = includeAssisted
  ? 'assisted-smoke.json'
  : includeQueue
    ? 'queue-smoke.json'
    : 'chrome-smoke.json';
const report = {
  phase: includeAssisted ? 3 : includeQueue ? 2 : 1,
  timestamp: new Date().toISOString(),
  browser: executablePath ?? 'playwright-bundled-chromium',
  mode: 'actual isolated browser, unpacked extension; not human manual Chrome verification',
  checks: [],
  status: 'BLOCKED',
  stage: 'dependencies',
};
let context;
let profile;
async function removeTemporaryProfile(path) {
  const local = relative(resolve(tmpdir()), resolve(path));
  if (!local || local.startsWith('..') || isAbsolute(local))
    throw new Error('Unsafe temporary profile path; cleanup skipped');
  await rm(path, { recursive: true, force: true });
}
try {
  // Dynamic import ensures a missing dependency still produces an actionable JSON report.
  const { chromium, expect } = await import('@playwright/test');
  report.stage = 'build';
  report.package = auditBuild(extension);
  report.stage = 'browser';
  if (executablePath && !isAbsolute(executablePath))
    throw new Error(
      'GATEWAY_CHROME_PATH must be an absolute path to a test browser.',
    );
  await access(executablePath ?? chromium.executablePath());
  profile = await mkdtemp(join(tmpdir(), 'gateway-phase1-'));
  report.stage = 'launch';
  const launch = () =>
    chromium.launchPersistentContext(profile, {
      ...(executablePath ? { executablePath } : { channel: 'chromium' }),
      headless: true,
      viewport: { width: 1280, height: 900 },
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    });
  context = await launch();
  report.stage = 'checks';
  report.status = 'FAILED';
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker', { timeout: 15000 }));
  const id = new URL(worker.url()).host;
  report.extensionId = id;
  report.checks.push(
    'Unpacked MV3 worker started in the actual isolated browser',
  );
  const errors = [];
  context.on('weberror', (error) => errors.push(error.error().message));
  const page = await context.newPage();
  const base = `chrome-extension://${id}`;
  await page.goto(`${base}/popup.html`);
  await expect(page.getByRole('link', { name: 'เปิด Dashboard' })).toBeVisible();
  const snapshot = await page.evaluate(() =>
    chrome.runtime.sendMessage({
      schemaVersion: '1.0',
      type: 'gateway.snapshot',
    }),
  );
  expect(
    snapshot.ok,
    snapshot.errorCode ?? 'Snapshot must load from background',
  ).toBe(true);
  expect(
    snapshot.snapshot.capabilities.providers
      .filter((provider) => provider.enabled)
      .map((provider) => provider.provider),
  ).toEqual(['mock']);
  await expect(page.getByText('1 enabled', { exact: true })).toBeVisible();
  await page.screenshot({ path: join(output, 'popup.png') });
  report.checks.push('Popup loaded; only local mock capability enabled');
  await page.goto(`${base}/dashboard.html`);
  await expect(
    page.getByRole('heading', { name: 'พื้นที่ทำงานของคุณ' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'เพิ่มงานจำลอง' }),
  ).toBeDisabled();
  await page.screenshot({
    path: join(output, 'dashboard.png'),
    fullPage: true,
  });
  report.checks.push('Dashboard loaded; empty prompt cannot be submitted');
  await page.goto(`${base}/options.html`);
  const compact = page.getByRole('checkbox', { name: 'มุมมองกระชับ' });
  await expect(compact).toBeEnabled();
  await compact.check();
  await page.getByRole('button', { name: 'บันทึกการตั้งค่า' }).click();
  await expect(page.getByRole('status')).toHaveText('บันทึกการตั้งค่าแล้ว');
  await page.reload();
  await expect(compact).toBeChecked();
  await page.getByRole('button', { name: 'คืนค่าการตั้งค่า' }).click();
  await expect(page.getByRole('status')).toHaveText('คืนค่าการตั้งค่าแล้ว');
  await expect(compact).not.toBeChecked();
  await page.screenshot({ path: join(output, 'settings.png'), fullPage: true });
  report.checks.push('Settings persisted across page reload and reset');
  const rejection = await page.evaluate(() =>
    chrome.runtime.sendMessage({
      schemaVersion: '1.0',
      type: 'execute',
      code: 'blocked',
    }),
  );
  expect(rejection).toEqual({ ok: false, errorCode: 'INVALID_REQUEST' });
  expect(errors).toEqual([]);
  report.checks.push('Invalid runtime action rejected; no page errors');
  if (includeQueue) {
    const { verifyQueue } = await import('./queue-checks.mjs');
    await verifyQueue({
      context,
      page,
      base,
      expect,
      report,
      output,
      restart: async () => {
        await context.close();
        context = await launch();
        context.on('weberror', (error) => errors.push(error.error().message));
        const restartedWorker =
          context.serviceWorkers()[0] ??
          (await context.waitForEvent('serviceworker', { timeout: 15000 }));
        expect(new URL(restartedWorker.url()).host).toBe(id);
        const restartedPage = await context.newPage();
        await restartedPage.goto(`${base}/dashboard.html`);
        return restartedPage;
      },
    });
    expect(errors).toEqual([]);
  }
  if (includeAssisted) {
    const { verifyAssisted } = await import('./assisted-checks.mjs');
    const assistedPage = await context.newPage();
    await verifyAssisted({
      context,
      page: assistedPage,
      base,
      expect,
      report,
      output,
      restart: async () => {
        await context.close();
        context = await launch();
        context.on('weberror', (error) => errors.push(error.error().message));
        const restartedWorker =
          context.serviceWorkers()[0] ??
          (await context.waitForEvent('serviceworker', { timeout: 15000 }));
        expect(new URL(restartedWorker.url()).host).toBe(id);
        const restartedPage = await context.newPage();
        await restartedPage.goto(`${base}/dashboard.html`);
        return restartedPage;
      },
    });
    expect(errors).toEqual([]);
  }
  report.status = 'PASSED';
} catch (error) {
  const codes = {
    dependencies: 'DEPENDENCY_UNAVAILABLE',
    build: 'BUILD_UNAVAILABLE',
    browser: 'BROWSER_UNAVAILABLE',
    launch: 'BROWSER_LAUNCH_FAILED',
    checks: 'BROWSER_CHECK_FAILED',
  };
  report.errorCode = codes[report.stage];
  const hints = {
    dependencies: 'Run npm ci after a complete dependency installation.',
    build: 'Run npm run build successfully before testing the extension.',
    browser:
      'Install the Playwright Chromium test browser using npx playwright install chromium, or set an absolute path to Chrome for Testing.',
    launch:
      'Use Playwright bundled Chromium or Chrome for Testing. Branded Chrome side-loading flags are no longer supported.',
    checks:
      'Inspect the failing check and isolated-browser screenshots; this is not a passing installation.',
  };
  report.hint = hints[report.stage];
  report.error =
    error instanceof Error
      ? error.message.slice(0, 1500)
      : 'Unknown smoke failure';
  process.exitCode = 1;
} finally {
  try {
    if (context) await context.close();
    if (profile) await removeTemporaryProfile(profile);
  } catch {
    report.status = 'FAILED';
    report.cleanupError =
      'Browser/profile cleanup failed; no successful verification claimed.';
    process.exitCode = 1;
  }
  await writeFile(join(output, reportFile), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
