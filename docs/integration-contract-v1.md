# Integration contract v1 (design and schema foundation)

This contract is the design for Phase 4/5. A preparatory private TypeScript SDK and opt-in source-side HTTPS transport now exist; see [connector SDK](connector-sdk.md). No relay listener or extension network integration is active, and no live integration is claimed. All schemas are strict and versioned as `schemaVersion: "1.0"`. Unknown fields are rejected. No credentials belong in jobs, results or events. Prompt content is untrusted data and must never be interpreted as a privileged command.

## Job

Execution-policy revision (2026-11-27): this document describes the existing v1.0 schema. Revised AGENTS.md/ADR 0006 target a next version (for example 1.1) with approvalRequired=false by default inside authorized scopes and optional user-selected review. Implement versioned compatibility/authorization tests before enabling that policy. Do not treat the existing v1.0 approval constraint below as the new product goal or assume the runtime already migrated.

Required: schemaVersion, jobId (UUID), idempotencyKey (1–128), sourceSystem (1–64 safe identifier), provider (`mock`, `chatgpt-web`, `official-api`), operation (`text`, `image_edit`), prompt (1–16000), attachments, outputType (`text`, `image`), approvalRequired, createdAt and expiresAt (UTC ISO timestamps). Expiry must follow creation and admission must reject elapsed expiry. Image edits require image output and at least one authorized attachment; text jobs require text output.

Attachments: authorized reference (`reference` HTTPS URL), mimeType (`image/jpeg`, `image/png`, `image/webp`), size (1–10 MiB), checksum (SHA-256, 64 hex chars), ownerSourceSystem, expiresAt. At most four / 20 MiB total. No URL userinfo or fragment. Admission checks the exact origin against the source-specific allowlist, owner against authenticated source, expiry against trusted clock, and verifies bytes/MIME/checksum before use. Metadata validation alone does not prove ownership; a resolver must check the authenticated source's authorization for the referenced object. No fetch occurs in Phase 1.

approvalRequired must be true for ChatGPT Web. Clients cannot bypass a capability/approval requirement by setting a flag. The server/adapter may strengthen, never weaken, approval. Idempotency is scoped to authenticated source, not a global caller-supplied key.

## Result and events

Result: schemaVersion, jobId, status (queued, awaiting_approval, running, awaiting_result, validating, completed, paused, failed, canceled, uncertain), outputRefs (authorized references, same ownership/origin/expiry/integrity and byte/count checks; output MIME also permits `text/plain` and `application/json`), errorCode (nullable allowlisted code), retryable, timestamps (`createdAt`, `updatedAt`, `completedAt` nullable), optional providerRequestId. Completed results need outputs and completion time; failed results need errorCode. Nonterminal results cannot contain outputs. Uncertain and canceled results cannot be marked retryable. Terminal cancellation does not promise upstream cancellation. A future result admission function must match job/source ownership and expected output type; standalone schema parsing alone is not result authorization.

Events: eventId (UUID), schemaVersion, jobId (UUID), timestamp, type (`job.accepted`, `job.awaiting_approval`, `job.running`, `job.completed`, `job.failed`, `worker.heartbeat`). No prompt/image payload; source-specific result lookups remain authorized. Even heartbeat events reference a job; an idle worker heartbeat belongs in a future separate worker contract. Events are at-least-once with eventId deduplication, never exactly-once provider execution.

Capabilities: schemaVersion plus providers containing provider, enabled, mode (`assisted`/`unattended`), supportedOperations, reason. Disabled adapters advertise no operations. Phase 1 supports no execution; UI shows future providers explicitly disabled.

## Future authenticated transport

Use outbound HTTPS polling first with an explicitly configured exact relay origin and optional host permission requested through user action. TLS and scoped short-lived bearer token belong in transport headers/session state, never payload. No wildcard host trust. Reject unknown source, expired token/job, cross-source job/result access, bad content type, oversized response, invalid schema/version, replayed nonce/event, unsupported operation, and queue overflow. Bound poll batch, timeout, response bytes, retries/backoff/jitter; persist acknowledgments and idempotency before side effects. Keep tokens ephemeral where possible, redact errors, stop safely on auth failure.

Future relay endpoints (not extension endpoints): `POST /v1/jobs`, `GET /v1/jobs/{id}`, `POST /v1/jobs/{id}/cancel`, `GET /v1/capabilities`, `POST /v1/workers/claim`, `POST /v1/workers/heartbeat`, `POST /v1/workers/complete`. Relay verifies source scopes and signs outbound webhook events with timestamp/nonce. The extension never accepts inbound webhooks or arbitrary commands. SDK and mock authenticated transport/rejection tests are Phase 4; real authorized pilot is Phase 5.

## Synthetic examples

An inactive n8n pilot template is now available at examples/n8n/connector-pilot.template.json. Its graph and job builder have synthetic checks only; it requires credentials and an authorized relay before manual n8n verification. It does not enable extension transport. SDK mock coverage and remaining real-pilot gates are documented in connector-sdk.md.

See `examples/n8n/job.v1.json`, `result.v1.json`, `event.v1.json`, and `examples/custom-app/job.v1.json`. Reserved `.invalid` reference origins ensure examples cannot transfer real files. Fixture timestamps are static; a future live request must generate fresh UUIDs/timestamps and obtain authorized references. n8n will submit to an authorized relay using its credential manager, retain jobId for status polling, and deduplicate signed webhook events. These examples are not an importable working n8n workflow. Phase 4 must test a mock external submit/status/result round trip and invalid origin/token/expiry/replay/ownership rejection.
