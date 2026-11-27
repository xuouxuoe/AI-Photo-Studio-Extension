# Scope, requirement analysis, and capability matrix

Phase 0 design gate: the ADR, this scope/matrix, provider review, threat model, and contract design must exist and agree before Phase 1 starts. The user-authorized automation-first revision of 2026-11-27 is recorded in ADR 0006 and current AGENTS.md; unchanged legacy implementation is distinguished below. Earlier phase acceptance does not verify the changed execution policy.

## Capabilities

| Capability                                                          | Current runtime                               | Planned gate                             | Mode                                                                    |
| ------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------- |
| Popup/dashboard/options; local settings                             | Enabled                                       | 1                                        | Local only                                                              |
| Queue, dedup, approval, mock processing, alarms/recovery            | Enabled; browser acceptance passed            | 2                                        | Synthetic assisted/unattended mock only                                 |
| ChatGPT text/image preparation, manual send, explicit result import | Local preview implemented; gate blocked       | Legacy Phase 3                           | Optional fallback; does not satisfy automation target                   |
| Automatic ChatGPT Web submit/status/capture                         | Disabled; no provider authorization confirmed | Revised 3 + capability-specific evidence | Target automation only where authorized; no inferred permission         |
| Contracts/SDK and transport authorization                           | v1.0 SDK implemented; no runtime relay        | Revised 4                                | Authorized scopes; target next contract defaults to no per-job approval |
| n8n/custom relay jobs/status/result                                 | Disabled                                      | 5                                        | Outbound authenticated pilot                                            |
| Official API server adapter                                         | Disabled                                      | 10                                       | Authorized unattended                                                   |
| Drive, tones, presets                                               | Disabled                                      | 8                                        | Photo Studio consumer                                                   |
| Virtual browsers / Docker / worker pool                             | Disabled                                      | 9–10                                     | Isolated authorized workers                                             |

Phase 1 kept all providers disabled. Phase 2 enables only local mock text; real provider queue operations remain disabled. Local assisted image preparation/import is a separate preview, not automated provider execution. The new target is an automatic round trip within configured scopes, with review only when selected by the user. Current v1.0 schemas still impose their legacy approval constraint until a tested versioned migration. Native browser acceptance is recorded separately from implementation.

## Complete AGENTS.md mapping

| Section | Requirement interpretation                                                                                       | Deliverable / verification gate                                                                |
| ------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1       | Reusable Gateway first; lightweight hybrid later                                                                 | ADR; standalone extension; phases 7–11 deferred                                                |
| 2       | Autonomous in-scope development, preserve work, strict TS, lockfile, evidence; no repeated approvals             | Authorized AGENTS revision, ADR 0006, status/test log; no secrets or out-of-scope deployment   |
| 3       | Consumer independence; optional authenticated adapter; no inbound listener                                       | ADR; contracts; no Photo Studio imports or server                                              |
| 4       | Fixed stack; minimal dependencies                                                                                | React/Vite/Tailwind/Vitest; Chrome storage now, IndexedDB/alarms Phase 2                       |
| 5       | Distinct typed automation adapters, execution policy, optional review, no remote executable commands             | Current module boundaries; automation implementation pending                                   |
| 6       | Default unattended within authorized scopes; capability-specific provider review; stop on blocks                 | Provider review and ADR 0006; unconfirmed capabilities remain disabled                         |
| 7       | Versioned jobs/results/events, authentication, ownership/limits; future default approvalRequired=false           | v1.0 SDK exists; next version and compatibility/security tests required                        |
| 8       | Automatic default transitions, optional review, durable effects, atomic dedup, safe reconciliation               | Legacy queue evidence retained; changed policy needs delta tests; leases/fencing Phase 7/10    |
| 9       | Drive least privilege, preserve originals, versioned tones/jobs, deterministic outputs                           | Phase 8 only; no image/prompt logging or promise of face identity                              |
| 10      | Least privilege, strict CSP, sender/schema validation, consent/deletion, untrusted input                         | Threat model; Phase 1 manifest/message tests; retention UI Phase 2; future worker security ADR |
| 11      | Measure single-worker baseline before scaling; separate provider latency                                         | Bundle byte measurement Phase 1; runtime RSS/CPU/p50/p95/queue/throughput/error baseline later |
| 12      | Follow monorepo layout without unused services                                                                   | apps/extension, packages/contracts, docs, examples, tests only                                 |
| 13      | Evidence-based phase progression without approval prompts; independent work may continue while a gate is blocked | Current status and ADR 0006; Phase 7 requires Phase 6 acceptance                               |
| 14      | Unit/integration/E2E/manual/security/distributed evidence separately                                             | Relevant Phase 1 tests and installation report; later scenarios not reported as passed         |
| 15      | Real automatic end-to-end evidence, relevant checks, actionable errors and current docs                          | Manual preview alone is insufficient; preserve exact blockers and skipped checks               |
| 16      | Resume actual phase state autonomously; review changed requirements and migrate legacy manual flow               | ADR 0006, status and contract delta; no invented provider/Drive verification                   |

## Phase 2 acceptance plan (passed; see verification report)

- IndexedDB jobs/events transaction with unique source/idempotency index and atomic single claim. Bounded queue; backpressure and explicit unsupported-operation rejection before enqueue.
- Persist all transitions and redacted audit events. Approval never implies provider send. Test cancel/retry, expired jobs, concurrency, and malformed messages.
- Register alarm/startup handlers synchronously; recreate alarms if missing; verify worker suspension and browser restart recovery from persisted state. Running ambiguous effects recover to uncertain; no blind resend.
- Retry only classified transient safe steps with bounded exponential backoff and jitter, persisted attempt/deadline; reconcile uncertain jobs and clarify local cancellation behavior.
- Retention/deletion controls, scoped result access, count/size quotas, synthetic fixtures; no prompt/image data in logs.
- Separate fake IndexedDB/unit/mock integration results from real Chrome restart evidence. No later-phase provider/network implementation during this phase.
