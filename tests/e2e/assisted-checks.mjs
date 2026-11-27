import { join } from 'node:path';

/** Real extension UI + IndexedDB with generated local images. Never opens a provider. */
export async function verifyAssisted({
  context,
  page: initialPage,
  base,
  expect,
  report,
  output,
  restart,
}) {
  let page = initialPage;
  const external = [];
  context.on('request', (request) => {
    if (/^https?:/.test(request.url())) external.push(request.url());
  });
  const panel = () =>
    page.getByRole('region', { name: 'Assisted ChatGPT workspace' });
  const session = () => panel().getByTestId('assisted-session');
  async function createText(prompt) {
    await panel().getByTestId('assisted-operation').selectOption('text');
    await panel().getByTestId('assisted-prompt').fill(prompt);
    await panel()
      .getByRole('button', { name: 'จัดเตรียมงาน Assisted', exact: true })
      .click();
    await expect(session()).toContainText(prompt);
    await expect(session()).toContainText('awaiting_approval');
  }
  async function approve() {
    await expect(
      session().getByRole('button', { name: 'อนุมัติการจัดเตรียมงาน', exact: true }),
    ).toBeDisabled();
    await session()
      .getByRole('checkbox', { name: 'ฉันตรวจ prompt และภาพแล้ว', exact: false })
      .check();
    await session()
      .getByRole('button', { name: 'อนุมัติการจัดเตรียมงาน', exact: true })
      .click();
    await expect(session()).toContainText('ready');
    await session()
      .getByRole('button', { name: 'เริ่มขั้นตอนส่งด้วยตนเอง', exact: true })
      .click();
    await expect(session()).toContainText('uncertain');
    await expect(
      session().getByRole('link', { name: 'เปิด ChatGPT เพื่อส่งเอง' }),
    ).toHaveAttribute('href', 'https://chatgpt.com/');
  }
  const readRecords = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const opening = indexedDB.open('gateway.assisted.v1', 1);
          opening.onerror = () =>
            reject(new Error('Assisted database unavailable'));
          opening.onsuccess = () => {
            const db = opening.result;
            const tx = db.transaction('sessions', 'readonly');
            const request = tx.objectStore('sessions').getAll();
            request.onsuccess = async () => {
              try {
                resolve(
                  await Promise.all(
                    request.result.map(async (stored) => ({
                      record: stored.record,
                      files: await Promise.all(
                        stored.files.map(async (file) => ({
                          fileId: file.fileId,
                          size: file.bytes.size,
                          checksum: [
                            ...new Uint8Array(
                              await crypto.subtle.digest(
                                'SHA-256',
                                await file.bytes.arrayBuffer(),
                              ),
                            ),
                          ]
                            .map((byte) => byte.toString(16).padStart(2, '0'))
                            .join(''),
                        })),
                      ),
                    })),
                  ),
                );
              } catch {
                reject(new Error('Cannot checksum synthetic image bytes'));
              }
            };
            request.onerror = () =>
              reject(new Error('Cannot inspect synthetic records'));
            tx.oncomplete = () => db.close();
          };
        }),
    );
  await page.goto(`${base}/dashboard.html`);
  await expect(panel()).toBeVisible();
  await createText('Synthetic assisted text job');
  await approve();
  await session()
    .getByRole('checkbox', { name: 'ฉันกดส่งงานนี้ใน ChatGPT แล้ว', exact: true })
    .check();
  await session()
    .getByRole('button', { name: 'ยืนยันส่งแล้วและรอผลลัพธ์', exact: true })
    .click();
  await expect(session()).toContainText('awaiting_result');
  await session()
    .getByTestId('assisted-result-text')
    .fill('Synthetic result <script>never executed</script>');
  await expect(
    session().getByRole('button', { name: 'ยืนยันนำเข้าผลลัพธ์', exact: true }),
  ).toBeDisabled();
  await session().getByTestId('assisted-confirm-import').check();
  await session()
    .getByRole('button', { name: 'ยืนยันนำเข้าผลลัพธ์', exact: true })
    .click();
  await expect(session()).toContainText('completed');
  await expect(
    session().getByText('Synthetic result <script>never executed</script>', {
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await expect(session()).toContainText('completed');
  report.checks.push(
    'Assisted text: review/approval, persisted handoff, explicit simulated sent confirmation, manual result import and reload persistence; no provider request',
  );

  // Exact local image fixture from a canvas, not a photograph/provider result.
  async function fixture(color) {
    const base64 = await page.evaluate((fill) => {
      const canvas = document.createElement('canvas');
      canvas.width = 2;
      canvas.height = 2;
      const drawing = canvas.getContext('2d');
      drawing.fillStyle = fill;
      drawing.fillRect(0, 0, 2, 2);
      return canvas.toDataURL('image/png').split(',')[1];
    }, color);
    return Buffer.from(base64, 'base64');
  }
  const input = await fixture('#336699'),
    result = await fixture('#996633');
  await panel().getByTestId('assisted-operation').selectOption('image_edit');
  await panel()
    .getByTestId('assisted-prompt')
    .fill('Synthetic assisted image job');
  await panel().getByTestId('assisted-input-images').setInputFiles({
    name: 'synthetic-original.png',
    mimeType: 'image/png',
    buffer: input,
  });
  await panel()
    .getByRole('button', { name: 'จัดเตรียมงาน Assisted', exact: true })
    .click();
  await expect(session()).toContainText('Synthetic assisted image job');
  await expect(
    session().getByRole('img', { name: 'synthetic-original.png' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      session()
        .getByRole('img', { name: 'synthetic-original.png' })
        .evaluate((image) => image.complete && image.naturalWidth === 2),
    )
    .toBe(true);
  await approve();
  const before = (await readRecords()).find(
    ({ record }) => record.operation === 'image_edit',
  );
  page = await restart();
  page.context().on('request', (request) => {
    if (/^https?:/.test(request.url())) external.push(request.url());
  });
  await expect(panel()).toBeVisible();
  await expect(session()).toContainText('uncertain');
  await expect(session()).toContainText('Synthetic assisted image job');
  const afterRestart = (await readRecords()).find(
    ({ record }) => record.sessionId === before.record.sessionId,
  );
  expect(afterRestart.record.inputs).toEqual(before.record.inputs);
  expect(afterRestart.files).toEqual(before.files);
  expect(afterRestart.record.revision).toBe(before.record.revision);
  await session().getByTestId('assisted-result-image').setInputFiles({
    name: 'synthetic-result.png',
    mimeType: 'image/png',
    buffer: result,
  });
  await session().getByTestId('assisted-confirm-import').check();
  await session()
    .getByRole('button', { name: 'ยืนยันนำเข้าผลลัพธ์', exact: true })
    .click();
  await expect(session()).toContainText('completed');
  const completed = (await readRecords()).find(
    ({ record }) => record.sessionId === before.record.sessionId,
  );
  expect(completed.record.inputs).toEqual(before.record.inputs);
  expect(completed.record.outputImage.checksum).not.toBe(
    before.record.inputs[0].checksum,
  );
  expect(completed.files).toHaveLength(2);
  expect(
    completed.files.find(
      (file) => file.fileId === before.record.inputs[0].fileId,
    ).checksum,
  ).toBe(before.record.inputs[0].checksum);
  expect(
    completed.files.find(
      (file) => file.fileId === completed.record.outputImage.fileId,
    ).checksum,
  ).toBe(completed.record.outputImage.checksum);
  report.checks.push(
    'Assisted images: actual decode/SHA-256, local blob preview, real browser restart retains uncertainty without resend, output import preserves original metadata and separate bytes',
  );

  await createText('Synthetic stale import job');
  await approve();
  const stale = await page.context().newPage();
  await stale.goto(`${base}/dashboard.html`);
  const stalePanel = stale.getByRole('region', {
    name: 'Assisted ChatGPT workspace',
  });
  const staleSession = stalePanel.getByTestId('assisted-session');
  await expect(staleSession).toContainText('Synthetic stale import job');
  await staleSession
    .getByTestId('assisted-result-text')
    .fill('Must never resurrect a canceled job');
  await staleSession.getByTestId('assisted-confirm-import').check();
  await session()
    .getByRole('button', { name: 'ยกเลิกงาน Assisted ในเครื่อง', exact: true })
    .click();
  await expect(session()).toContainText('canceled');
  await staleSession
    .getByRole('button', { name: 'ยืนยันนำเข้าผลลัพธ์', exact: true })
    .click();
  await expect(stalePanel.getByRole('alert')).toContainText(
    'งานถูกเปลี่ยนจากอีกหน้าต่าง',
  );
  await expect(staleSession).toContainText('canceled');
  await stale.close();
  report.checks.push(
    'Assisted stale-tab import rejected after cancellation; canceled job cannot be resurrected',
  );

  await createText('Synthetic stop reporting job');
  await approve();
  await session()
    .getByRole('button', { name: 'ต้องเข้าสู่ระบบ', exact: true })
    .click();
  await expect(session()).toContainText('LOGIN_REQUIRED');
  await expect(session()).toContainText('blocked');
  await expect(
    session().getByRole('link', { name: 'เปิด ChatGPT เพื่อส่งเอง' }),
  ).toHaveCount(0);
  await expect(
    session().getByRole('button', { name: 'กลับไปตรวจและอนุมัติใหม่', exact: true }),
  ).toBeDisabled();
  await session()
    .getByRole('checkbox', { name: 'ฉันตรวจแล้วว่ายังไม่ได้ส่งงานนี้', exact: false })
    .check();
  await session()
    .getByRole('button', { name: 'กลับไปตรวจและอนุมัติใหม่', exact: true })
    .click();
  await expect(session()).toContainText('awaiting_approval');
  await session()
    .getByRole('checkbox', { name: 'ยืนยันลบงานนี้พร้อม prompt', exact: false })
    .check();
  await session()
    .getByRole('button', { name: 'ลบงาน Assisted นี้', exact: true })
    .click();
  expect(
    (await readRecords()).some(
      ({ record }) => record.prompt === 'Synthetic stop reporting job',
    ),
  ).toBe(false);
  report.checks.push(
    'User-reported login stop prevents handoff/import; reconciliation requires explicit confirmation and renewed approval; confirmed deletion removes record/files',
  );
  await createText('Synthetic already-sent recovery job');
  await approve();
  await session()
    .getByRole('checkbox', { name: 'ฉันกดส่งงานนี้ใน ChatGPT แล้ว', exact: true })
    .check();
  await session()
    .getByRole('button', { name: 'ยืนยันส่งแล้วและรอผลลัพธ์', exact: true })
    .click();
  await expect(session()).toContainText('awaiting_result');
  await session()
    .getByRole('button', { name: 'ถึงขีดจำกัด', exact: true })
    .click();
  await expect(session()).toContainText('blocked');
  await expect(
    session().getByRole('button', {
      name: 'ยืนยันส่งแล้วและกลับไปรอผลเดิม',
      exact: true,
    }),
  ).toBeDisabled();
  await session()
    .getByRole('checkbox', {
      name: 'ฉันตรวจแล้วว่างานนี้ส่งไปแล้ว และจะนำเข้าผลลัพธ์ของงานเดิม',
      exact: true,
    })
    .check();
  await session()
    .getByRole('button', { name: 'ยืนยันส่งแล้วและกลับไปรอผลเดิม', exact: true })
    .click();
  await expect(session()).toContainText('awaiting_result');
  await expect(
    session().getByRole('link', { name: 'เปิด ChatGPT เพื่อส่งเอง' }),
  ).toHaveCount(0);
  await session()
    .getByTestId('assisted-result-text')
    .fill('Synthetic existing result after quota reconciliation');
  await session().getByTestId('assisted-confirm-import').check();
  await session()
    .getByRole('button', { name: 'ยืนยันนำเข้าผลลัพธ์', exact: true })
    .click();
  await expect(session()).toContainText('completed');
  const reconciled = (await readRecords()).find(
    ({ record }) => record.prompt === 'Synthetic already-sent recovery job',
  );
  expect(
    reconciled.record.audit.filter((event) => event.action === 'handoff'),
  ).toHaveLength(1);
  report.checks.push(
    'Explicit already-sent reconciliation after a quota stop permits original-result import without a new handoff or provider navigation',
  );
  expect(external).toEqual([]);
  await page.screenshot({
    path: join(output, 'assisted-workspace.png'),
    fullPage: true,
  });
}
