# Connector SDK and n8n integration preparation

The private `@gateway/sdk` package is TypeScript source for use inside a TypeScript application build, not a published npm package or directly executable plain JavaScript distribution. It works independently of Chrome APIs and Photo Studio. There is no relay server or extension network connection in this change.

The earlier SDK workspace-link EPERM is no longer present: on the next inspection, npm ls @gateway/sdk @gateway/contracts resolved both workspaces successfully. The agent did not perform an elevation or workaround, and a fresh clean install is not claimed.

## Custom Node.js application

See examples/custom-app/connector.ts for dependency injection. Configure an exact HTTPS relay origin (no path, query, userinfo or fragment). Supply a callback returning a scoped bearer token, its authenticated source and expiry; store secrets in your application's secret manager, never in jobs or source files. The SDK sends credentials only in headers and never logs request/response content.

`capabilities()` discovers provider operations; `submit(job)` validates the current job/source/attachment metadata and capabilities before POST; `status(job)` checks the same job ID and validates output metadata against source, origin, MIME and expiry; `cancel(job)` returns the relay's actual state. Keep the original job object to reconcile status. Cancellation does not guarantee upstream provider cancellation. A job may expire while processing: status lookup remains permitted, but expired output references are rejected.

HTTPS client bounds: 10 second timeout including response consumption, 256 KiB streamed response maximum, JSON only, redirects rejected, no ambient cookies, no automatic retries. Mutating transport failures return SUBMISSION_UNCERTAIN. Invalid or missing mutation responses may also follow server acceptance: reconcile any failed POST by job ID rather than blindly resending. GET errors may be retried by the caller with bounded backoff. Stop on UNAUTHORIZED and obtain renewed authorized credentials. All API errors expose fixed codes, not server bodies or Zod input details.

## n8n workflow template

Import examples/n8n/connector-pilot.template.json into a test n8n instance. This is an inactive, unverified template, not a deployed integration. Do not publish against production. It creates a fresh synthetic text/mock job requiring approval, submits it and checks status once. It has no provider or file-transfer nodes.

1. Replace `https://relay.example.invalid` in the two HTTP Request nodes with the same authorized test relay origin. Reserved `.invalid` cannot reach a real service.
2. In each HTTP Request node select a Header Auth credential with header `Authorization` and value `Bearer <scoped short-lived relay token>`. No credential ID or secret is embedded in the template. Its authenticated source must be `n8n-pilot`.
3. Leave automatic retries disabled. The Prepare node uses Node's built-in crypto for UUIDs; if your n8n Code sandbox denies it, provide UUIDs from an approved upstream source instead of widening module permissions. This prerequisite has not been verified on your instance.
4. Execute manually against a relay that supports the documented v1 contract and mock text/approval capability. Review submission status before any further action. Only the user can approve through the Gateway's future pilot UI.
5. The final status request runs once and may return awaiting_approval. A later workflow can poll by the retained original job ID using bounded delays or consume relay-signed callbacks after signature/replay validation. Do not hold an inbound webhook open while waiting for approval.
6. Preserve the prepared job ID and idempotency key outside an individual execution before enabling retry/resume. Re-running the Manual Trigger creates a new independent job. On a timeout, recover the original prepared job and GET its status; do not start a new execution as a retry.

The template bypasses SDK client checks, so the relay must enforce schema, capability, source authorization, approval, idempotency, replay and queue bounds itself. HTTP Request credentials authenticate the relay, not ChatGPT. Never put provider cookies, login sessions or API keys into job payloads. A live relay and extension integration are Phase 5 work; the current standalone extension cannot consume these requests yet.

Configuration reference: [n8n HTTP Request documentation](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/), checked 2026-11-27. This supports the Header Auth, JSON body and redirect options; it does not constitute an import/runtime test of the template on your instance.

## Verification and limitations

`npm test -- tests/unit/gateway-sdk.test.ts` runs a simulated authenticated source-scoped relay round trip and injected-fetch transport checks. It covers approval waiting, dedup, mismatched job/source/origin/MIME/version, expired references/token, disabled provider, redaction, unsafe URL/path, response size/type and timeout. It also verifies the template's graph and secret-free job builder using synthetic execution.

These are mock tests, not HTTP server, TLS certificate, n8n import, extension polling, durable replay defense, real object ownership or provider integration tests. Future pilot tests must verify these boundaries against the actual relay. No executable code or remote selectors are accepted by the SDK.
