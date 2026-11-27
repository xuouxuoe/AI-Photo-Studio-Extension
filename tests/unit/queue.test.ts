import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { QueueEngine } from '../../apps/extension/src/queue/engine';
import {
  emptyState,
  QUEUE_LIMITS,
  type QueueRepository,
  type QueueState,
} from '../../apps/extension/src/queue/model';
import {
  claim,
  enqueue,
  retryDelay,
  type Clock,
} from '../../apps/extension/src/queue/transitions';
import {
  mockAdapter,
  TransientAdapterError,
  type LocalAdapter,
} from '../../apps/extension/src/adapters/mock';

/** Transaction-serialized mock repository. These tests do NOT exercise IndexedDB. */
class MemoryRepository implements QueueRepository {
  state = emptyState();
  private tail: Promise<void> = Promise.resolve();
  mutate<T>(change: (state: QueueState) => T): Promise<T> {
    const next = this.tail.then(() => {
      const state = structuredClone(this.state);
      const result = change(state);
      this.state = state;
      return structuredClone(result);
    });
    this.tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }
}
function fixture(adapter: LocalAdapter = mockAdapter) {
  const repository = new MemoryRepository();
  let now = Date.parse('2026-11-26T00:00:00Z');
  const clock: Clock = { now: () => now, uuid: randomUUID };
  const engine = new QueueEngine(repository, adapter, clock, () => 0.5);
  const input = (key: string = randomUUID(), approvalRequired = true) => ({
    prompt: 'synthetic prompt — private content',
    idempotencyKey: key,
    approvalRequired,
  });
  return {
    repository,
    engine,
    clock,
    input,
    advance: (value: number) => {
      now += value;
    },
  };
}
describe('local queue engine/domain with a mock transaction repository', () => {
  it('atomically rejects concurrent duplicate admission without poisoning later transactions', async () => {
    const f = fixture();
    const attempts = await Promise.allSettled([
      f.engine.add(f.input('same')),
      f.engine.add(f.input('same')),
    ]);
    expect(
      attempts.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      attempts.find((result) => result.status === 'rejected'),
    ).toMatchObject({ reason: { code: 'DUPLICATE_JOB' } });
    await f.engine.add(f.input('different'));
    expect((await f.engine.snapshot()).total).toBe(2);
  });
  it('requires approval, commits every state, and keeps prompts/results out of audit events', async () => {
    const run = vi.fn(mockAdapter.run);
    const f = fixture({ safeRetry: true, run });
    const id = await f.engine.add(f.input());
    await f.engine.run();
    expect(run).not.toHaveBeenCalled();
    expect((await f.engine.snapshot()).jobs[0]?.status).toBe(
      'awaiting_approval',
    );
    await f.engine.action(id, 'approve');
    await f.engine.run();
    const snapshot = await f.engine.snapshot();
    expect(snapshot.jobs[0]).toMatchObject({
      status: 'completed',
      attempts: 1,
      runToken: null,
    });
    expect(snapshot.jobs[0]?.outputText).toContain('MOCK');
    expect(f.repository.state.events.map((event) => event.status)).toEqual([
      'queued',
      'awaiting_approval',
      'queued',
      'running',
      'awaiting_result',
      'validating',
      'completed',
    ]);
    expect(JSON.stringify(snapshot.events)).not.toContain('private content');
    expect(
      snapshot.events.every(
        (event) => !('prompt' in event) && !('outputText' in event),
      ),
    ).toBe(true);
  });
  it('enforces FIFO, single concurrency and a bounded wake batch under racing wakeups', async () => {
    let active = 0,
      peak = 0;
    const seen: string[] = [];
    const f = fixture({
      safeRetry: true,
      async run(job) {
        active++;
        peak = Math.max(peak, active);
        seen.push(job.idempotencyKey);
        await Promise.resolve();
        active--;
        return 'synthetic';
      },
    });
    for (let i = 0; i < 8; i++)
      await f.engine.add(f.input(`order-${i}`, false));
    await Promise.all([f.engine.run(), f.engine.run(), f.engine.run()]);
    expect(peak).toBe(1);
    expect(seen).toHaveLength(QUEUE_LIMITS.perWake);
    await f.engine.run();
    expect(seen).toEqual(Array.from({ length: 8 }, (_, i) => `order-${i}`));
  });
  it('does not claim while another record is active, even without the in-memory wake coalescer', async () => {
    const f = fixture();
    await f.engine.add(f.input('first', false));
    await f.engine.add(f.input('second', false));
    const claims = await Promise.all([
      f.repository.mutate((state) => claim(state, f.clock)),
      f.repository.mutate((state) => claim(state, f.clock)),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });
  it('persists global/per-job pause and cancellation across engine reconstruction', async () => {
    const f = fixture();
    const first = await f.engine.add(f.input('one', false));
    await f.engine.pauseAll(true);
    await f.engine.run();
    const restarted = new QueueEngine(f.repository, mockAdapter, f.clock);
    expect((await restarted.snapshot()).paused).toBe(true);
    await restarted.action(first, 'pause');
    await restarted.pauseAll(false);
    await restarted.run();
    expect((await restarted.snapshot()).jobs[0]?.status).toBe('paused');
    await restarted.action(first, 'resume');
    await restarted.action(first, 'cancel');
    await restarted.run();
    expect((await restarted.snapshot()).jobs[0]).toMatchObject({
      status: 'canceled',
      attempts: 0,
    });
  });
  it('rejects late completion after cancellation using the persisted run token', async () => {
    let release!: (value: string) => void;
    let started!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    const f = fixture({
      safeRetry: true,
      run: () => {
        started();
        return new Promise<string>((resolve) => {
          release = resolve;
        });
      },
    });
    const id = await f.engine.add(f.input('cancel-active', false));
    const processing = f.engine.run();
    await entered;
    await f.engine.action(id, 'cancel');
    await f.engine.clearFinished();
    release('must not overwrite cancel');
    await processing;
    expect((await f.engine.snapshot()).total).toBe(0);
  });
  it.each(['running', 'awaiting_result', 'validating'] as const)(
    'recovers %s to uncertain and requires reconciliation plus approval',
    async (status) => {
      const f = fixture();
      const id = await f.engine.add(f.input('crash', false));
      await f.repository.mutate((state) => {
        const job = state.jobs[0]!;
        job.status = status;
        job.runToken = randomUUID();
        job.attempts = 1;
        job.outputText = 'partial';
        job.revision++;
      });
      const run = vi.fn(mockAdapter.run);
      const restarted = new QueueEngine(
        f.repository,
        { safeRetry: true, run },
        f.clock,
      );
      await restarted.run();
      expect((await restarted.snapshot()).jobs[0]).toMatchObject({
        status: 'uncertain',
        retryable: false,
        outputText: null,
      });
      expect(run).not.toHaveBeenCalled();
      await expect(restarted.action(id, 'retry')).rejects.toMatchObject({
        code: 'RETRY_NOT_ALLOWED',
      });
      await restarted.action(id, 'reconcile');
      await restarted.run();
      expect(run).not.toHaveBeenCalled();
      await restarted.action(id, 'approve');
      await restarted.run();
      expect((await restarted.snapshot()).jobs[0]).toMatchObject({
        status: 'completed',
        attempts: 2,
      });
    },
  );
  it('retries only a classified safe transient step after a persisted deadline', async () => {
    let calls = 0;
    const f = fixture({
      safeRetry: true,
      async run() {
        if (++calls === 1) throw new TransientAdapterError('transient');
        return 'recovered';
      },
    });
    await f.engine.add(f.input('retry', false));
    await f.engine.run();
    let job = (await f.engine.snapshot()).jobs[0]!;
    expect(job).toMatchObject({
      status: 'failed',
      retryable: true,
      attempts: 1,
    });
    await f.engine.run();
    expect(calls).toBe(1);
    f.advance(job.nextAttemptAt! - f.clock.now());
    await f.engine.run();
    job = (await f.engine.snapshot()).jobs[0]!;
    expect(job).toMatchObject({
      status: 'completed',
      attempts: 2,
      outputText: 'recovered',
    });
  });
  it('manual retry requires renewed approval and total attempts stay bounded', async () => {
    const f = fixture({
      safeRetry: true,
      async run() {
        throw new TransientAdapterError('retry');
      },
    });
    const id = await f.engine.add(f.input('exhaust', false));
    await f.engine.run();
    await f.engine.action(id, 'retry');
    await f.engine.run();
    expect((await f.engine.snapshot()).jobs[0]?.status).toBe(
      'awaiting_approval',
    );
    await f.engine.action(id, 'approve');
    await f.engine.run();
    f.advance(1000000);
    await f.engine.run();
    expect((await f.engine.snapshot()).jobs[0]).toMatchObject({
      status: 'failed',
      retryable: false,
      attempts: 3,
    });
    await expect(f.engine.action(id, 'retry')).rejects.toMatchObject({
      code: 'RETRY_NOT_ALLOWED',
    });
  });
  it('never retries permanent errors or an adapter that is not retry-safe', async () => {
    for (const transient of [true, false]) {
      const f = fixture({
        safeRetry: false,
        async run() {
          throw transient
            ? new TransientAdapterError('sensitive raw failure')
            : new Error('sensitive raw failure');
        },
      });
      await f.engine.add(f.input('permanent', false));
      await f.engine.run();
      const snapshot = await f.engine.snapshot();
      expect(snapshot.jobs[0]?.retryable).toBe(false);
      expect(JSON.stringify(snapshot)).not.toContain('sensitive raw failure');
    }
  });
  it('expires unapproved jobs without execution, and purges terminal history after seven days', async () => {
    const run = vi.fn(mockAdapter.run);
    const f = fixture({ safeRetry: true, run });
    await f.engine.add(f.input('expiry'));
    await f.engine.run();
    f.advance(86400001);
    await f.engine.run();
    expect((await f.engine.snapshot()).jobs[0]).toMatchObject({
      status: 'failed',
      errorCode: 'EXPIRED',
      retryable: false,
    });
    expect(run).not.toHaveBeenCalled();
    f.advance(QUEUE_LIMITS.retentionMs + 1);
    expect((await f.engine.snapshot()).total).toBe(0);
    expect(f.repository.state.events).toEqual([]);
  });
  it('clears only finished history, removing prompts/events/idempotency while preserving pending jobs', async () => {
    const f = fixture();
    await f.engine.add(f.input('done', false));
    await f.engine.run();
    await f.engine.add(f.input('pending'));
    await f.engine.clearFinished();
    expect(
      (await f.engine.snapshot()).jobs.map((job) => job.job.idempotencyKey),
    ).toEqual(['pending']);
    await expect(f.engine.add(f.input('done'))).resolves.toBeTypeOf('string');
  });
  it('enforces capacity and explicit supported-operation boundaries', async () => {
    const f = fixture();
    await f.engine.snapshot();
    const job = {
      schemaVersion: '1.0' as const,
      jobId: randomUUID(),
      idempotencyKey: 'base',
      sourceSystem: 'local-dashboard',
      provider: 'mock' as const,
      operation: 'text' as const,
      prompt: 'synthetic',
      attachments: [],
      outputType: 'text' as const,
      approvalRequired: true,
      createdAt: new Date(f.clock.now()).toISOString(),
      expiresAt: new Date(f.clock.now() + 86400000).toISOString(),
    };
    await expect(
      f.repository.mutate((state) =>
        enqueue(state, { ...job, provider: 'chatgpt-web' }, f.clock),
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_OPERATION' });
    await f.repository.mutate((state) => {
      for (let i = 0; i < QUEUE_LIMITS.jobs; i++)
        enqueue(
          state,
          { ...job, jobId: randomUUID(), idempotencyKey: `cap-${i}` },
          f.clock,
        );
    });
    await expect(f.engine.add(f.input('full'))).rejects.toMatchObject({
      code: 'QUEUE_FULL',
    });
  });
  it('uses bounded exponential delays and jitter', () => {
    expect(retryDelay(1, 0)).toBe(30000);
    expect(retryDelay(2, 0)).toBe(60000);
    expect(retryDelay(1, 1)).toBe(37500);
    expect(retryDelay(100, 1)).toBeLessThanOrEqual(375000);
  });
});
