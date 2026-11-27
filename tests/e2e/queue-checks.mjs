import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** Actual IndexedDB/browser suite. Mutations below seed only synthetic crash/failure fixtures. */
export async function verifyQueue({
  page: initialPage,
  base,
  expect,
  report,
  output,
  restart,
}) {
  let page = initialPage;
  async function raw(input) {
    return page.evaluate((message) => chrome.runtime.sendMessage(message), {
      schemaVersion: '1.0',
      ...input,
    });
  }
  async function send(input) {
    const response = await raw(input);
    expect(response.ok, response.errorCode ?? input.type).toBe(true);
    return response.snapshot;
  }
  const add = (key, approvalRequired = true) =>
    send({
      type: 'queue.add',
      prompt: '[phase2-e2e] synthetic text only',
      idempotencyKey: key,
      approvalRequired,
    });
  const action = (jobId, next) =>
    send({ type: 'queue.action', jobId, action: next });
  async function seed(jobId, patch) {
    await page.evaluate(
      ({ jobId, patch }) =>
        new Promise((resolve, reject) => {
          const opening = indexedDB.open('gateway.queue.v1', 1);
          opening.onerror = () => reject(opening.error);
          opening.onsuccess = () => {
            const db = opening.result;
            const tx = db.transaction('jobs', 'readwrite');
            const store = tx.objectStore('jobs');
            const lookup = store.get(jobId);
            lookup.onsuccess = () => {
              if (!lookup.result) {
                tx.abort();
                return;
              }
              store.put({
                ...lookup.result,
                ...patch,
                revision: lookup.result.revision + 1,
              });
            };
            tx.oncomplete = () => {
              db.close();
              resolve(null);
            };
            tx.onabort = tx.onerror = () => {
              db.close();
              reject(new Error('Synthetic seed transaction failed'));
            };
          };
        }),
      { jobId, patch },
    );
  }
  await page.goto(`${base}/dashboard.html`);
  const key = `duplicate-${randomUUID()}`;
  const duplicates = await page.evaluate(
    async (key) =>
      Promise.all(
        [0, 1].map(() =>
          chrome.runtime.sendMessage({
            schemaVersion: '1.0',
            type: 'queue.add',
            prompt: '[phase2-e2e] duplicate fixture',
            idempotencyKey: key,
            approvalRequired: true,
          }),
        ),
      ),
    key,
  );
  expect(duplicates.filter((result) => result.ok)).toHaveLength(1);
  expect(
    duplicates.filter((result) => !result.ok).map((result) => result.errorCode),
  ).toEqual(['DUPLICATE_JOB']);
  let snapshot = await send({ type: 'gateway.snapshot' });
  const duplicateId = snapshot.queue.jobs.find(
    (job) => job.job.idempotencyKey === key,
  ).job.jobId;
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === duplicateId).attempts,
  ).toBe(0);
  report.checks.push(
    'Actual IndexedDB concurrent duplicate admission: one accepted, one rejected',
  );

  await page.reload();
  const uiKey = `ui-${randomUUID()}`;
  await page
    .getByLabel('ข้อความตัวอย่าง', { exact: true })
    .fill('[phase2-e2e] UI approval test');
  await page.getByLabel('รหัสป้องกันงานซ้ำ', { exact: true }).fill(uiKey);
  await page.getByRole('button', { name: 'เพิ่มงานจำลอง', exact: true }).click();
  await expect
    .poll(async () =>
      (await send({ type: 'gateway.snapshot' })).queue.jobs.some(
        (job) => job.job.idempotencyKey === uiKey,
      ),
    )
    .toBe(true);
  snapshot = await send({ type: 'gateway.snapshot' });
  const uiId = snapshot.queue.jobs.find(
    (job) => job.job.idempotencyKey === uiKey,
  ).job.jobId;
  const tile = page.getByRole('article', { name: `งาน ${uiId}`, exact: true });
  await expect(tile).toContainText('awaiting_approval');
  await tile.getByRole('button', { name: 'อนุมัติงานจำลอง', exact: true }).click();
  await expect(tile).toContainText('completed');
  await expect(tile).toContainText('[MOCK');
  await action(duplicateId, 'cancel');
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === duplicateId),
  ).toMatchObject({ status: 'canceled', attempts: 0, outputText: null });
  report.checks.push(
    'Dashboard create/review/approve and local result; pending cancellation persists',
  );

  await send({ type: 'queue.pause', paused: true });
  const pausedKey = `paused-${randomUUID()}`;
  snapshot = await add(pausedKey, false);
  const pausedId = snapshot.queue.jobs.find(
    (job) => job.job.idempotencyKey === pausedKey,
  ).job.jobId;
  await action(pausedId, 'pause');
  await send({ type: 'queue.pause', paused: false });
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === pausedId).status,
  ).toBe('paused');
  await action(pausedId, 'resume');
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === pausedId).status,
  ).toBe('completed');
  report.checks.push(
    'Global pause and per-job pause/resume do not accidentally claim paused work',
  );

  await send({ type: 'queue.pause', paused: true });
  const retryKey = `retry-${randomUUID()}`;
  snapshot = await add(retryKey, false);
  const retryId = snapshot.queue.jobs.find(
    (job) => job.job.idempotencyKey === retryKey,
  ).job.jobId;
  await seed(retryId, {
    status: 'failed',
    attempts: 1,
    errorCode: 'TRANSIENT',
    retryable: true,
    nextAttemptAt: Date.now() + 3600000,
  });
  snapshot = await action(retryId, 'retry');
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === retryId).status,
  ).toBe('awaiting_approval');
  await send({ type: 'queue.pause', paused: false });
  snapshot = await action(retryId, 'approve');
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === retryId),
  ).toMatchObject({ status: 'completed', attempts: 2 });
  report.checks.push(
    'Seeded synthetic transient failure requires renewed approval for manual retry',
  );

  await send({ type: 'queue.pause', paused: true });
  const crashKey = `crash-${randomUUID()}`;
  snapshot = await add(crashKey, false);
  const crashId = snapshot.queue.jobs.find(
    (job) => job.job.idempotencyKey === crashKey,
  ).job.jobId;
  const pendingKey = `pending-${randomUUID()}`;
  await add(pendingKey);
  await seed(crashId, {
    status: 'awaiting_result',
    attempts: 1,
    runToken: randomUUID(),
  });
  await page.evaluate(() => chrome.alarms.clear('gateway.queue.v1'));
  await page.screenshot({
    path: join(output, 'queue-before-restart.png'),
    fullPage: true,
  });
  page = await restart();
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(snapshot.queue.paused).toBe(true);
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === crashId),
  ).toMatchObject({
    status: 'uncertain',
    attempts: 1,
    retryable: false,
    outputText: null,
  });
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === uiId).outputText,
  ).toContain('[MOCK');
  expect(
    await page.evaluate(() => chrome.alarms.get('gateway.queue.v1')),
  ).toBeTruthy();
  expect(
    await raw({ type: 'queue.action', jobId: crashId, action: 'retry' }),
  ).toMatchObject({ ok: false, errorCode: 'RETRY_NOT_ALLOWED' });
  expect(await raw({ type: 'queue.reconcile', jobId: crashId })).toMatchObject({
    ok: false,
    errorCode: 'INVALID_REQUEST',
  });
  report.checks.push(
    'Real browser/profile restart preserved jobs/results/pause, recovered seeded in-flight work to uncertain, recreated missing alarm without resending',
  );

  await page.reload();
  const recoveredTile = page.getByRole('article', {
    name: `งาน ${crashId}`,
    exact: true,
  });
  const reconcile = recoveredTile.getByRole('button', {
    name: 'ยืนยันตรวจสอบและขอเริ่มใหม่',
    exact: true,
  });
  await expect(reconcile).toBeDisabled();
  await recoveredTile.getByRole('checkbox').check();
  await reconcile.click();
  await expect(recoveredTile).toContainText('awaiting_approval');
  await send({ type: 'queue.pause', paused: false });
  await page.reload();
  await recoveredTile
    .getByRole('button', { name: 'อนุมัติงานจำลอง', exact: true })
    .click();
  await expect(recoveredTile).toContainText('completed');
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(
    snapshot.queue.jobs.find((job) => job.job.jobId === crashId).attempts,
  ).toBe(2);
  expect(JSON.stringify(snapshot.queue.events)).not.toContain('[phase2-e2e]');
  expect(
    snapshot.queue.events.every(
      (event) => !('prompt' in event) && !('outputText' in event),
    ),
  ).toBe(true);
  report.checks.push(
    'Uncertain reconciliation requires explicit confirmation plus approval; audit remains redacted',
  );

  expect(
    await raw({ type: 'queue.clear_finished', confirmDelete: false }),
  ).toMatchObject({ ok: false, errorCode: 'INVALID_REQUEST' });
  await page
    .getByRole('checkbox', {
      name: 'ยืนยันลบงานที่จบแล้วพร้อมข้อความ ผลลัพธ์ และเหตุการณ์',
      exact: true,
    })
    .check();
  await page
    .getByRole('button', { name: 'ล้างประวัติที่จบแล้ว', exact: true })
    .click();
  snapshot = await send({ type: 'gateway.snapshot' });
  expect(snapshot.queue.jobs.map((job) => job.job.idempotencyKey)).toEqual([
    pendingKey,
  ]);
  await add(key);
  await page.reload();
  await page.screenshot({
    path: join(output, 'queue-after-restart.png'),
    fullPage: true,
  });
  report.checks.push(
    'Confirmed history deletion preserved pending work and explicitly ended deleted-job deduplication window',
  );
}
