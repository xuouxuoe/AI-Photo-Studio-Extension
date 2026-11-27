import { z } from 'zod';
import { LIMITS } from '@gateway/contracts';

export const ASSISTED_LIMITS = {
  sessions: 30,
  storedBytes: 100 * 1024 * 1024,
  pixels: 24_000_000,
  dimension: 12000,
  retentionMs: 7 * 86400000,
} as const;
export class AssistedError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_REQUEST'
      | 'INVALID_IMAGE'
      | 'LIMIT_EXCEEDED'
      | 'STALE'
      | 'INVALID_STATE'
      | 'ACTIVE_SESSION'
      | 'CONFIRMATION_REQUIRED'
      | 'NOT_FOUND'
      | 'EXPIRED'
      | 'STORAGE_UNAVAILABLE',
  ) {
    super(code);
  }
}
export const ImageMetadataSchema = z
  .object({
    fileId: z.string().uuid(),
    name: z
      .string()
      .min(1)
      .max(180)
      .refine(
        (name) =>
          !/[\\/]/.test(name) &&
          [...name].every(
            (character) =>
              character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
          ) &&
          !['.', '..'].includes(name),
      ),
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    size: z.number().int().positive().max(LIMITS.attachmentBytes),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    width: z.number().int().positive().max(ASSISTED_LIMITS.dimension),
    height: z.number().int().positive().max(ASSISTED_LIMITS.dimension),
  })
  .strict()
  .refine((file) => file.width * file.height <= ASSISTED_LIMITS.pixels);
export type ImageMetadata = z.infer<typeof ImageMetadataSchema>;
export const StopCodeSchema = z.enum([
  'LOGIN_REQUIRED',
  'QUOTA_EXCEEDED',
  'POLICY_BLOCK',
]);
export type StopCode = z.infer<typeof StopCodeSchema>;
export const AssistedRecordSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    sessionId: z.string().uuid(),
    revision: z.number().int().nonnegative(),
    provider: z.literal('chatgpt-web'),
    operation: z.enum(['text', 'image_edit']),
    prompt: z.string().trim().min(1).max(LIMITS.promptChars),
    inputs: z.array(ImageMetadataSchema).max(LIMITS.attachments),
    outputText: z.string().min(1).max(20000).nullable(),
    outputImage: ImageMetadataSchema.nullable(),
    status: z.enum([
      'awaiting_approval',
      'ready',
      'uncertain',
      'awaiting_result',
      'blocked',
      'completed',
      'canceled',
    ]),
    stopCode: StopCodeSchema.nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    approvedAt: z.string().datetime().nullable(),
    audit: z
      .array(
        z
          .object({
            timestamp: z.string().datetime(),
            action: z.enum([
              'created',
              'approved',
              'handoff',
              'sent_confirmed',
              'stopped',
              'reconciled',
              'imported',
              'canceled',
            ]),
          })
          .strict(),
      )
      .max(50),
  })
  .strict()
  .superRefine((record, ctx) => {
    const invalid = () =>
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid assisted session',
      });
    if (record.operation === 'image_edit' && !record.inputs.length) invalid();
    if (
      record.inputs.reduce((sum, file) => sum + file.size, 0) >
      LIMITS.totalBytes
    )
      invalid();
    if (
      Date.parse(record.expiresAt) <= Date.parse(record.createdAt) ||
      Date.parse(record.updatedAt) < Date.parse(record.createdAt)
    )
      invalid();
    if (
      ['ready', 'uncertain', 'awaiting_result', 'completed'].includes(
        record.status,
      ) &&
      !record.approvedAt
    )
      invalid();
    if ((record.status === 'blocked') !== (record.stopCode !== null)) invalid();
    if (record.status === 'completed') {
      if (
        record.operation === 'text'
          ? !record.outputText || record.outputImage
          : !record.outputImage || record.outputText
      )
        invalid();
    } else if (record.outputText !== null || record.outputImage !== null)
      invalid();
  });
export type AssistedRecord = z.infer<typeof AssistedRecordSchema>;
export interface StoredAssisted {
  record: AssistedRecord;
  files: { fileId: string; bytes: Blob }[];
}
export interface AssistedRepository {
  mutate<T>(change: (sessions: StoredAssisted[]) => T): Promise<T>;
}
export const isFinished = (record: AssistedRecord) =>
  ['completed', 'canceled'].includes(record.status);
export function validateStored(input: StoredAssisted): StoredAssisted {
  const record = AssistedRecordSchema.parse(input.record);
  const metadata = [
    ...record.inputs,
    ...(record.outputImage ? [record.outputImage] : []),
  ];
  if (
    input.files.length !== metadata.length ||
    new Set(input.files.map((file) => file.fileId)).size !== input.files.length
  )
    throw new AssistedError('STORAGE_UNAVAILABLE');
  for (const meta of metadata) {
    const file = input.files.find((entry) => entry.fileId === meta.fileId);
    if (
      !file ||
      !(file.bytes instanceof Blob) ||
      file.bytes.size !== meta.size ||
      file.bytes.type !== meta.mimeType
    )
      throw new AssistedError('STORAGE_UNAVAILABLE');
  }
  return { record, files: input.files };
}
