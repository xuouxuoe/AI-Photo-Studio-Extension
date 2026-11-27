import { getCapabilities } from '../adapters/registry';
import { isTrustedSender, RequestSchema, type Response } from './messages';
import { readSettings, resetSettings, saveSettings } from '../storage/settings';
import { browserQueue, type QueueEngine } from '../queue/engine';
import { GatewayError } from '../queue/model';

export type QueueGateway = Pick<
  QueueEngine,
  'add' | 'action' | 'pauseAll' | 'clearFinished' | 'run' | 'snapshot'
>;

export async function routeMessage(
  input: unknown,
  sender: chrome.runtime.MessageSender,
  extensionId: string,
  queue: QueueGateway = browserQueue,
): Promise<Response> {
  if (!isTrustedSender(sender, extensionId))
    return { ok: false, errorCode: 'UNAUTHORIZED' };
  const parsed = RequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errorCode: 'INVALID_REQUEST' };
  try {
    const data = parsed.data;
    if (data.type === 'queue.add') await queue.add(data);
    if (data.type === 'queue.action')
      await queue.action(data.jobId, data.action);
    if (data.type === 'queue.reconcile')
      await queue.action(data.jobId, 'reconcile');
    if (data.type === 'queue.pause') await queue.pauseAll(data.paused);
    if (data.type === 'queue.clear_finished') await queue.clearFinished();
    if (data.type.startsWith('queue.')) await queue.run();
    const settings =
      parsed.data.type === 'settings.save'
        ? await saveSettings(parsed.data.settings)
        : parsed.data.type === 'settings.reset'
          ? await resetSettings()
          : await readSettings();
    return {
      ok: true,
      snapshot: {
        schemaVersion: '1.0',
        phase: 2,
        connection: 'standalone',
        capabilities: getCapabilities(),
        settings,
        queue: await queue.snapshot(),
      },
    };
  } catch (error) {
    // Do not leak raw storage errors or user data into messages/logs.
    return {
      ok: false,
      errorCode:
        error instanceof GatewayError ? error.code : 'STORAGE_UNAVAILABLE',
    };
  }
}
