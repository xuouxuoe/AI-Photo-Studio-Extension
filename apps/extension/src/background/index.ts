import { routeMessage } from '../core/router';
import { QUEUE_ALARM, wakeQueue } from './scheduler';

// Register synchronously. No keepalive, provider side effect or in-memory schedule.
chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse) => {
    void routeMessage(message, sender, chrome.runtime.id).then((response) => {
      try {
        sendResponse(response);
      } catch {
        /* A closing popup must not undo persisted work or trigger a resend. */
      }
    });
    return true;
  },
);
chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local
    .setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    .catch(() => {
      // No content scripts exist in this phase. Settings errors surface through the router.
    });
  void wakeQueue().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  void wakeQueue().catch(() => {});
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === QUEUE_ALARM) void wakeQueue().catch(() => {});
});
// This runs after synchronous listener registration, including when MV3 revives the worker.
// Failures are redacted and surfaced through the next dashboard request; no keepalive timer.
void wakeQueue().catch(() => {});
