import { z } from 'zod';
import { JobSchema, StatusSchema, ErrorCodeSchema } from '@gateway/contracts';

export const QUEUE_LIMITS = {
  jobs: 200,
  events: 1000,
  attempts: 3,
  retentionMs: 7 * 86400000,
  perWake: 5,
} as const;
export const GatewayErrorCodeSchema = z.enum([
  'DUPLICATE_JOB',
  'INVALID_STATE',
  'NOT_FOUND',
  'RETRY_NOT_ALLOWED',
  'APPROVAL_REQUIRED',
  'QUEUE_FULL',
  'EXPIRED',
  'UNSUPPORTED_OPERATION',
  'STORAGE_UNAVAILABLE',
  'INVALID_REQUEST',
  'UNAUTHORIZED',
]);
export type GatewayErrorCode = z.infer<typeof GatewayErrorCodeSchema>;
export class GatewayError extends Error {
  constructor(public readonly code: GatewayErrorCode) {
    super(code);
  }
}
export const JobRecordSchema = z
  .object({
    job: JobSchema,
    status: StatusSchema,
    order: z.number().int().positive(),
    revision: z.number().int().nonnegative(),
    attempts: z.number().int().min(0).max(QUEUE_LIMITS.attempts),
    approvedAt: z.string().datetime().nullable(),
    updatedAt: z.string().datetime(),
    nextAttemptAt: z.number().int().nonnegative().nullable(),
    runToken: z.string().uuid().nullable(),
    errorCode: ErrorCodeSchema.nullable(),
    retryable: z.boolean(),
    outputText: z.string().max(20000).nullable(),
    resumeTo: z.enum(['queued', 'awaiting_approval', 'failed']).nullable(),
  })
  .strict()
  .superRefine((record, context) => {
    const invalid = (message: string) =>
      context.addIssue({ code: z.ZodIssueCode.custom, message });
    const active = ['running', 'awaiting_result', 'validating'].includes(
      record.status,
    );
    if (active && (!record.runToken || record.attempts === 0))
      invalid('Active job requires a persisted run token and attempt');
    if (active && record.job.approvalRequired && !record.approvedAt)
      invalid('Active job requires approval');
    if (
      record.status === 'completed' &&
      (!record.outputText ||
        record.runToken ||
        record.retryable ||
        record.errorCode)
    )
      invalid('Completed job requires a valid local result');
    if (
      record.status === 'uncertain' &&
      (record.runToken || record.outputText || record.retryable)
    )
      invalid('Uncertain job cannot auto-retry or expose partial output');
    if (
      record.retryable &&
      (!['failed', 'paused'].includes(record.status) ||
        record.errorCode !== 'TRANSIENT' ||
        record.nextAttemptAt === null ||
        record.attempts >= QUEUE_LIMITS.attempts)
    )
      invalid('Only bounded transient retries may have a retry deadline');
  });
export type JobRecord = z.infer<typeof JobRecordSchema>;
export const AuditSchema = z
  .object({
    order: z.number().int().positive(),
    schemaVersion: z.literal('1.0'),
    eventId: z.string().uuid(),
    jobId: z.string().uuid(),
    timestamp: z.string().datetime(),
    type: z.enum([
      'job.accepted',
      'job.awaiting_approval',
      'job.running',
      'job.completed',
      'job.failed',
      'job.state_changed',
    ]),
    status: StatusSchema,
  })
  .strict();
export type Audit = z.infer<typeof AuditSchema>;
export interface QueueState {
  jobs: JobRecord[];
  events: Audit[];
  control: { paused: boolean; nextOrder: number; nextEvent: number };
}
export const emptyState = (): QueueState => ({
  jobs: [],
  events: [],
  control: { paused: false, nextOrder: 1, nextEvent: 1 },
});
export interface QueueRepository {
  mutate<T>(change: (state: QueueState) => T): Promise<T>;
}
export const QueueSnapshotSchema = z
  .object({
    paused: z.boolean(),
    total: z.number().int().nonnegative(),
    jobs: z.array(JobRecordSchema).max(QUEUE_LIMITS.jobs),
    events: z.array(AuditSchema).max(50),
  })
  .strict();
export type QueueSnapshot = z.infer<typeof QueueSnapshotSchema>;
export function isActive(record: JobRecord) {
  return ['running', 'awaiting_result', 'validating'].includes(record.status);
}
export function isTerminal(record: JobRecord) {
  return (
    ['completed', 'canceled'].includes(record.status) ||
    (record.status === 'failed' && !record.retryable)
  );
}
