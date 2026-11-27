import type { Job } from '@gateway/contracts';
import {
  mockAdapter,
  TransientAdapterError,
  type LocalAdapter,
} from '../adapters/mock';
import { IndexedDbQueue } from '../storage/queue-db';
import {
  GatewayError,
  QUEUE_LIMITS,
  isTerminal,
  type QueueRepository,
  type QueueSnapshot,
  type JobRecord,
  QueueSnapshotSchema,
} from './model';
import {
  changeJob,
  claim,
  enqueue,
  expireAndPurge,
  recover,
  retryDelay,
  transition,
  type Clock,
  type JobAction,
} from './transitions';

export class QueueEngine {
  private initialized: Promise<void> | undefined;
  private processing: Promise<void> | undefined;
  constructor(
    private readonly repository: QueueRepository,
    private readonly adapter: LocalAdapter = mockAdapter,
    private readonly clock: Clock = {
      now: Date.now,
      uuid: () => crypto.randomUUID(),
    },
    private readonly random = Math.random,
  ) {}
  private async ready() {
    if (!this.initialized)
      this.initialized = this.repository
        .mutate((state) => recover(state, this.clock))
        .catch((error: unknown) => {
          this.initialized = undefined;
          throw error;
        });
    await this.initialized;
  }
  async add(input: {
    prompt: string;
    idempotencyKey: string;
    approvalRequired: boolean;
  }) {
    await this.ready();
    const now = this.clock.now();
    const job: Job = {
      schemaVersion: '1.0',
      jobId: this.clock.uuid(),
      sourceSystem: 'local-dashboard',
      provider: 'mock',
      operation: 'text',
      prompt: input.prompt,
      attachments: [],
      outputType: 'text',
      approvalRequired: input.approvalRequired,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 86400000).toISOString(),
    };
    return this.repository.mutate((state) => enqueue(state, job, this.clock));
  }
  async action(id: string, action: JobAction) {
    await this.ready();
    await this.repository.mutate((state) =>
      changeJob(state, id, action, this.clock),
    );
  }
  async pauseAll(paused: boolean) {
    await this.ready();
    await this.repository.mutate((state) => {
      state.control.paused = paused;
    });
  }
  async clearFinished() {
    await this.ready();
    await this.repository.mutate((state) => {
      const ids = new Set(
        state.jobs.filter(isTerminal).map((job) => job.job.jobId),
      );
      state.jobs = state.jobs.filter((job) => !ids.has(job.job.jobId));
      state.events = state.events.filter((event) => !ids.has(event.jobId));
    });
  }
  async snapshot(): Promise<QueueSnapshot> {
    await this.ready();
    return this.repository.mutate((state) => {
      expireAndPurge(state, this.clock);
      return QueueSnapshotSchema.parse({
        paused: state.control.paused,
        total: state.jobs.length,
        jobs: [...state.jobs].sort((a, b) => b.order - a.order),
        events: [...state.events].reverse().slice(0, 50),
      });
    });
  }
  async run() {
    await this.ready();
    if (!this.processing)
      this.processing = this.drain().finally(() => {
        this.processing = undefined;
      });
    await this.processing;
  }
  private async writeStage(
    record: JobRecord,
    status: 'awaiting_result' | 'validating' | 'completed',
    outputText?: string,
  ) {
    return this.repository.mutate((state) => {
      const current = state.jobs.find(
        (job) => job.job.jobId === record.job.jobId,
      );
      if (!current) return false;
      if (
        current.runToken !== record.runToken ||
        !['running', 'awaiting_result', 'validating'].includes(current.status)
      )
        return false;
      if (outputText !== undefined) current.outputText = outputText;
      if (status === 'completed') {
        current.runToken = null;
        current.retryable = false;
        current.errorCode = null;
      }
      transition(state, current, status, this.clock);
      return true;
    });
  }
  private async drain() {
    for (let index = 0; index < QUEUE_LIMITS.perWake; index++) {
      const record = await this.repository.mutate((state) =>
        claim(state, this.clock),
      );
      if (!record) return;
      if (!(await this.writeStage(record, 'awaiting_result'))) continue;
      try {
        const output = await this.adapter.run(record.job);
        if (
          typeof output !== 'string' ||
          !output.length ||
          output.length > 20000
        )
          throw new GatewayError('INVALID_REQUEST');
        if (!(await this.writeStage(record, 'validating', output))) continue;
        await this.writeStage(record, 'completed');
      } catch (error) {
        if (
          error instanceof GatewayError &&
          error.code === 'STORAGE_UNAVAILABLE'
        )
          throw error;
        await this.repository.mutate((state) => {
          const current = state.jobs.find(
            (job) => job.job.jobId === record.job.jobId,
          );
          if (!current || current.runToken !== record.runToken) return;
          current.runToken = null;
          current.outputText = null;
          current.retryable =
            error instanceof TransientAdapterError &&
            this.adapter.safeRetry &&
            current.attempts < QUEUE_LIMITS.attempts;
          current.errorCode =
            error instanceof TransientAdapterError
              ? 'TRANSIENT'
              : error instanceof GatewayError &&
                  error.code === 'UNSUPPORTED_OPERATION'
                ? 'UNSUPPORTED_OPERATION'
                : 'INVALID_REQUEST';
          current.nextAttemptAt = current.retryable
            ? this.clock.now() + retryDelay(current.attempts, this.random())
            : null;
          transition(state, current, 'failed', this.clock);
        });
      }
    }
  }
}
export const browserQueue = new QueueEngine(new IndexedDbQueue());
