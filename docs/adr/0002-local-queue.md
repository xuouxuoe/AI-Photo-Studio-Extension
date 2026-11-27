# ADR 0002: durable local queue and pure mock adapter

Date: 2026-11-26. Phase 2 design, accepted for implementation; browser acceptance is tracked separately.

Phase 1's build/typecheck/lint/unit/format checks passed on the agent host. The user explicitly confirmed Load unpacked plus Popup, Dashboard, save/reset Settings on Chrome. This meets the Phase 1 gate. Automated Chromium remains a separate limitation: an earlier host report failed waiting for the popup snapshot, and the agent environment cannot launch the installed browser (exit 3221225506). Neither is reported as a passing E2E test or hidden by the manual confirmation.

Use native IndexedDB v1 with jobs, events and metadata in one read/write transaction, a compound unique source/idempotency index and single atomic claim. Transaction callbacks are synchronous and do not await providers. Coalesce worker wakeups only as an optimization; persisted state is authoritative. Every state and redacted event is committed before the next effect. A per-run token prevents a late mock result from replacing a cancellation or reconciled attempt.

Only synthetic local text jobs are enabled. Mock execution is pure and has no network/browser/file side effects. Image, ChatGPT Web, API and external transports remain disabled. The local UI fixes sourceSystem to local-dashboard and creates immutable job/prompt snapshots. The v1 external Result contract is unchanged: mock output is an IndexedDB-backed local text value, not a fictional authorized HTTPS output reference and not exported as a real provider result.

Recovery marks persisted running/awaiting_result/validating records uncertain, clears partial output and requires an explicit reconciliation plus renewed approval. Retry is limited to a classified transient error from an adapter explicitly safe to retry, maximum three total attempts, exponential delay from 30 seconds with bounded jitter. Uncertain work is never automatically resent. Pause blocks new claims; cancellation is local and cannot promise upstream cancellation. There is no upstream provider in this phase.

Bound storage to 200 jobs, 1000 redacted events and 50 visible jobs, with five jobs per wake and concurrency one. Retry deadlines are persisted and serviced by chrome.alarms, recreated each worker start. Alarms may be delayed; no timer or exactly-once execution guarantee. Terminal history expires after seven days and can be explicitly cleared. Deletion also removes retained idempotency history: duplicate detection lasts for the retained history window and is not a permanent execution guarantee.

Add only the alarms permission. No hosts, remote code, content scripts, external receiver, SDK, Go/Docker/database services or Photo Studio logic. Runtime schema validation and exact internal-page sender checks remain mandatory. Prompts/output stay in local job records; events contain no prompt, output, attachment or credentials.

Pure-domain and engine tests use a transaction-serialized in-memory repository and are labeled mock tests. They do not prove IndexedDB transaction behavior or Chrome restart recovery. The real-browser Phase 2 script must separately test installation, approval, duplicate/concurrent claims, pause/cancel/retry, worker/browser restart and redacted audit persistence. The phase remains unaccepted if those checks cannot run.
