import { JobSchema, type Job } from '@gateway/contracts';
import {
  GatewayError,
  QUEUE_LIMITS,
  isActive,
  isTerminal,
  type JobRecord,
  type QueueState,
} from './model';

export interface Clock {
  now(): number;
  uuid(): string;
}
export function transition(
  state: QueueState,
  record: JobRecord,
  status: JobRecord['status'],
  clock: Clock,
) {
  record.status = status;
  record.updatedAt = new Date(clock.now()).toISOString();
  record.revision++;
  const types = {
    queued: 'job.accepted',
    awaiting_approval: 'job.awaiting_approval',
    running: 'job.running',
    completed: 'job.completed',
    failed: 'job.failed',
  } as const;
  const type =
    status === 'queued' && record.revision > 1
      ? 'job.state_changed'
      : (types[status as keyof typeof types] ?? 'job.state_changed');
  state.events.push({
    order: state.control.nextEvent++,
    schemaVersion: '1.0',
    eventId: clock.uuid(),
    jobId: record.job.jobId,
    timestamp: record.updatedAt,
    type,
    status,
  });
  state.events = state.events.slice(-QUEUE_LIMITS.events);
}
export function find(state: QueueState, jobId: string) {
  const record = state.jobs.find((item) => item.job.jobId === jobId);
  if (!record) throw new GatewayError('NOT_FOUND');
  return record;
}
export function expireAndPurge(state: QueueState, clock: Clock) {
  for (const record of state.jobs) {
    if (
      !isTerminal(record) &&
      !isActive(record) &&
      Date.parse(record.job.expiresAt) <= clock.now()
    ) {
      record.errorCode = 'EXPIRED';
      record.retryable = false;
      record.runToken = null;
      record.nextAttemptAt = null;
      transition(state, record, 'failed', clock);
    }
  }
  const deleted = new Set(
    state.jobs
      .filter(
        (record) =>
          isTerminal(record) &&
          Date.parse(record.updatedAt) < clock.now() - QUEUE_LIMITS.retentionMs,
      )
      .map((record) => record.job.jobId),
  );
  state.jobs = state.jobs.filter((record) => !deleted.has(record.job.jobId));
  state.events = state.events.filter((event) => !deleted.has(event.jobId));
}
export function enqueue(state: QueueState, input: Job, clock: Clock) {
  const job = JobSchema.parse(input);
  if (
    job.provider !== 'mock' ||
    job.operation !== 'text' ||
    job.attachments.length ||
    job.sourceSystem !== 'local-dashboard'
  )
    throw new GatewayError('UNSUPPORTED_OPERATION');
  if (
    Date.parse(job.expiresAt) <= clock.now() ||
    Date.parse(job.createdAt) > clock.now()
  )
    throw new GatewayError('EXPIRED');
  expireAndPurge(state, clock);
  if (
    state.jobs.some(
      (record) =>
        record.job.jobId === job.jobId ||
        (record.job.sourceSystem === job.sourceSystem &&
          record.job.idempotencyKey === job.idempotencyKey),
    )
  )
    throw new GatewayError('DUPLICATE_JOB');
  if (state.jobs.length >= QUEUE_LIMITS.jobs)
    throw new GatewayError('QUEUE_FULL');
  const record: JobRecord = {
    job,
    status: 'queued',
    order: state.control.nextOrder++,
    revision: 0,
    attempts: 0,
    approvedAt: null,
    updatedAt: new Date(clock.now()).toISOString(),
    nextAttemptAt: null,
    runToken: null,
    errorCode: null,
    retryable: false,
    outputText: null,
    resumeTo: null,
  };
  state.jobs.push(record);
  transition(state, record, 'queued', clock);
  return record.job.jobId;
}
export type JobAction =
  'approve' | 'pause' | 'resume' | 'cancel' | 'retry' | 'reconcile';
export function changeJob(
  state: QueueState,
  id: string,
  action: JobAction,
  clock: Clock,
) {
  expireAndPurge(state, clock);
  const record = find(state, id);
  if (action === 'approve') {
    if (record.status !== 'awaiting_approval')
      throw new GatewayError('INVALID_STATE');
    record.approvedAt = new Date(clock.now()).toISOString();
    transition(state, record, 'queued', clock);
  } else if (action === 'cancel') {
    if (isTerminal(record)) throw new GatewayError('INVALID_STATE');
    record.runToken = null;
    record.retryable = false;
    record.nextAttemptAt = null;
    record.outputText = null;
    record.errorCode = null;
    record.resumeTo = null;
    transition(state, record, 'canceled', clock);
  } else if (action === 'pause') {
    if (
      !['queued', 'awaiting_approval'].includes(record.status) &&
      !(record.status === 'failed' && record.retryable)
    )
      throw new GatewayError('INVALID_STATE');
    record.resumeTo = record.status as
      'queued' | 'awaiting_approval' | 'failed';
    transition(state, record, 'paused', clock);
  } else if (action === 'resume') {
    if (record.status !== 'paused' || !record.resumeTo)
      throw new GatewayError('INVALID_STATE');
    const next = record.resumeTo;
    record.resumeTo = null;
    transition(state, record, next, clock);
  } else if (action === 'retry' || action === 'reconcile') {
    const allowed =
      action === 'retry'
        ? record.status === 'failed' &&
          record.retryable &&
          record.errorCode === 'TRANSIENT'
        : record.status === 'uncertain';
    if (!allowed || record.attempts >= QUEUE_LIMITS.attempts)
      throw new GatewayError('RETRY_NOT_ALLOWED');
    record.approvedAt = null;
    record.runToken = null;
    record.errorCode = null;
    record.retryable = false;
    record.nextAttemptAt = null;
    record.outputText = null;
    // A manual retry/reconciliation always obtains a fresh explicit approval.
    record.job = { ...record.job, approvalRequired: true };
    transition(state, record, 'awaiting_approval', clock);
  }
}
export function recover(state: QueueState, clock: Clock) {
  for (const record of state.jobs)
    if (isActive(record)) {
      record.runToken = null;
      record.outputText = null;
      record.errorCode = 'UNCERTAIN';
      record.retryable = false;
      record.nextAttemptAt = null;
      transition(state, record, 'uncertain', clock);
    }
  expireAndPurge(state, clock);
}
export function claim(state: QueueState, clock: Clock): JobRecord | null {
  expireAndPurge(state, clock);
  if (state.control.paused || state.jobs.some(isActive)) return null;
  for (const record of [...state.jobs].sort((a, b) => a.order - b.order)) {
    if (
      record.status !== 'queued' &&
      !(record.status === 'failed' && record.retryable)
    )
      continue;
    if (record.nextAttemptAt !== null && record.nextAttemptAt > clock.now())
      continue;
    if (record.job.approvalRequired && !record.approvedAt) {
      transition(state, record, 'awaiting_approval', clock);
      continue;
    }
    if (record.attempts >= QUEUE_LIMITS.attempts) {
      record.retryable = false;
      transition(state, record, 'failed', clock);
      continue;
    }
    record.attempts++;
    record.runToken = clock.uuid();
    record.errorCode = null;
    record.retryable = false;
    record.nextAttemptAt = null;
    transition(state, record, 'running', clock);
    return structuredClone(record);
  }
  return null;
}
export function retryDelay(attempt: number, random: number) {
  return Math.round(
    Math.min(300000, 30000 * 2 ** Math.max(0, attempt - 1)) *
      (1 + Math.min(1, Math.max(0, random)) * 0.25),
  );
}
