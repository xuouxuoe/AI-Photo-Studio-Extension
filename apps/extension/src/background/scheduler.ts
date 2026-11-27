import { browserQueue } from '../queue/engine';
export const QUEUE_ALARM = 'gateway.queue.v1';
export async function wakeQueue() {
  // Recreate the alarm on every worker incarnation; no dependence on browser alarm persistence.
  if (!(await chrome.alarms.get(QUEUE_ALARM)))
    await chrome.alarms.create(QUEUE_ALARM, { periodInMinutes: 1 });
  await browserQueue.run();
}
