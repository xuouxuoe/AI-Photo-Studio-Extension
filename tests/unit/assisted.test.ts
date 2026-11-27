import { describe, expect, it } from 'vitest';
import { AssistedService } from '../../apps/extension/src/assisted/service';
import { inspectImageHeader } from '../../apps/extension/src/assisted/image-header';
import {
  AssistedRecordSchema,
  ASSISTED_LIMITS,
  validateStored,
  type AssistedRepository,
  type StoredAssisted,
} from '../../apps/extension/src/assisted/model';

/** Serialized copy-on-commit simulation, not native IndexedDB evidence. */
class MemoryAssisted implements AssistedRepository {
  sessions: StoredAssisted[] = [];
  private tail: Promise<unknown> = Promise.resolve();
  mutate<T>(change: (sessions: StoredAssisted[]) => T): Promise<T> {
    const result = this.tail.then(() => {
      const draft = structuredClone(this.sessions);
      const value = change(draft);
      draft.forEach(validateStored);
      this.sessions = structuredClone(draft);
      return value;
    });
    this.tail = result.catch(() => {});
    return result;
  }
}
function setup() {
  let count = 0;
  let time = Date.parse('2026-11-27T00:00:00Z');
  const repository = new MemoryAssisted();
  const uuid = () =>
    `10000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;
  const dimensions = async () => ({ width: 1, height: 1 });
  const service = new AssistedService(repository, () => time, uuid, dimensions);
  return {
    repository,
    service,
    dimensions,
    uuid,
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}
// Deliberately header-only synthetic bytes; the decoder is stubbed in unit tests.
const png = (last = 0) => ({
  name: 'synthetic.png',
  bytes: new Blob(
    [
      new Uint8Array([
        137,
        80,
        78,
        71,
        13,
        10,
        26,
        10,
        0,
        0,
        0,
        13,
        73,
        72,
        68,
        82,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        1,
        last,
      ]),
    ],
    {
      type: 'image/png',
    },
  ),
});
const create = async (service: AssistedService) => {
  const id = await service.create(
    {
      operation: 'text',
      prompt: 'Synthetic prompt <script>untrusted</script>',
    },
    [],
  );
  return {
    id,
    record: (await service.list()).find((record) => record.sessionId === id)!,
  };
};
async function handoff(service: AssistedService) {
  const { id } = await create(service);
  await service.act(id, 0, 'approve', true);
  await service.act(id, 1, 'handoff', true);
  return id;
}

describe('assisted local workspace: simulated repository and image decoder only', () => {
  it.each(['LOGIN_REQUIRED', 'QUOTA_EXCEEDED', 'POLICY_BLOCK'] as const)(
    'reconciles an already-sent job after %s without authorizing a second handoff',
    async (code) => {
      const { service } = setup();
      const id = await handoff(service);
      await service.act(id, 2, 'confirm_sent', true);
      await service.stop(id, 3, code);
      await expect(service.act(id, 4, 'confirm_sent', false)).rejects.toThrow(
        'CONFIRMATION_REQUIRED',
      );
      await expect(
        service.importResult(
          id,
          4,
          { text: 'not before reconciliation' },
          true,
        ),
      ).rejects.toThrow('INVALID_STATE');
      await service.act(id, 4, 'confirm_sent', true);
      const [record] = await service.list();
      expect(record!.status).toBe('awaiting_result');
      expect(record!.stopCode).toBe(null);
      expect(
        record!.audit.filter((event) => event.action === 'handoff'),
      ).toHaveLength(1);
      await expect(service.act(id, 5, 'handoff', true)).rejects.toThrow(
        'INVALID_STATE',
      );
      await expect(service.act(id, 4, 'confirm_sent', true)).rejects.toThrow(
        'STALE',
      );
      await service.importResult(
        id,
        5,
        { text: 'authorized result of the original job' },
        true,
      );
      expect((await service.list())[0]!.status).toBe('completed');
    },
  );
  it('preflights JPEG/PNG/WebP dimensions and rejects truncated or oversized headers before native decode', async () => {
    expect(
      inspectImageHeader(
        new Uint8Array(await png().bytes.arrayBuffer()),
        'image/png',
      ),
    ).toEqual({ width: 1, height: 1 });
    const jpeg = new Uint8Array([255, 216, 255, 192, 0, 8, 8, 0, 2, 0, 3, 1]);
    expect(inspectImageHeader(jpeg, 'image/jpeg')).toEqual({
      width: 3,
      height: 2,
    });
    for (const type of ['VP8X', 'VP8L', 'VP8 ']) {
      const bytes = new Uint8Array(30);
      bytes.set(
        [...type].map((letter) => letter.charCodeAt(0)),
        12,
      );
      if (type === 'VP8L') bytes[20] = 47;
      if (type === 'VP8 ') {
        bytes.set([157, 1, 42], 23);
        bytes[26] = 1;
        bytes[28] = 1;
      }
      expect(inspectImageHeader(bytes, 'image/webp')).toEqual({
        width: 1,
        height: 1,
      });
    }
    for (const mime of ['image/png', 'image/jpeg', 'image/webp'])
      expect(() => inspectImageHeader(new Uint8Array(1), mime)).toThrow(
        'INVALID_IMAGE',
      );
    const oversized = new Uint8Array(await png().bytes.arrayBuffer());
    new DataView(oversized.buffer).setUint32(16, 100000);
    expect(() => inspectImageHeader(oversized, 'image/png')).toThrow(
      'INVALID_IMAGE',
    );
  });
  it('requires explicit approval, persists uncertainty before handoff and imports text by explicit confirmation', async () => {
    const { service } = setup();
    const { id } = await create(service);
    await expect(service.act(id, 0, 'approve', false)).rejects.toThrow(
      'CONFIRMATION_REQUIRED',
    );
    await expect(service.act(id, 0, 'handoff', true)).rejects.toThrow(
      'INVALID_STATE',
    );
    await service.act(id, 0, 'approve', true);
    expect((await service.list())[0]!.status).toBe('ready');
    await service.act(id, 1, 'handoff', true);
    expect((await service.list())[0]!.status).toBe('uncertain');
    await expect(
      service.importResult(id, 2, { text: 'result' }, false),
    ).rejects.toThrow('CONFIRMATION_REQUIRED');
    await service.act(id, 2, 'confirm_sent', true);
    await service.importResult(
      id,
      3,
      { text: '<img src=x onerror=alert(1)>ordinary user output' },
      true,
    );
    const [completed] = await service.list();
    expect(completed!.status).toBe('completed');
    expect(completed!.outputText).toContain('<img');
    expect(JSON.stringify(completed!.audit)).not.toMatch(
      /untrusted|ordinary user output/,
    );
  });
  it('preserves original image bytes/checksum independently from manually imported output', async () => {
    const { service } = setup();
    const original = png(1),
      output = png(2);
    const id = await service.create(
      { operation: 'image_edit', prompt: 'Synthetic image only' },
      [original],
    );
    const before = (await service.list())[0]!;
    await service.act(id, 0, 'approve', true);
    await service.act(id, 1, 'handoff', true);
    await service.importResult(id, 2, { image: output }, true);
    const after = (await service.list())[0]!;
    expect(after.inputs).toEqual(before.inputs);
    expect(after.outputImage!.checksum).not.toBe(before.inputs[0]!.checksum);
    expect(
      await (await service.file(id, before.inputs[0]!.fileId)).arrayBuffer(),
    ).toEqual(await original.bytes.arrayBuffer());
    expect(
      await (await service.file(id, after.outputImage!.fileId)).arrayBuffer(),
    ).toEqual(await output.bytes.arrayBuffer());
  });
  it('allows only one approved real-provider workspace, including across simulated clients', async () => {
    const config = setup();
    const first = await create(config.service),
      second = await create(config.service);
    const other = new AssistedService(
      config.repository,
      config.now,
      config.uuid,
      config.dimensions,
    );
    const results = await Promise.allSettled([
      config.service.act(first.id, 0, 'approve', true),
      other.act(second.id, 0, 'approve', true),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const approved = (await other.list()).find(
      (record) => record.status === 'ready',
    )!;
    await other.act(approved.sessionId, approved.revision, 'cancel', true);
    const remaining = (await other.list()).find(
      (record) => record.status === 'awaiting_approval',
    )!;
    await other.act(remaining.sessionId, remaining.revision, 'approve', true);
  });
  it('keeps uncertain state after a new service instance and never auto-retries', async () => {
    const config = setup();
    const id = await handoff(config.service);
    const restarted = new AssistedService(
      config.repository,
      config.now,
      config.uuid,
      config.dimensions,
    );
    expect((await restarted.list())[0]!.status).toBe('uncertain');
    await expect(restarted.act(id, 2, 'handoff', true)).rejects.toThrow(
      'INVALID_STATE',
    );
    await restarted.act(id, 2, 'reconcile_not_sent', true);
    expect((await restarted.list())[0]!.approvedAt).toBe(null);
    await expect(restarted.act(id, 3, 'handoff', true)).rejects.toThrow(
      'INVALID_STATE',
    );
  });
  it.each(['LOGIN_REQUIRED', 'QUOTA_EXCEEDED', 'POLICY_BLOCK'] as const)(
    'stops on user-reported %s; requires reconciliation and renewed approval',
    async (code) => {
      const { service } = setup();
      const id = await handoff(service);
      await service.stop(id, 2, code);
      const [blocked] = await service.list();
      expect(blocked!.status).toBe('blocked');
      expect(blocked!.stopCode).toBe(code);
      await expect(
        service.importResult(
          id,
          3,
          { text: 'should not import on a blocked job' },
          true,
        ),
      ).rejects.toThrow('INVALID_STATE');
      await service.act(id, 3, 'reconcile_not_sent', true);
      await service.act(id, 4, 'approve', true);
      expect((await service.list())[0]!.stopCode).toBe(null);
    },
  );
  it('rejects stale writes and cannot resurrect canceled/deleted jobs via delayed imports', async () => {
    const { service } = setup();
    const id = await handoff(service);
    await service.act(id, 2, 'cancel', true);
    await expect(
      service.importResult(id, 2, { text: 'late' }, true),
    ).rejects.toThrow('STALE');
    await expect(
      service.importResult(id, 3, { text: 'late' }, true),
    ).rejects.toThrow('INVALID_STATE');
    await expect(service.delete(id, 3, false)).rejects.toThrow(
      'CONFIRMATION_REQUIRED',
    );
    await service.delete(id, 3, true);
    await expect(
      service.importResult(id, 3, { text: 'late' }, true),
    ).rejects.toThrow('NOT_FOUND');
  });
  it('rejects malformed jobs, missing image, unknown fields and oversized prompt', async () => {
    const { service } = setup();
    for (const input of [
      { operation: 'execute_javascript', prompt: 'x' },
      { operation: 'text', prompt: 'x', token: 'secret' },
      { operation: 'text', prompt: ' ' },
      { operation: 'text', prompt: 'x'.repeat(16001) },
      { operation: 'image_edit', prompt: 'x' },
    ]) {
      await expect(service.create(input, [])).rejects.toThrow(
        'INVALID_REQUEST',
      );
    }
    expect(await service.list()).toHaveLength(0);
  });
  it.each([
    {
      name: 'not-a-real-image.png',
      bytes: new Blob(['html or metadata, not an image'], {
        type: 'image/png',
      }),
    },
    {
      name: 'spoofed.jpg',
      bytes: new Blob([png().bytes], { type: 'image/jpeg' }),
    },
    { name: '../traversal.png', bytes: png().bytes },
    {
      name: 'image.svg',
      bytes: new Blob(['<svg></svg>'], { type: 'image/svg+xml' }),
    },
  ])('rejects mismatched signatures/MIME/unsafe filenames %#', async (file) => {
    await expect(
      setup().service.create({ operation: 'image_edit', prompt: 'x' }, [file]),
    ).rejects.toThrow('INVALID_IMAGE');
  });
  it('rejects decode failures and excessive dimensions', async () => {
    for (const dimensions of [
      async () => {
        throw new Error('private decoder contents');
      },
      async () => ({ width: 12001, height: 1 }),
      async () => ({ width: 6000, height: 6000 }),
    ]) {
      const config = setup();
      const service = new AssistedService(
        config.repository,
        config.now,
        config.uuid,
        dimensions,
      );
      await expect(
        service.create({ operation: 'image_edit', prompt: 'x' }, [png()]),
      ).rejects.toThrow('INVALID_IMAGE');
    }
  });
  it('bounds image count, encoded bytes and session count before admission', async () => {
    const { service } = setup();
    await expect(
      service.create(
        { operation: 'image_edit', prompt: 'x' },
        Array.from({ length: 5 }, () => png()),
      ),
    ).rejects.toThrow('LIMIT_EXCEEDED');
    await expect(
      service.create({ operation: 'image_edit', prompt: 'x' }, [
        {
          name: 'huge.png',
          bytes: new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], {
            type: 'image/png',
          }),
        },
      ]),
    ).rejects.toThrow('LIMIT_EXCEEDED');
    for (let index = 0; index < ASSISTED_LIMITS.sessions; index++)
      await create(service);
    await expect(create(service)).rejects.toThrow('LIMIT_EXCEEDED');
  });
  it('requires the correct output kind and a bounded nonempty result', async () => {
    const { service } = setup();
    const id = await handoff(service);
    await expect(
      service.importResult(id, 2, { image: png() }, true),
    ).rejects.toThrow('INVALID_REQUEST');
    await expect(
      service.importResult(id, 2, { text: ' ' }, true),
    ).rejects.toThrow('INVALID_REQUEST');
    await expect(
      service.importResult(id, 2, { text: 'x'.repeat(20001) }, true),
    ).rejects.toThrow('INVALID_REQUEST');
    await expect(
      service.importResult(id, 2, { text: 'x', image: png() }, true),
    ).rejects.toThrow('INVALID_REQUEST');
  });
  it('expires approval/handoff, retains uncertain work and purges only finished sessions after seven days', async () => {
    const { service, advance } = setup();
    const id = await handoff(service);
    const draft = await create(service);
    advance(86400001);
    await expect(service.act(draft.id, 0, 'approve', true)).rejects.toThrow(
      'EXPIRED',
    );
    await expect(
      service.act(id, 2, 'reconcile_not_sent', true),
    ).rejects.toThrow('EXPIRED');
    await service.importResult(
      id,
      2,
      { text: 'authorized manual result after expiry' },
      true,
    );
    advance(ASSISTED_LIMITS.retentionMs + 1);
    const records = await service.list();
    expect(records).toHaveLength(1);
    expect(records[0]!.sessionId).toBe(draft.id);
  });
  it('schema rejects unapproved active state or partial outputs', async () => {
    const { service } = setup();
    const { record } = await create(service);
    expect(
      AssistedRecordSchema.safeParse({ ...record, status: 'ready' }).success,
    ).toBe(false);
    expect(
      AssistedRecordSchema.safeParse({ ...record, outputText: 'partial' })
        .success,
    ).toBe(false);
    expect(
      AssistedRecordSchema.safeParse({
        ...record,
        status: 'blocked',
        stopCode: null,
      }).success,
    ).toBe(false);
  });
});
