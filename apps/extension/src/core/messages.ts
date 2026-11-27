import { z } from 'zod';
import { CapabilitiesSchema } from '@gateway/contracts';
import { SettingsSchema } from '../storage/settings';
import { GatewayErrorCodeSchema, QueueSnapshotSchema } from '../queue/model';

export const RequestSchema = z.discriminatedUnion('type', [
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('queue.add'),
      prompt: z.string().trim().min(1).max(16000),
      idempotencyKey: z.string().trim().min(1).max(128),
      approvalRequired: z.boolean(),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('queue.action'),
      jobId: z.string().uuid(),
      action: z.enum(['approve', 'pause', 'resume', 'cancel', 'retry']),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('queue.reconcile'),
      jobId: z.string().uuid(),
      confirmResubmit: z.literal(true),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('queue.pause'),
      paused: z.boolean(),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('queue.clear_finished'),
      confirmDelete: z.literal(true),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('gateway.snapshot'),
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('settings.save'),
      settings: SettingsSchema,
    })
    .strict(),
  z
    .object({
      schemaVersion: z.literal('1.0'),
      type: z.literal('settings.reset'),
    })
    .strict(),
]);
export const SnapshotSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    phase: z.literal(2),
    connection: z.literal('standalone'),
    capabilities: CapabilitiesSchema,
    settings: SettingsSchema,
    queue: QueueSnapshotSchema,
  })
  .strict();
export const ResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), snapshot: SnapshotSchema }).strict(),
  z
    .object({
      ok: z.literal(false),
      errorCode: GatewayErrorCodeSchema,
    })
    .strict(),
]);
export type Request = z.infer<typeof RequestSchema>;
export type Snapshot = z.infer<typeof SnapshotSchema>;
export type Response = z.infer<typeof ResponseSchema>;

export function isTrustedSender(
  sender: Pick<
    chrome.runtime.MessageSender,
    'id' | 'url' | 'tab' | 'origin' | 'frameId'
  >,
  extensionId: string,
): boolean {
  if (
    sender.id !== extensionId ||
    !sender.url ||
    (sender.frameId !== undefined && sender.frameId !== 0)
  )
    return false;
  const origin = `chrome-extension://${extensionId}`;
  if (sender.origin !== undefined && sender.origin !== origin) return false;
  return ['popup.html', 'dashboard.html', 'options.html'].some(
    (page) => sender.url === `${origin}/${page}`,
  );
}
