# Phase 2: standalone local mock queue

Phase 1 acceptance: actual build/lint/unit/format checks passed and the user confirmed Load unpacked, Popup, Dashboard and Settings save/reset in Chrome on 2026-11-26. Phase 2 was subsequently accepted after reviewing the successful full verification and actual-browser reports from 23:35 Asia/Bangkok on that date. Agent-side browser limitations are retained as historical diagnostics; see PROJECT_STATUS.md for current evidence and the Phase 3 next step.

## Use the queue

1. Build with `npm run build`, then reload the unpacked extension through Chrome Extensions. The manifest now requests storage and alarms only. No website access is requested.
2. Open Dashboard, enter synthetic text and keep approval enabled. A new submission persists as queued/awaiting_approval. Inspect the displayed prompt and click the approval button to execute the local mock.
3. The result is clearly marked MOCK. There is no provider call, image processing, external download or output upload.
4. Reusing a retained job's idempotency key is rejected. Use a different key for a deliberately new job. The UI creates a fresh key only after successful admission; a failed submission keeps the input available.
5. Pause individual pending jobs or the entire queue. Global pause prevents new claims, not completion of an already active task. Resume/cancel controls validate the current state before writing.
6. Recovery of running/awaiting_result/validating jobs produces uncertain. The queue does not resend them. Explicit reconciliation plus fresh approval is required; cancellation remains available. A recovered partial output is discarded.
7. Only classified, retry-safe transient failures can retry automatically, up to three total attempts. Retry deadlines and attempts are persisted, with exponential delay and jitter. The normal pure mock succeeds; test adapters and browser fixtures exercise error/recovery cases without adding arbitrary remote commands or production failure switches.

## Data and limits

- Native IndexedDB database gateway.queue.v1: jobs, events and metadata. One read/write transaction covers each admission, claim or transition plus its audit event. Unique indexes protect source/idempotency and admission order. State is committed before the adapter runs.
- One active job, at most five completions per wake, 200 retained jobs, 1000 audit events, 20 UI jobs per page. Mock text input uses the contract's 16000-character limit; local output is limited to 20000 characters. Attachments/images are rejected.
- Terminal history is retained for seven days and can be explicitly cleared. That removes job text, output and associated audit events. Pending work is preserved. Duplicate detection ends when the retained history is deleted; no permanent or exactly-once execution guarantee is made.
- Jobs expire after 24 hours. Expired pending jobs fail without submission. Canceled work cannot commit a late result, including after its history is cleared.
- Audit records contain event/job IDs, order, timestamp, type and state only; no prompt, output, attachments, raw provider errors or credentials. Local result text is not exported as a fictional HTTPS output reference. External contracts and SDK transport remain gated to later phases.
- A minute alarm is recreated each worker incarnation, with startup/install handlers registered synchronously. No authoritative in-memory timer, keepalive loop or relay/backend is required. Wakeups can be delayed; deadlines are not precise scheduling guarantees.

## Run the acceptance suite

```powershell
cd D:\Git\AI-Photo-Studio-Extension
npm.cmd run verify:phase2
```

The command checks lock/dependency tree, Phase 0 documents, strict typecheck/production build/package audit, lint, tests and formatting, then runs the actual installed-extension suite only after a passing build. Playwright is a development test tool only; it does not ship in the extension runtime.

Reports:

- test-results/phase2-verification.json: command outcomes and overall gate readiness.
- test-results/queue-smoke.json: actual installed-browser steps, with timestamp, stage and error code on failure.
- test-results/queue-before-restart.png and queue-after-restart.png: screenshots only when those stages actually execute.

Use `npx playwright install chromium` if the test browser is absent. An absolute GATEWAY_CHROME_PATH can select a compatible Chrome for Testing executable. Do not disable sandbox/security controls to force a browser launch. The agent encountered a browser-process failure (exit 3221225506); this is recorded as unverified, not a successful restart test.

## What each test proves

Unit/domain tests use a transaction-serialized in-memory repository. They exercise concurrent duplicate admission, FIFO/single claim, approval, pause/cancel, bounded retry, simulated engine reconstruction, expiry/retention, redacted events, unsupported operations and late completion after deletion. They do not prove native IndexedDB transaction scheduling, browser restart or alarm persistence.

The actual-browser suite uses an isolated temporary profile and real IndexedDB. It exercises UI create/approve/result, racing duplicate messages, cancel/pause/resume, deletion confirmation, seeded transient retry, a real browser close/reopen and recovery of a seeded in-flight record. Seeded states are explicitly synthetic test fixtures, not real crashes or provider failures. The suite checks that uncertain jobs cannot resend before reconciliation/approval, results and queue pause survive restart, missing alarms are recreated and audit excludes prompts. Its unique temporary profile is closed and removed after validated cleanup.

Phase 2 is not accepted until actual storage/restart/approval/cancel/retry evidence passes. A passing Node test suite or successful compilation cannot replace it. Do not start Phase 3 from a BLOCKED Phase 2 report.

Chrome runtime sender clarification: an exact packaged extension page can be hosted in a tab. Sender checks therefore require the extension ID, exact allowed page URL, matching origin when present and a top-level frame, rather than rejecting every tab. Website/content-script URLs, child frames, query/fragment variants and other extension IDs are rejected. Reference: https://developer.chrome.com/docs/extensions/reference/api/runtime#type-MessageSender.

Alarm/reference review: https://developer.chrome.com/docs/extensions/reference/api/alarms and https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction (reviewed 2026-11-26). Older Chrome versions require checking/recreating alarms rather than assuming they survive browser restart.
