import { z } from 'zod';

export const SCHEMA_VERSION = '1.0' as const;
export const LIMITS = {
  attachments: 4,
  attachmentBytes: 10 * 1024 * 1024,
  totalBytes: 20 * 1024 * 1024,
  promptChars: 16000,
} as const;
export const ProviderSchema = z.enum(['mock', 'chatgpt-web', 'official-api']);
export const OperationSchema = z.enum(['text', 'image_edit']);
export const StatusSchema = z.enum([
  'queued',
  'awaiting_approval',
  'running',
  'awaiting_result',
  'validating',
  'completed',
  'paused',
  'failed',
  'canceled',
  'uncertain',
]);
const TimestampSchema = z.string().datetime();
const SourceSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const ReferenceSchema = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'https:' && !url.username && !url.password && !url.hash
    );
  }, 'Reference must be HTTPS without credentials or fragment');

export const AttachmentSchema = z
  .object({
    reference: ReferenceSchema,
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    size: z.number().int().positive().max(LIMITS.attachmentBytes),
    checksum: z.string().regex(/^[a-f0-9]{64}$/i),
    ownerSourceSystem: SourceSchema,
    expiresAt: TimestampSchema,
  })
  .strict();

export const OutputRefSchema = AttachmentSchema.extend({
  mimeType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/plain',
    'application/json',
  ]),
});

export const JobSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    jobId: z.string().uuid(),
    idempotencyKey: z.string().min(1).max(128),
    sourceSystem: SourceSchema,
    provider: ProviderSchema,
    operation: OperationSchema,
    prompt: z.string().trim().min(1).max(LIMITS.promptChars),
    attachments: z.array(AttachmentSchema).max(LIMITS.attachments),
    outputType: z.enum(['text', 'image']),
    approvalRequired: z.boolean(),
    createdAt: TimestampSchema,
    expiresAt: TimestampSchema,
  })
  .strict()
  .superRefine((job, context) => {
    const invalid = (message: string) =>
      context.addIssue({ code: z.ZodIssueCode.custom, message });
    if (Date.parse(job.expiresAt) <= Date.parse(job.createdAt))
      invalid('Expiry must follow creation');
    if (
      job.attachments.reduce((sum, attachment) => sum + attachment.size, 0) >
      LIMITS.totalBytes
    )
      invalid('Attachment total exceeds limit');
    if (job.provider === 'chatgpt-web' && !job.approvalRequired)
      invalid('ChatGPT Web requires approval');
    if (
      job.operation === 'image_edit' &&
      (job.outputType !== 'image' || job.attachments.length === 0)
    )
      invalid('Image edits require image output and attachment');
    if (job.operation === 'text' && job.outputType !== 'text')
      invalid('Text jobs require text output');
  });

export const ErrorCodeSchema = z.enum([
  'UNSUPPORTED_OPERATION',
  'INVALID_REQUEST',
  'UNAUTHORIZED',
  'EXPIRED',
  'QUEUE_FULL',
  'LOGIN_REQUIRED',
  'QUOTA_EXCEEDED',
  'POLICY_BLOCK',
  'TRANSIENT',
  'UNCERTAIN',
  'STORAGE_UNAVAILABLE',
]);
export const ResultSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    jobId: z.string().uuid(),
    status: StatusSchema,
    outputRefs: z.array(OutputRefSchema).max(LIMITS.attachments),
    errorCode: ErrorCodeSchema.nullable(),
    retryable: z.boolean(),
    timestamps: z
      .object({
        createdAt: TimestampSchema,
        updatedAt: TimestampSchema,
        completedAt: TimestampSchema.nullable(),
      })
      .strict(),
    providerRequestId: z.string().min(1).max(256).optional(),
  })
  .strict()
  .superRefine((result, context) => {
    const invalid = (message: string) =>
      context.addIssue({ code: z.ZodIssueCode.custom, message });
    if (
      Date.parse(result.timestamps.updatedAt) <
      Date.parse(result.timestamps.createdAt)
    )
      invalid('Invalid timestamp order');
    if (
      result.timestamps.completedAt &&
      (Date.parse(result.timestamps.completedAt) <
        Date.parse(result.timestamps.createdAt) ||
        Date.parse(result.timestamps.completedAt) >
          Date.parse(result.timestamps.updatedAt))
    )
      invalid('Invalid completion timestamp');
    if (
      result.status === 'completed' &&
      (!result.outputRefs.length ||
        !result.timestamps.completedAt ||
        result.errorCode ||
        result.retryable)
    )
      invalid(
        'Completed result requires outputs and completion time without error/retry',
      );
    if (result.status === 'failed' && !result.errorCode)
      invalid('Failed result requires error code');
    if (result.status !== 'completed' && result.outputRefs.length)
      invalid('Outputs only allowed on completed results');
    if (
      result.outputRefs.reduce((sum, output) => sum + output.size, 0) >
      LIMITS.totalBytes
    )
      invalid('Output total exceeds limit');
    if (['uncertain', 'canceled'].includes(result.status) && result.retryable)
      invalid('Uncertain or canceled results cannot be blindly retried');
  });

export const EventSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    eventId: z.string().uuid(),
    jobId: z.string().uuid(),
    timestamp: TimestampSchema,
    type: z.enum([
      'job.accepted',
      'job.awaiting_approval',
      'job.running',
      'job.completed',
      'job.failed',
      'worker.heartbeat',
    ]),
  })
  .strict();

export const ProviderCapabilitySchema = z
  .object({
    provider: ProviderSchema,
    enabled: z.boolean(),
    mode: z.enum(['assisted', 'unattended']),
    supportedOperations: z.array(OperationSchema).max(2),
    reason: z.string().min(1).max(256),
  })
  .strict()
  .refine(
    (value) => value.enabled || value.supportedOperations.length === 0,
    'Disabled provider cannot advertise operations',
  );
export const CapabilitiesSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    providers: z.array(ProviderCapabilitySchema).max(3),
  })
  .strict();
export type Job = z.infer<typeof JobSchema>;
export type Provider = z.infer<typeof ProviderSchema>;
export type Operation = z.infer<typeof OperationSchema>;
export type ProviderCapability = z.infer<typeof ProviderCapabilitySchema>;

/** Design foundation only. A future resolver must also verify actual object ownership and bytes. */
export function validateJobContext(
  input: unknown,
  context: {
    sourceSystem: string;
    allowedOrigins: readonly string[];
    now: number;
  },
): Job {
  const job = JobSchema.parse(input);
  if (job.sourceSystem !== context.sourceSystem)
    throw new Error('UNAUTHORIZED');
  if (
    Date.parse(job.createdAt) > context.now ||
    Date.parse(job.expiresAt) <= context.now
  )
    throw new Error('EXPIRED');
  for (const attachment of job.attachments) {
    if (
      attachment.ownerSourceSystem !== context.sourceSystem ||
      !context.allowedOrigins.includes(new URL(attachment.reference).origin)
    )
      throw new Error('UNAUTHORIZED');
    if (Date.parse(attachment.expiresAt) <= context.now)
      throw new Error('EXPIRED');
  }
  return job;
}
